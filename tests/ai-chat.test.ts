import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'vitest'
import { createLocalD1 } from '../scripts/maintenance/d1-shim'
import { getDb } from '../src/db/client'
import { chartColors } from '../src/lib/ai/chart'
import { parseCommandText, skillCommand, skillCommands } from '../src/lib/ai/commands'
import { branchChat, bulkChats, chatReply, getChat, listChats, selectChatVersion, updateChat } from '../src/server/ai/chat'
import { deleteChatFiles, deleteChatsFiles } from '../src/server/ai/files'
import { approvalsFor, type AgentTools } from '../src/server/ai/tools'
import { aiChartSchema } from '../src/types/ai/schema'
import type { Actor } from '../src/types/auth/schema'

const actor: Actor = { userId: 1 }
const ref = (chatId: number, messageId: string) => ({ workspaceSlug: 'ws', chatId, messageId })
const text = (id: string, role: 'user' | 'assistant', value: string) =>
  JSON.stringify({ id, role, parts: [{ type: 'text', text: value }] })

/**
 * Chat 1 as a tree: u1 → a1 → u2 → a2, and u2 was edited into u2b → a2b (the branch shown). The first message was also
 * edited once (u1b, with no answer yet).
 */
function openDb() {
  const raw = new DatabaseSync(':memory:')
  for (const name of readdirSync('drizzle')
    .filter(name => /^\d+.*\.sql$/.test(name))
    .sort())
    raw.exec(readFileSync(`drizzle/${name}`, 'utf8'))
  raw.exec(`pragma foreign_keys = on;
    insert into user(id, name, email, email_verified, created_at, updated_at) values (1, 'Admin', 'admin@example.com', 1, 1, 1);
    insert into workspaces(id, name, slug, owner_id) values (1, 'Workspace', 'ws', 1);
    insert into workspace_members(workspace_id, member_id, role) values (1, 1, 20);
    insert into ai_chats(id, user_id, workspace_id, title, leaf_message_id) values (1, 1, 1, 'Plan', 'a2b');`)
  const add = raw.prepare(
    'insert into ai_chat_messages(chat_id, message_id, parent_message_id, role, message) values (1, ?, ?, ?, ?)'
  )
  for (const [id, parent, role, value] of [
    ['u1', null, 'user', 'Hi'],
    ['a1', 'u1', 'assistant', 'Hello'],
    ['u2', 'a1', 'user', 'Plan A'],
    ['a2', 'u2', 'assistant', 'A it is'],
    ['u2b', 'a1', 'user', 'Plan B'],
    ['a2b', 'u2b', 'assistant', 'B it is'],
    ['u1b', null, 'user', 'Hey']
  ] as const)
    add.run(id, parent, role, text(id, role, value))
  return { raw, db: getDb(createLocalD1(raw)) }
}

test('a chat opens on its last viewed branch, with the versions of each edited message', async () => {
  const { raw, db } = openDb()
  try {
    const chat = await getChat(db, actor, 'ws', 1)
    assert.deepEqual(
      chat.messages.map(message => message.id),
      ['u1', 'a1', 'u2b', 'a2b']
    )
    assert.deepEqual(chat.versions, { u1: ['u1', 'u1b'], u2b: ['u2', 'u2b'] })
    assert.equal(chat.branchedFrom, null)
  } finally {
    raw.close()
  }
})

test('a chat counts as replying only while its reply lease runs', async () => {
  const { raw, db } = openDb()
  try {
    assert.equal((await getChat(db, actor, 'ws', 1)).replying, false)
    raw.prepare('update ai_chats set reply_until = ? where id = 1').run(Date.now() + 60_000)
    assert.equal((await getChat(db, actor, 'ws', 1)).replying, true)
    // A reply that died without ending stops counting once the lease passes.
    raw.prepare('update ai_chats set reply_until = ? where id = 1').run(Date.now() - 1)
    assert.equal((await getChat(db, actor, 'ws', 1)).replying, false)
  } finally {
    raw.close()
  }
})

