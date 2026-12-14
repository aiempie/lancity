import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'vitest'
import { createLocalD1 } from '../scripts/maintenance/d1-shim'
import { getDb } from '../src/db/client'
import { bulkChats, getChat } from '../src/server/ai/chat'
import {
  countChatShares,
  revokeShare,
  sharedDocument,
  shareDocument,
  unshareDocument,
  workspaceShares
} from '../src/server/ai/shares'
import type { Actor } from '../src/types/auth/schema'

const owner: Actor = { userId: 1 }
const member: Actor = { userId: 2 }
const outsider: Actor = { userId: 3 }

const documentCall = (version: number, content: string) => ({
  type: 'tool-create_document',
  toolCallId: `c${version}`,
  state: 'output-available',
  input: {},
  output: { documentId: 'doc-a', version, title: 'Báo cáo', kind: 'html', content }
})

/**
 * Workspace 1 with project 1: member 1 (admin, in the project) owns chat 1 (in the project) and chat 2 (none); member
 * 2 is in the workspace but not the project; member 3 is outside. Chat 1 has versions 1 and 2 of document doc-a.
 */
function openDb() {
  const raw = new DatabaseSync(':memory:')
  for (const name of readdirSync('drizzle')
    .filter(name => /^\d+.*\.sql$/.test(name))
    .sort())
    raw.exec(readFileSync(`drizzle/${name}`, 'utf8'))
  raw.exec(`pragma foreign_keys = on;
    insert into user(id, name, email, email_verified, created_at, updated_at) values
      (1, 'An', 'an@example.com', 1, 1, 1), (2, 'Bình', 'binh@example.com', 1, 1, 1), (3, 'Chi', 'chi@example.com', 1, 1, 1);
    insert into workspaces(id, name, slug, owner_id) values (1, 'Workspace', 'ws', 1);
    insert into workspace_members(workspace_id, member_id, role) values (1, 1, 20), (1, 2, 15);
    insert into projects(id, name, identifier, workspace_id) values (1, 'Web', 'WEB', 1);
    insert into project_members(project_id, workspace_id, member_id, role) values (1, 1, 1, 20);
    insert into ai_chats(id, user_id, workspace_id, project_id, title) values (1, 1, 1, 1, 'Plan'), (2, 1, 1, null, 'Other');`)
  const add = raw.prepare('insert into ai_chat_messages(chat_id, message_id, role, message) values (1, ?, ?, ?)')
  add.run('a1', 'assistant', JSON.stringify({ id: 'a1', role: 'assistant', parts: [documentCall(1, '<p>v1</p>')] }))
  add.run('a2', 'assistant', JSON.stringify({ id: 'a2', role: 'assistant', parts: [documentCall(2, '<p>v2</p>')] }))
  return { raw, db: getDb(createLocalD1(raw)) }
}

const input = { workspaceSlug: 'ws', chatId: 1, documentId: 'doc-a' }

test('a link holds a copy of the chosen version and keeps its address when changed', async () => {
  const { raw, db } = openDb()
  try {
    const first = await shareDocument(db, owner, { ...input, version: 1, audience: 'workspace' })
    assert.equal(first.token.length, 32)
    assert.deepEqual([first.version, first.audience, first.expiresAt], [1, 'workspace', null])
    const opened = await sharedDocument(db, member, first.token)
    assert.equal(opened.status === 'ok' && opened.document.content, '<p>v1</p>')
    // The same link, now version 2, public, for 7 days.
    const second = await shareDocument(db, owner, { ...input, version: 2, audience: 'public', expiresIn: '7' })
    assert.equal(second.token, first.token)
    assert.equal(second.version, 2)
    const days = (Date.parse(second.expiresAt!) - Date.now()) / 86_400_000
    assert.ok(days > 6.9 && days <= 7)
    // Saving again without an expiry keeps it.
    const third = await shareDocument(db, owner, { ...input, version: 2, audience: 'public' })
    assert.equal(third.expiresAt, second.expiresAt)
    assert.deepEqual(
      (await getChat(db, owner, 'ws', 1)).shares.map(share => share.token),
      [first.token]
    )
    // Only versions the chat has, only the owner's chat, project only for a chat in a project.
    await assert.rejects(shareDocument(db, owner, { ...input, version: 9, audience: 'public' }), /Document not found/)
    await assert.rejects(shareDocument(db, member, { ...input, version: 1, audience: 'public' }), /Chat not found/)
    await assert.rejects(
      shareDocument(db, owner, { ...input, chatId: 2, version: 1, audience: 'project' }),
      /no project/
    )
    assert.equal(raw.prepare('select count(*) n from ai_document_shares').get()?.n, 1)
  } finally {
    raw.close()
  }
})

