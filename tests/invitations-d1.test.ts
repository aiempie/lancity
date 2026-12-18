import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test, vi } from 'vitest'
import { createLocalD1 } from '../scripts/maintenance/d1-shim'
import { getDb } from '../src/db/client'
import { createProjectInvitations } from '../src/server/project/invite'

const sent = vi.hoisted(() => [] as string[])
vi.mock('../src/server/project/events', () => ({
  appOrigin: async () => 'https://example.test',
  queueProjectMail: async (email: string) => { sent.push(email) }
}))
vi.mock('../src/server/instance/service', () => ({ getInstanceDisplayName: async () => 'Lancity' }))

function openDb() {
  const raw = new DatabaseSync(':memory:')
  for (const name of readdirSync('drizzle').filter(name => /^\d+.*\.sql$/.test(name)).sort())
    raw.exec(readFileSync(`drizzle/${name}`, 'utf8'))
  raw.exec(`pragma foreign_keys = on;
    insert into user(id, name, email, email_verified, created_at, updated_at) values
      (1, 'Admin', 'admin@example.test', 1, 1, 1), (2, 'Guest', 'guest@example.test', 1, 1, 1),
      (3, 'Member', 'member@example.test', 1, 1, 1);
    insert into workspaces(id, name, slug, owner_id) values (1, 'Workspace', 'ws', 1);
    insert into workspace_members(workspace_id, member_id, role) values (1, 1, 20), (1, 2, 5), (1, 3, 15);
    insert into projects(id, name, identifier, workspace_id) values (1, 'Project', 'PR', 1);
    insert into project_members(project_id, workspace_id, member_id, role) values (1, 1, 1, 20), (1, 1, 3, 15);
    insert into project_member_invites(email, role, token, project_id, workspace_id) values ('GUEST@example.test', 5, 'existing', 1, 1);`)
  return { raw, db: getDb(createLocalD1(raw)) }
}

test('project invites refresh pending tokens, insert once, and queue in request order', async () => {
  const { raw, db } = openDb()
  sent.length = 0
  try {
    const input = { emails: [{ email: 'guest@example.test', role: 5 }, { email: 'new@example.test', role: 15 },
      { email: 'guest@example.test', role: 5 }] }
    await createProjectInvitations(db, { userId: 1 }, 'ws', 1, input)
    assert.deepEqual(sent, ['guest@example.test', 'new@example.test'])
    assert.equal(raw.prepare("select token from project_member_invites where lower(email) = 'guest@example.test'").get()?.token, 'existing')
    assert.equal(raw.prepare('select count(*) as n from project_member_invites').get()?.n, 2)
    await createProjectInvitations(db, { userId: 1 }, 'ws', 1, input)
    assert.equal(raw.prepare('select count(*) as n from project_member_invites').get()?.n, 2)
  } finally { raw.close() }
})

test('validation preserves input error order and batch failure rolls back all invitations before mail', async () => {
  const { raw, db } = openDb()
  sent.length = 0
  try {
    await assert.rejects(createProjectInvitations(db, { userId: 1 }, 'ws', 1, { emails: [
      { email: 'guest@example.test', role: 15 }, { email: 'member@example.test', role: 15 }
    ] }), { code: 'INVALID_MEMBER_ROLE' })
    await assert.rejects(createProjectInvitations(db, { userId: 1 }, 'ws', 1, { emails: [
      { email: 'member@example.test', role: 15 }, { email: 'guest@example.test', role: 15 }
    ] }), { code: 'ALREADY_MEMBER' })
    raw.exec(`create trigger reject_invite before insert on project_member_invites
      when new.email = 'bad@example.test' begin select raise(abort, 'reject'); end`)
    await assert.rejects(createProjectInvitations(db, { userId: 1 }, 'ws', 1, { emails: [
      { email: 'guest@example.test', role: 5 }, { email: 'bad@example.test', role: 15 }
    ] }))
    assert.equal(raw.prepare('select count(*) as n from project_member_invites').get()?.n, 1)
    assert.deepEqual(sent, [])
  } finally { raw.close() }
})

test('responded and deleted invites are not reused, and overlapping requests share a pending invite', async () => {
  const { raw, db } = openDb()
  sent.length = 0
  try {
    raw.exec(`update project_member_invites set responded_at = 1;
      insert into project_member_invites(email, role, token, project_id, workspace_id, deleted_at)
        values ('new@example.test', 15, 'deleted', 1, 1, 1);`)
    const input = { emails: [{ email: 'guest@example.test', role: 5 }, { email: 'new@example.test', role: 15 }] }
    await Promise.all([
      createProjectInvitations(db, { userId: 1 }, 'ws', 1, input),
      createProjectInvitations(db, { userId: 1 }, 'ws', 1, input)
    ])
    assert.equal(raw.prepare('select count(*) as n from project_member_invites where responded_at is null and deleted_at is null').get()?.n, 2)
    assert.notEqual(raw.prepare("select token from project_member_invites where email = 'new@example.test' and deleted_at is null").get()?.token, 'deleted')
  } finally { raw.close() }
})