test('switching a version shows its newest branch and keeps it for the next visit', async () => {
  const { raw, db } = openDb()
  try {
    const branch = await selectChatVersion(db, actor, ref(1, 'u2'))
    assert.deepEqual(
      branch.messages.map(message => message.id),
      ['u1', 'a1', 'u2', 'a2']
    )
    assert.equal(raw.prepare('select leaf_message_id as leaf from ai_chats where id = 1').get()?.leaf, 'a2')
    const first = await selectChatVersion(db, actor, ref(1, 'u1b'))
    assert.deepEqual(
      first.messages.map(message => message.id),
      ['u1b']
    )
    await assert.rejects(selectChatVersion(db, actor, ref(1, 'missing')), { status: 404 })
  } finally {
    raw.close()
  }
})

test('branching copies the branch up to an answer into a new numbered chat', async () => {
  const { raw, db } = openDb()
  try {
    const first = await branchChat(db, actor, ref(1, 'a2b'))
    const copy = await getChat(db, actor, 'ws', first)
    assert.equal(copy.title, 'Plan (2)')
    assert.deepEqual(
      copy.messages.map(message => message.id),
      ['u1', 'a1', 'u2b', 'a2b']
    )
    assert.deepEqual(copy.versions, {})
    assert.deepEqual(copy.branchedFrom, { chatId: 1, title: 'Plan' })
    // Branching again, from the chat or from its branch, takes the next number.
    const second = await branchChat(db, actor, ref(first, 'a1'))
    assert.equal((await getChat(db, actor, 'ws', second)).title, 'Plan (3)')
    assert.deepEqual((await listChats(db, actor, 'ws')).chats.find(chat => chat.id === second)?.branched, true)
    // Only a finished answer can be branched from.
    await assert.rejects(branchChat(db, actor, ref(1, 'u2')), { status: 400 })
    // The original chat is unchanged.
    assert.deepEqual(
      (await getChat(db, actor, 'ws', 1)).messages.map(message => message.id),
      ['u1', 'a1', 'u2b', 'a2b']
    )
  } finally {
    raw.close()
  }
})

test('the history list pages by last message and searches titles and message text', async () => {
  const { raw, db } = openDb()
  try {
    const insert = raw.prepare(
      'insert into ai_chats(id, user_id, workspace_id, title, last_message_at) values (?, 1, 1, ?, ?)'
    )
    for (let id = 2; id <= 120; id++) insert.run(id, `Chat ${id}`, 1_000_000 + id)
    raw
      .prepare('insert into ai_chat_messages(chat_id, message_id, role, message) values (?, ?, ?, ?)')
      .run(
        50,
        'x1',
        'user',
        JSON.stringify({ id: 'x1', role: 'user', parts: [{ type: 'text', text: 'Báo cáo quý 3' }] })
      )
    const first = await listChats(db, actor, 'ws')
    assert.equal(first.chats.length, 100)
    assert.equal(first.hasMore, true)
    assert.equal(first.chats[0].id, 1)
    const last = first.chats.at(-1)!
    const second = await listChats(db, actor, 'ws', {
      query: '',
      before: { lastMessageAt: last.lastMessageAt, id: last.id }
    })
    assert.equal(second.hasMore, false)
    assert.equal(new Set([...first.chats, ...second.chats].map(chat => chat.id)).size, 120)
    // Title, or the text of a message; not JSON keys, and `%` is taken literally.
    assert.deepEqual(
      (await listChats(db, actor, 'ws', { query: 'quý 3' })).chats.map(chat => chat.id),
      [50]
    )
    assert.deepEqual(
      (await listChats(db, actor, 'ws', { query: 'Plan' })).chats.map(chat => chat.id),
      [1]
    )
    assert.equal((await listChats(db, actor, 'ws', { query: 'parts' })).chats.length, 0)
    assert.equal((await listChats(db, actor, 'ws', { query: '%' })).chats.length, 0)
  } finally {
    raw.close()
  }
})

