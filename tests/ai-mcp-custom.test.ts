import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test, vi } from 'vitest'
import { createLocalD1 } from '../scripts/maintenance/d1-shim'
import { getDb } from '../src/db/client'
import {
  customMcpServersFor,
  deleteMcpServer,
  listMcpServers,
  listOwnedMcpServers,
  saveMcpServer,
  saveOwnedMcpServer,
  type McpOwnerRef
} from '../src/server/ai/mcp'
import { ownedValuesTarget, resolveMcpOwner } from '../src/server/ai/mcp-access'
import { ServiceError } from '../src/server/common/errors'
import type { AiMcpServerFormValues } from '../src/types/ai/schema'
import type { Actor } from '../src/types/auth/schema'

vi.mock('../src/server/common/env', async importOriginal => ({
  ...(await importOriginal<typeof import('../src/server/common/env')>()),
  getEnv: () => ({ INSTANCE_ENCRYPTION_KEY: 'test-secret' })
}))

/**
 * Workspace `ws` (id 1) with admin 1, member 2 and guest 3; user 4 is outside it. Project 10 has member 2 as a
 * project member (not admin) and member 5 as its admin; workspace admin 1 has not joined it.
 */
function openDb() {
  const raw = new DatabaseSync(':memory:')
  for (const name of readdirSync('drizzle')
    .filter(name => /^\d+.*\.sql$/.test(name))
    .sort())
    raw.exec(readFileSync(`drizzle/${name}`, 'utf8'))
  const users = [1, 2, 3, 4, 5]
    .map(
      id =>
        `insert into user(id, name, email, email_verified, created_at, updated_at) values (${id}, 'U${id}', 'u${id}@example.com', 1, 1, 1);`
    )
    .join('\n')
  raw.exec(`pragma foreign_keys = on;
    ${users}
    insert into workspaces(id, name, slug, owner_id) values (1, 'Workspace', 'ws', 1);
    insert into workspace_members(member_id, workspace_id, role) values (1, 1, 20), (2, 1, 15), (3, 1, 5), (5, 1, 15);
    insert into projects(id, name, identifier, workspace_id) values (10, 'Web', 'WEB', 1);
    insert into project_members(project_id, workspace_id, member_id, role) values (10, 1, 2, 15), (10, 1, 5, 20);`)
  return { raw, db: getDb(createLocalD1(raw)) }
}

const as = (userId: number) => ({ userId }) as Actor
const server = (url = 'https://mcp.example.com/mcp'): AiMcpServerFormValues => ({
  name: 'GitHub',
  description: '',
  transport: 'http',
  url,
  headers: [{ name: 'Authorization', value: 'Bearer {{token}}' }],
  fields: [{ key: 'token', label: 'Token', type: 'secret', required: true, description: '' }],
  isActive: true
})

async function rejects(promise: Promise<unknown>, code: string) {
  await assert.rejects(promise, (error: unknown) => error instanceof ServiceError && error.code === code)
}

test('who may add MCP servers where', async () => {
  const { raw, db } = openDb()
  try {
    // Workspace: admins only, also to view.
    assert.deepEqual((await resolveMcpOwner(db, as(1), { scope: 'workspace', workspaceSlug: 'ws' }, 'edit')).ref, {
      scope: 'workspace',
      workspaceId: 1
    })
    await rejects(resolveMcpOwner(db, as(2), { scope: 'workspace', workspaceSlug: 'ws' }, 'view'), 'FORBIDDEN')

    // Project: project members see it, project admins and workspace admins (even unjoined) change it.
    const project = { scope: 'project' as const, workspaceSlug: 'ws', projectId: 10 }
    assert.equal((await resolveMcpOwner(db, as(2), project, 'view')).canEdit, false)
    await rejects(resolveMcpOwner(db, as(2), project, 'edit'), 'FORBIDDEN')
    assert.equal((await resolveMcpOwner(db, as(5), project, 'edit')).canEdit, true)
    assert.equal((await resolveMcpOwner(db, as(1), project, 'edit')).canEdit, true)
    await rejects(resolveMcpOwner(db, as(3), project, 'view'), 'PROJECT_NOT_FOUND')

    // User: every member except guests and outsiders.
    assert.deepEqual((await resolveMcpOwner(db, as(2), { scope: 'user', workspaceSlug: 'ws' }, 'edit')).ref, {
      scope: 'user',
      userId: 2
    })
    await rejects(resolveMcpOwner(db, as(3), { scope: 'user', workspaceSlug: 'ws' }, 'edit'), 'FORBIDDEN')
    await rejects(resolveMcpOwner(db, as(4), { scope: 'user', workspaceSlug: 'ws' }, 'edit'), 'WORKSPACE_NOT_FOUND')
  } finally {
    raw.close()
  }
})