test('who may open a link depends on its audience, and an expired or removed link opens for no one', async () => {
  const { raw, db } = openDb()
  try {
    const { token } = await shareDocument(db, owner, { ...input, version: 2, audience: 'project' })
    assert.equal((await sharedDocument(db, owner, token)).status, 'ok')
    // In the workspace but not the project, outside the workspace, or signed out.
    assert.equal((await sharedDocument(db, member, token)).status, 'missing')
    assert.equal((await sharedDocument(db, outsider, token)).status, 'missing')
    assert.equal((await sharedDocument(db, null, token)).status, 'login')
    const project = await sharedDocument(db, owner, token)
    assert.equal(project.status === 'ok' && project.document.projectName, 'Web')
    await shareDocument(db, owner, { ...input, version: 2, audience: 'workspace' })
    assert.equal((await sharedDocument(db, member, token)).status, 'ok')
    assert.equal((await sharedDocument(db, outsider, token)).status, 'missing')
    await shareDocument(db, owner, { ...input, version: 2, audience: 'public' })
    const visitor = await sharedDocument(db, null, token)
    assert.equal(visitor.status === 'ok' && visitor.document.sharedBy, 'An')
    raw.exec(`update ai_document_shares set expires_at = ${Date.now() - 1000}`)
    assert.equal((await sharedDocument(db, null, token)).status, 'missing')
    assert.equal((await getChat(db, owner, 'ws', 1)).shares.length, 0)
    assert.equal((await workspaceShares(db, owner, 'ws'))[0].expired, true)
    await unshareDocument(db, owner, input)
    assert.equal((await sharedDocument(db, owner, token)).status, 'missing')
    assert.equal((await sharedDocument(db, owner, 'nope')).status, 'missing')
  } finally {
    raw.close()
  }
})

test('deleting a chat keeps its links unless the member removes them too', async () => {
  const { raw, db } = openDb()
  try {
    const { token } = await shareDocument(db, owner, { ...input, version: 1, audience: 'public' })
    assert.equal(await countChatShares(db, owner, 'ws', [1, 2]), 1)
    // Another member's count leaves out chats that are not theirs.
    assert.equal(await countChatShares(db, member, 'ws', [1]), 0)
    await bulkChats(db, owner, { workspaceSlug: 'ws', chatIds: [1], action: 'delete' })
    assert.equal(raw.prepare('select chat_id from ai_document_shares').get()?.chat_id, null)
    assert.equal((await sharedDocument(db, null, token)).status, 'ok')

    const again = openDb()
    try {
      await shareDocument(again.db, owner, { ...input, version: 1, audience: 'public' })
      await bulkChats(again.db, owner, { workspaceSlug: 'ws', chatIds: [1], action: 'delete', deleteShares: true })
      assert.equal(again.raw.prepare('select count(*) n from ai_document_shares').get()?.n, 0)
    } finally {
      again.raw.close()
    }
  } finally {
    raw.close()
  }
})

test('workspace admins list and revoke every link; other members cannot', async () => {
  const { raw, db } = openDb()
  try {
    await shareDocument(db, owner, { ...input, version: 1, audience: 'public' })
    const [share] = await workspaceShares(db, owner, 'ws')
    assert.deepEqual([share.title, share.audience, share.sharedBy, share.chatId], ['Báo cáo', 'public', 'An', 1])
    await assert.rejects(workspaceShares(db, member, 'ws'))
    await assert.rejects(revokeShare(db, member, 'ws', share.id))
    await revokeShare(db, owner, 'ws', share.id)
    assert.equal((await sharedDocument(db, null, share.token)).status, 'missing')
    await assert.rejects(revokeShare(db, owner, 'ws', share.id), /not found/)
  } finally {
    raw.close()
  }
})