test('pinned chats come first, archived and temporary ones leave the history', async () => {
  const { raw, db } = openDb()
  try {
    const insert = raw.prepare(
      'insert into ai_chats(id, user_id, workspace_id, title, last_message_at, temporary) values (?, 1, 1, ?, ?, ?)'
    )
    insert.run(2, 'Two', 2_000, 0)
    insert.run(3, 'Three', 3_000, 0)
    insert.run(4, 'Temp new', Date.now(), 1)
    insert.run(5, 'Temp old', Date.now() - 25 * 60 * 60_000, 1)
    await updateChat(db, actor, { workspaceSlug: 'ws', chatId: 2, pinned: true })
    await updateChat(db, actor, { workspaceSlug: 'ws', chatId: 3, archived: true })
    const page = await listChats(db, actor, 'ws')
    assert.deepEqual(
      page.pinned?.map(chat => chat.id),
      [2]
    )
    assert.deepEqual(
      page.chats.map(chat => chat.id),
      [1]
    )
    const archive = await listChats(db, actor, 'ws', { archived: true })
    assert.deepEqual(
      archive.chats.map(chat => [chat.id, chat.archived]),
      [[3, true]]
    )
    assert.equal(archive.pinned, undefined)
    // A search finds pinned and archived chats too; temporary ones never.
    assert.deepEqual(
      (await listChats(db, actor, 'ws', { query: 'Tw' })).chats.map(chat => chat.id),
      [2]
    )
    assert.deepEqual(
      (await listChats(db, actor, 'ws', { query: 'Thr' })).chats.map(chat => chat.id),
      [3]
    )
    assert.equal((await listChats(db, actor, 'ws', { query: 'Temp' })).chats.length, 0)
    // A temporary chat a day past its last message is gone; a newer one stays (it opens, but is not listed).
    assert.deepEqual(
      raw
        .prepare('select id from ai_chats where temporary = 1')
        .all()
        .map(row => row.id),
      [4]
    )
    assert.equal((await getChat(db, actor, 'ws', 4)).temporary, true)
    // Archiving a pinned chat unpins it.
    await updateChat(db, actor, { workspaceSlug: 'ws', chatId: 2, archived: true })
    assert.equal(raw.prepare('select pinned_at from ai_chats where id = 2').get()?.pinned_at, null)
  } finally {
    raw.close()
  }
})

test('several chats are archived or deleted at once, only the member own', async () => {
  const { raw, db } = openDb()
  try {
    raw.exec(`insert into user(id, name, email, email_verified, created_at, updated_at) values (2, 'B', 'b@example.com', 1, 1, 1);
      insert into ai_chats(id, user_id, workspace_id, title) values (2, 1, 1, 'Mine'), (3, 2, 1, 'Theirs');`)
    assert.equal(await bulkChats(db, actor, { workspaceSlug: 'ws', chatIds: [1, 3], action: 'archive' }), 1)
    assert.notEqual(raw.prepare('select archived_at from ai_chats where id = 1').get()?.archived_at, null)
    assert.equal(raw.prepare('select archived_at from ai_chats where id = 3').get()?.archived_at, null)
    assert.equal(await bulkChats(db, actor, { workspaceSlug: 'ws', chatIds: [1, 2, 3], action: 'delete' }), 2)
    assert.deepEqual(
      raw
        .prepare('select id from ai_chats')
        .all()
        .map(row => row.id),
      [3]
    )
  } finally {
    raw.close()
  }
})

