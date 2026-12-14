import assert from 'node:assert/strict'
import { afterEach, test, vi } from 'vitest'
import { openTargetDatabase } from './helpers/target-schema'
import { createLocalD1 } from '../scripts/maintenance/d1-shim'
import { getDb } from '../src/db/client'
import { provisionUser } from '../src/server/identity/onboarding'
import { encryptData } from '../src/server/instance/encryption'
import { connectSlack, sendSlackTest, sendSlackToUser } from '../src/server/notification/channels'
import { slackRecipients } from '../src/server/notification/direct'
import { notifications } from '../src/server/notification/jobs/notification'
import { sendSlackNotification, stackEmailNotification } from '../src/server/notification/jobs/email-notification'
import {
  getNotificationPreferences,
  getNotificationSettings,
  updateNotificationSettings
} from '../src/server/notification/service'
import { escapeMrkdwn, renderIssueUpdatesSlack } from '../src/server/notification/slack'
import type { InfraEnv } from '../src/server/common/env'
import type { JobMessage } from '../src/server/common/jobs'
import type { Actor } from '../src/types/auth/schema'

// The bot token is encrypted with INSTANCE_ENCRYPTION_KEY from the Workers env, which unit tests do not have.
vi.mock('../src/server/common/env', async importOriginal => ({
  ...(await importOriginal<typeof import('../src/server/common/env')>()),
  getEnv: () => ({ INSTANCE_ENCRYPTION_KEY: 'test-secret' })
}))

afterEach(() => vi.unstubAllGlobals())

function openDb() {
  const raw = openTargetDatabase('drizzle')
  raw.exec(`PRAGMA foreign_keys = ON;
    INSERT INTO user(id,name,email,username,created_at,updated_at) VALUES(1,'Owner','o@example.com','owner',1,1),(2,'Mia','m@example.com','mia',1,1),(3,'Leo','l@example.com','leo',1,1);
    INSERT INTO workspaces(id,name,slug,owner_id) VALUES(1,'Workspace','ws',1);
    INSERT INTO workspace_members(workspace_id,member_id,role) VALUES(1,1,20),(1,2,15),(1,3,15);
    INSERT INTO projects(id,name,identifier,workspace_id,created_by_id) VALUES(1,'Project','PRJ',1,1);
    INSERT INTO project_members(project_id,workspace_id,member_id,role) VALUES(1,1,1,20),(1,1,2,15),(1,1,3,15);
    INSERT INTO states(id,name,color,slug,project_id,workspace_id,"group") VALUES(1,'Todo','#000','todo',1,1,'unstarted');
    INSERT INTO issues(id,name,sequence_id,state_id,project_id,workspace_id,created_by_id) VALUES(1,'A <b>&',1,1,1,1,1);
    INSERT INTO issue_subscribers(issue_id,project_id,workspace_id,subscriber_id) VALUES(1,1,1,2),(1,1,1,3);`)
  const d1 = createLocalD1(raw)
  const queue: JobMessage[] = []
  const env = {
    DB: d1,
    BETTER_AUTH_URL: 'https://lancity.test',
    JOBS_QUEUE: { send: async (body: JobMessage) => void queue.push(body) }
  } as unknown as InfraEnv
  const all = (sql: string) =>
    raw
      .prepare(sql)
      .all()
      .map(row => ({ ...row })) as Record<string, unknown>[]
  return { raw, db: getDb(d1), env, queue, all }
}

/** A fake Slack Web API: answers per method and records the calls. */
function fakeSlack(answers: Record<string, unknown>) {
  const calls: { method: string; body: string; auth: string | null }[] = []
  const fetcher = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const method = String(url).split('/').pop()!
    calls.push({ method, body: String(init?.body ?? ''), auth: new Headers(init?.headers).get('authorization') })
    return new Response(JSON.stringify(answers[method] ?? { ok: false, error: 'unknown_method' }), { status: 200 })
  })
  return { calls, fetcher: fetcher as unknown as typeof fetch }
}