test('added servers need https and the instance switch, and stay apart from instance servers', async () => {
  const { raw, db } = openDb()
  try {
    const workspace: McpOwnerRef = { scope: 'workspace', workspaceId: 1 }
    const mine: McpOwnerRef = { scope: 'user', userId: 2 }
    await rejects(
      saveOwnedMcpServer(db, as(1), workspace, null, server('http://mcp.example.com')),
      'AI_MCP_HTTPS_REQUIRED'
    )

    const instanceId = await saveMcpServer(db, as(1), null, server())
    const workspaceId = await saveOwnedMcpServer(db, as(1), workspace, null, server())
    const userId = await saveOwnedMcpServer(db, as(2), mine, null, server())

    assert.deepEqual(
      (await listMcpServers(db)).map(item => item.id),
      [instanceId]
    )
    assert.deepEqual(
      (await listOwnedMcpServers(db, workspace, true)).servers.map(item => item.id),
      [workspaceId]
    )
    assert.deepEqual(
      (await listOwnedMcpServers(db, mine, true)).servers.map(item => item.id),
      [userId]
    )
    // Another owner cannot change it, and the admin console cannot delete it.
    await rejects(saveOwnedMcpServer(db, as(3), { scope: 'user', userId: 3 }, userId, server()), 'NOT_FOUND')
    await rejects(saveMcpServer(db, as(1), workspaceId, server()), 'NOT_FOUND')
    await deleteMcpServer(db, workspaceId)
    assert.equal((await listOwnedMcpServers(db, workspace, true)).servers.length, 1)

    raw.exec("insert into instance_configurations(key, value, category) values ('ENABLE_CUSTOM_MCP', '0', 'AI')")
    await rejects(saveOwnedMcpServer(db, as(1), workspace, null, server()), 'AI_CUSTOM_MCP_DISABLED')
    assert.equal((await listOwnedMcpServers(db, workspace, true)).enabled, false)
  } finally {
    raw.close()
  }
})

test('owners fill in values at their level, and members may add their own for workspace servers', async () => {
  const { raw, db } = openDb()
  try {
    const workspaceServer = await saveOwnedMcpServer(db, as(1), { scope: 'workspace', workspaceId: 1 }, null, server())
    const projectServer = await saveOwnedMcpServer(
      db,
      as(5),
      { scope: 'project', workspaceId: 1, projectId: 10 },
      null,
      server()
    )
    const userServer = await saveOwnedMcpServer(db, as(2), { scope: 'user', userId: 2 }, null, server())
    const ws = { workspaceSlug: 'ws' }

    assert.deepEqual(await ownedValuesTarget(db, as(1), workspaceServer, 'workspace', ws), { workspaceId: 1 })
    assert.deepEqual(await ownedValuesTarget(db, as(2), workspaceServer, 'user', ws), { workspaceId: 1, userId: 2 })
    await rejects(ownedValuesTarget(db, as(2), workspaceServer, 'workspace', ws), 'FORBIDDEN')

    assert.deepEqual(await ownedValuesTarget(db, as(5), projectServer, 'project', { ...ws, projectId: 10 }), {
      workspaceId: 1,
      projectId: 10
    })
    await rejects(ownedValuesTarget(db, as(2), projectServer, 'project', { ...ws, projectId: 10 }), 'FORBIDDEN')

    assert.deepEqual(await ownedValuesTarget(db, as(2), userServer, 'user', ws), { userId: 2 })
    await rejects(ownedValuesTarget(db, as(5), userServer, 'user', ws), 'NOT_FOUND')

    // Instance servers keep the old rules.
    assert.equal(
      await ownedValuesTarget(db, as(1), await saveMcpServer(db, as(1), null, server()), 'default', ws),
      null
    )
  } finally {
    raw.close()
  }
})

test("a chat reaches the workspace's, its project's and (for members) the user's active servers", async () => {
  const { raw, db } = openDb()
  try {
    const ids = {
      workspace: await saveOwnedMcpServer(db, as(1), { scope: 'workspace', workspaceId: 1 }, null, server()),
      project: await saveOwnedMcpServer(db, as(5), { scope: 'project', workspaceId: 1, projectId: 10 }, null, server()),
      user: await saveOwnedMcpServer(db, as(2), { scope: 'user', userId: 2 }, null, server()),
      otherUser: await saveOwnedMcpServer(db, as(5), { scope: 'user', userId: 5 }, null, server()),
      off: await saveOwnedMcpServer(db, as(1), { scope: 'workspace', workspaceId: 1 }, null, {
        ...server(),
        isActive: false
      })
    }
    const reach = async (call: { projectId: number | null; withUser: boolean }) =>
      (await customMcpServersFor(db, { workspaceId: 1, userId: 2, ...call })).map(row => row.id)

    assert.deepEqual(await reach({ projectId: 10, withUser: true }), [ids.workspace, ids.project, ids.user])
    assert.deepEqual(await reach({ projectId: null, withUser: true }), [ids.workspace, ids.user])
    assert.deepEqual(await reach({ projectId: null, withUser: false }), [ids.workspace])

    raw.exec("insert into instance_configurations(key, value, category) values ('ENABLE_CUSTOM_MCP', '0', 'AI')")
    assert.deepEqual(await reach({ projectId: 10, withUser: true }), [])
  } finally {
    raw.close()
  }
})