test('skills run as commands named in plain ASCII, built-in commands first', () => {
  assert.equal(skillCommand('Viết báo cáo tuần'), 'viet-bao-cao-tuan')
  assert.equal(skillCommand('Đánh giá PR'), 'danh-gia-pr')
  assert.deepEqual(
    skillCommands([{ name: 'Compact' }, { name: 'Review' }, { name: 'review!' }, { name: '***' }]).map(
      skill => skill.command
    ),
    ['review']
  )
  assert.deepEqual(parseCommandText('/review  the API\nplease'), { name: 'review', args: 'the API\nplease' })
  assert.equal(parseCommandText('review'), null)
})

test('deleting a chat deletes its files except those a branch still shows', async () => {
  const { raw, db } = openDb()
  try {
    raw.exec(`insert into ai_chats(id, user_id, workspace_id, title) values (2, 1, 1, 'Plan (2)');
      insert into ai_chat_files(id, user_id, workspace_id, chat_id, key, name, media_type, size) values
        (1, 1, 1, 1, 'k1', 'a.png', 'image/png', 1), (12, 1, 1, 1, 'k12', 'b.pdf', 'application/pdf', 1);`)
    // The branch shows file 1 only; "/ai/files/1" must not match file 12.
    const part = { type: 'file', mediaType: 'image/png', url: '/api/v1/workspaces/ws/ai/files/1' }
    raw
      .prepare('insert into ai_chat_messages(chat_id, message_id, role, message) values (2, ?, ?, ?)')
      .run('f1', 'user', JSON.stringify({ id: 'f1', role: 'user', parts: [part] }))
    const deleted: string[][] = []
    const bucket = { delete: async (keys: string[]) => void deleted.push(keys) } as unknown as R2Bucket
    await deleteChatFiles(db, bucket, 1, 1)
    assert.deepEqual(deleted, [['k12']])
    assert.deepEqual(
      raw
        .prepare('select id from ai_chat_files')
        .all()
        .map(row => row.id),
      [1]
    )
  } finally {
    raw.close()
  }
})

test('a chart needs one value per label in every series, and one series for a pie', () => {
  const chart = { type: 'line', title: 'SJC', labels: ['5/12', '7/12'], series: [{ name: 'Bán', values: [138, null] }] }
  assert.equal(aiChartSchema.safeParse(chart).success, true)
  assert.equal(aiChartSchema.safeParse({ ...chart, series: [{ name: 'Bán', values: [138] }] }).success, false)
  const twoSeries = [...chart.series, { name: 'Mua', values: [135, 134] }]
  assert.equal(aiChartSchema.safeParse({ ...chart, type: 'pie', series: twoSeries }).success, false)
})

test('the approval mode decides which calls wait for the member', () => {
  const tools = {
    tools: { list_projects: {}, create_work_item: {}, load_skill: {}, show_chart: {}, deepwiki__ask: {}, custom_mcp_read: {} },
    approval: { create_work_item: 'user-approval', deepwiki__ask: 'user-approval' },
    requiredApproval: { custom_mcp_read: 'user-approval' },
    instructions: '',
    close: async () => undefined
  } as unknown as AgentTools
  assert.deepEqual(approvalsFor(tools, 'yolo'), { custom_mcp_read: 'user-approval' })
  assert.deepEqual(approvalsFor(tools, 'auto'), {
    create_work_item: 'user-approval',
    deepwiki__ask: 'user-approval',
    custom_mcp_read: 'user-approval'
  })
  // Loading a skill only reads the agent's own instructions and a chart only shows data, so they never ask.
  assert.deepEqual(approvalsFor(tools, 'ask'), {
    list_projects: 'user-approval',
    create_work_item: 'user-approval',
    deepwiki__ask: 'user-approval',
    custom_mcp_read: 'user-approval'
  })
})