const slackOk = {
  'auth.test': { ok: true, team_id: 'T1', team: 'Acme', user_id: 'UBOT', url: 'https://acme.slack.com/' },
  'users.lookupByEmail': { ok: true, user: { id: 'U3' } },
  'chat.postMessage': { ok: true, ts: '1' }
}

async function connectWorkspace(raw: ReturnType<typeof openDb>['raw']) {
  raw.exec(
    `INSERT INTO workspace_notification_channels(workspace_id,channel,credentials,config) VALUES(1,'slack','${await encryptData('xoxb-1')}','{"teamId":"T1"}')`
  )
}

test('new users get email on and Slack off; settings save per channel', async () => {
  const { db, all } = openDb()
  await provisionUser(2, { passwordAutoset: false }, db)
  await provisionUser(2, { passwordAutoset: false }, db)
  assert.deepEqual(
    all(
      'SELECT channel, property_change, mention FROM user_notification_preferences WHERE user_id = 2 ORDER BY channel'
    ),
    [
      { channel: 'email', property_change: 1, mention: 1 },
      { channel: 'slack', property_change: 0, mention: 0 }
    ]
  )
  const actor = { userId: 3 } as Actor
  // A user created before the Slack column gets the Slack row with Slack defaults on first read.
  const settings = await getNotificationSettings(db, actor)
  assert.equal(settings.email.comment, true)
  assert.equal(settings.slack.comment, false)
  const saved = await updateNotificationSettings(db, actor, {
    slack: { property_change: false, state_change: true, issue_completed: false, comment: true, mention: true }
  })
  assert.equal(saved.slack.comment, true)
  assert.equal(saved.email.comment, true)
  // The REST API keeps reading the email row.
  assert.equal((await getNotificationPreferences(db, actor)).channel, 'email')
  assert.equal(all('SELECT count(*) AS n FROM user_notification_preferences WHERE user_id = 3').at(0)!.n, 2)
})

test('issue activity logs Slack only for connected workspaces and users who turned it on', async () => {
  const { env, queue, all, raw } = openDb()
  raw.exec(`INSERT INTO user_notification_preferences(user_id,channel,property_change,state_change,comment,mention,issue_completed)
    VALUES(3,'slack',1,0,0,0,0)`)
  raw.exec(
    "INSERT INTO issue_activities(id,verb,field,old_value,new_value,comment,issue_id,project_id,workspace_id,actor_id) VALUES(1,'updated','name','A','B','updated the name to',1,1,1,1)"
  )
  const job = {
    type: 'issue.activity.updated',
    issueId: 1,
    actorId: 1,
    projectId: 1,
    issueActivitiesCreated: [
      { id: 1, verb: 'updated', field: 'name', issueId: 1, actorId: 1, newValue: 'B', oldValue: 'A', comment: '' }
    ]
  }
  await notifications(env, job)
  // Without a Slack connection only email logs are written (both users keep the email defaults).
  assert.deepEqual(all('SELECT receiver_id, channel FROM notification_logs ORDER BY id'), [
    { receiver_id: 2, channel: 'email' },
    { receiver_id: 3, channel: 'email' }
  ])
  raw.exec('DELETE FROM notification_logs')
  await connectWorkspace(raw)
  await notifications(env, job)
  assert.deepEqual(all('SELECT receiver_id, channel FROM notification_logs ORDER BY receiver_id, channel'), [
    { receiver_id: 2, channel: 'email' },
    { receiver_id: 3, channel: 'email' },
    { receiver_id: 3, channel: 'slack' }
  ])
  assert.equal(await stackEmailNotification(env), 3)
  assert.deepEqual(queue.map(message => message.type).sort(), [
    'notification.email.send',
    'notification.email.send',
    'notification.slack.send'
  ])

  const slack = fakeSlack(slackOk)
  vi.stubGlobal('fetch', slack.fetcher)
  const send = queue.find(message => message.type === 'notification.slack.send')!
  await sendSlackNotification(env, send.payload)
  assert.deepEqual(
    slack.calls.map(call => call.method),
    ['users.lookupByEmail', 'chat.postMessage']
  )
  assert.equal(slack.calls[0].auth, 'Bearer xoxb-1')
  assert.equal(slack.calls[0].body, 'email=l%40example.com')
  const posted = JSON.parse(slack.calls[1].body)
  assert.equal(posted.channel, 'U3')
  assert.match(
    posted.blocks[0].text.text,
    /<https:\/\/lancity\.test\/ws\/projects\/1\/issues\/1\|PRJ-1> A &lt;b&gt;&amp;/
  )
  assert.equal(
    all("SELECT count(*) AS n FROM notification_logs WHERE channel = 'slack' AND sent_at IS NOT NULL").at(0)!.n,
    1
  )
  // The email logs are untouched by the Slack send.
  assert.equal(
    all("SELECT count(*) AS n FROM notification_logs WHERE channel = 'email' AND sent_at IS NOT NULL").at(0)!.n,
    0
  )
  // A redelivered job sends nothing: the lock is kept and the logs are sent.
  await sendSlackNotification(env, send.payload)
  assert.equal(slack.calls.length, 2)
  // The Slack id is stored, so the next message needs no lookup.
  assert.deepEqual(all('SELECT user_id, external_id, lookup_value FROM user_notification_accounts'), [
    { user_id: 3, external_id: 'U3', lookup_value: 'l@example.com' }
  ])
})

test('a revoked token turns the connection off; a missing Slack member is not retried for a day', async () => {
  const { db, all, raw } = openDb()
  await connectWorkspace(raw)
  const missing = fakeSlack({ 'users.lookupByEmail': { ok: false, error: 'users_not_found' } })
  assert.equal(await sendSlackToUser(db, 1, 2, { text: 'hi' }, missing.fetcher), false)
  assert.equal(await sendSlackToUser(db, 1, 2, { text: 'hi' }, missing.fetcher), false)
  assert.equal(missing.calls.length, 1)
  const revoked = fakeSlack({ 'users.lookupByEmail': { ok: false, error: 'token_revoked' } })
  assert.equal(await sendSlackToUser(db, 1, 3, { text: 'hi' }, revoked.fetcher), false)
  assert.equal(all('SELECT is_active FROM workspace_notification_channels').at(0)!.is_active, 0)
  // Rate limits throw, so the queue retries the job.
  const limited = vi.fn(async () => new Response('', { status: 429, headers: { 'retry-after': '3' } }))
  raw.exec('UPDATE workspace_notification_channels SET is_active = 1')
  await assert.rejects(sendSlackToUser(db, 1, 3, { text: 'hi' }, limited as unknown as typeof fetch), /ratelimited/)
})

test('admins connect with a token Slack accepts; another team drops stored Slack ids', async () => {
  const { db, all, raw } = openDb()
  const admin = { userId: 1 } as Actor
  const rejected = fakeSlack({ 'auth.test': { ok: false, error: 'invalid_auth' } })
  await assert.rejects(connectSlack(db, admin, 'ws', 'xoxb-bad', rejected.fetcher), /bot token/)
  await assert.rejects(connectSlack(db, { userId: 2 } as Actor, 'ws', 'xoxb-1', fakeSlack(slackOk).fetcher))
  const connection = await connectSlack(db, admin, 'ws', 'xoxb-1', fakeSlack(slackOk).fetcher)
  assert.deepEqual(
    { ...connection, updatedAt: undefined },
    {
      active: true,
      teamId: 'T1',
      teamName: 'Acme',
      botUserId: 'UBOT',
      updatedAt: undefined
    }
  )
  const stored = String(all('SELECT credentials FROM workspace_notification_channels').at(0)!.credentials)
  assert.ok(stored.startsWith('v1:') && !stored.includes('xoxb'))
  raw.exec(
    `INSERT INTO user_notification_accounts(user_id,workspace_id,channel,external_id,lookup_value,checked_at) VALUES(2,1,'slack','U2','m@example.com',1)`
  )
  await connectSlack(db, admin, 'ws', 'xoxb-1', fakeSlack(slackOk).fetcher)
  assert.equal(all('SELECT count(*) AS n FROM user_notification_accounts').at(0)!.n, 1)
  const other = fakeSlack({ 'auth.test': { ok: true, team_id: 'T2', team: 'Other', user_id: 'UB2' } })
  await connectSlack(db, admin, 'ws', 'xoxb-2', other.fetcher)
  assert.equal(all('SELECT count(*) AS n FROM user_notification_accounts').at(0)!.n, 0)
})