test('replies and approval continuations require current project membership', async () => {
  const { raw, db } = openDb()
  try {
    raw.exec(`
      insert into projects(id, name, identifier, workspace_id) values (1, 'Project', 'PRJ', 1);
      insert into project_members(project_id, workspace_id, member_id, role) values (1, 1, 1, 20);
      update ai_chats set project_id = 1 where id = 1;
      update project_members set is_active = 0 where project_id = 1 and member_id = 1;
    `)
    await assert.rejects(chatReply(db, actor, 'ws', 1, {
      text: 'Continue', messageId: 'next', parentId: 'a2b', fileIds: []
    }), { status: 403 })
    await assert.rejects(chatReply(db, actor, 'ws', 1, {
      approvals: [{ id: 'pending', approved: true }]
    }), { status: 403 })
  } finally {
    raw.close()
  }
})

test('chart series get distinct palette colors, and keep the ones the model chose', () => {
  const name = (value: string) => value.replace(/^var\(--ai-chart-(\w+)\)$/, '$1')
  assert.deepEqual(chartColors([], 3).map(name), ['blue', 'orange', 'green'])
  // Chosen colors stay, and the others skip them; gray only when asked for.
  assert.deepEqual(chartColors([undefined, 'blue', 'gray'], 4).map(name), ['orange', 'blue', 'gray', 'green'])
  // More items than colors: the palette comes round again.
  assert.equal(chartColors([], 10).map(name)[8], 'blue')
})


test('batch file deletion preserves references in another chat and removes only unused objects', async () => {
  const { raw, db } = openDb()
  try {
    raw.exec(`insert into ai_chats(id, user_id, workspace_id, title) values (2, 1, 1, 'Second'), (3, 1, 1, 'Branch');
      insert into ai_chat_files(id, user_id, workspace_id, chat_id, key, name, media_type, size) values
        (1, 1, 1, 1, 'k1', 'a.png', 'image/png', 1), (2, 1, 1, 2, 'k2', 'b.png', 'image/png', 1);`)
    raw.prepare('insert into ai_chat_messages(chat_id, message_id, role, message) values (3, ?, ?, ?)')
      .run('file', 'user', JSON.stringify({ id: 'file', role: 'user', parts: [{ type: 'file', url: '/ai/files/1' }] }))
    const deleted: string[][] = []
    const bucket = { delete: async (keys: string[]) => void deleted.push(keys) } as unknown as R2Bucket
    await deleteChatsFiles(db, bucket, 1, [1, 2])
    assert.deepEqual(deleted, [['k2']])
    assert.deepEqual(raw.prepare('select id from ai_chat_files').all().map(row => row.id), [1])
  } finally {
    raw.close()
  }
})

test('chat checkpoint rolls back messages and leaf together and can be retried', async () => {
  const { saveChatCheckpoint } = await import('../src/server/ai/chat')
  const { raw, db } = openDb()
  try {
    const branch = [
      { id: 'new-user', role: 'user' as const, parts: [{ type: 'text' as const, text: 'Hello' }] },
      { id: 'new-answer', role: 'assistant' as const, parts: [{ type: 'text' as const, text: 'Hi' }] }
    ]
    raw.exec(`create trigger fail_checkpoint before insert on ai_chat_messages when new.message_id = 'new-answer' begin select raise(abort, 'failure'); end`)
    await assert.rejects(saveChatCheckpoint(db, 1, branch, 0, { leafMessageId: 'new-answer' }))
    assert.equal((raw.prepare('select leaf_message_id from ai_chats where id = 1').get() as { leaf_message_id: string }).leaf_message_id, 'a2b')
    assert.equal((raw.prepare("select count(*) as n from ai_chat_messages where message_id like 'new-%'").get() as { n: number }).n, 0)
    raw.exec('drop trigger fail_checkpoint')
    await saveChatCheckpoint(db, 1, branch, 0, { leafMessageId: 'new-answer' })
    assert.equal((raw.prepare('select leaf_message_id from ai_chats where id = 1').get() as { leaf_message_id: string }).leaf_message_id, 'new-answer')
    assert.equal((raw.prepare("select parent_message_id from ai_chat_messages where message_id = 'new-answer'").get() as { parent_message_id: string }).parent_message_id, 'new-user')
  } finally { raw.close() }
})