test('transactional Slack messages go only to users with Slack turned on', async () => {
  const { db, raw } = openDb()
  raw.exec(`INSERT INTO user_notification_preferences(user_id,channel,property_change,state_change,comment,mention,issue_completed)
    VALUES(2,'slack',0,0,0,0,0),(3,'slack',0,0,0,1,0)`)
  assert.deepEqual(await slackRecipients(db, 1, [2, 3]), [])
  await connectWorkspace(raw)
  assert.deepEqual(await slackRecipients(db, 1, [1, 2, 3]), [3])
})

test('Slack rendering escapes mrkdwn and keeps the block limit', () => {
  assert.equal(escapeMrkdwn('<a> & b'), '&lt;a&gt; &amp; b')
  const message = renderIssueUpdatesSlack({
    issueIdentifier: 'PRJ-1',
    issueName: 'Fix <it>',
    issueUrl: 'https://x.test/i|1',
    projectUrl: 'https://x.test/p',
    workspace: 'ws',
    project: 'Project',
    preferenceUrl: 'https://x.test/prefs',
    entityType: 'issue',
    summary: 'Updates were made to the issue by',
    actorsInvolved: 2,
    updates: Array.from({ length: 60 }, (_, i) => ({
      actorName: `User ${i}`,
      activityTime: '2026-01-01 10:00:00',
      changes: { state: { old_value: ['Todo'], new_value: ['Done'] }, labels: { new_value: ['None', 'Bug'] } }
    })),
    comments: [{ actorName: 'Mia', values: ['<p>Looks &amp; works</p>'] }]
  })
  assert.equal(message.blocks!.length, 50)
  assert.equal(message.blocks!.at(-2)!.type, 'actions')
  const first = message.blocks![0] as { text: { text: string } }
  assert.equal(first.text.text, '<https://x.test/i%7C1|PRJ-1> Fix &lt;it&gt;')
  const update = message.blocks![3] as { text: { text: string } }
  assert.match(update.text.text, /• State: ~Todo~ → \*Done\*\n• Labels: \*Bug\*/)
  assert.match(message.text, /and others/)
})

test('Slack looks users up by the Slack email of their profile, and again when it changes', async () => {
  const { db, all, raw } = openDb()
  await connectWorkspace(raw)
  raw.exec(
    "INSERT INTO profiles(user_id, slack_email) SELECT 3, 'leo@work.test' WHERE NOT EXISTS (SELECT 1 FROM profiles WHERE user_id = 3)"
  )
  const slack = fakeSlack(slackOk)
  assert.equal(await sendSlackToUser(db, 1, 3, { text: 'hi' }, slack.fetcher), true)
  assert.equal(slack.calls[0].body, 'email=leo%40work.test')
  raw.exec("UPDATE profiles SET slack_email = 'leo@other.test' WHERE user_id = 3")
  await sendSlackToUser(db, 1, 3, { text: 'hi' }, slack.fetcher)
  assert.equal(slack.calls[2].body, 'email=leo%40other.test')
  assert.equal(all('SELECT lookup_value FROM user_notification_accounts').at(0)!.lookup_value, 'leo@other.test')
  // Cleared: back to the Lancity email.
  raw.exec('UPDATE profiles SET slack_email = NULL WHERE user_id = 3')
  await sendSlackToUser(db, 1, 3, { text: 'hi' }, slack.fetcher)
  assert.equal(slack.calls[4].body, 'email=l%40example.com')
  // The admin test uses the admin's own Slack email too.
  raw.exec("INSERT INTO profiles(user_id, slack_email) VALUES(1, 'owner@work.test')")
  const test = fakeSlack(slackOk)
  await sendSlackTest(db, { userId: 1 } as Actor, 'ws', { text: 'test' }, test.fetcher)
  assert.equal(test.calls[0].body, 'email=owner%40work.test')
})
