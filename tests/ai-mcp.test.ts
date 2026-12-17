import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test, vi } from 'vitest'
import { createLocalD1 } from '../scripts/maintenance/d1-shim'
import { getDb } from '../src/db/client'
import { fillTemplate, getMcpServerRow, missingFields, resolveMcpValues, saveMcpServer, saveMcpValues } from '../src/server/ai/mcp'
import type { Actor } from '../src/types/auth/schema'

// Secrets are encrypted with INSTANCE_ENCRYPTION_KEY from the Workers env, which unit tests do not have.
vi.mock('../src/server/common/env', async importOriginal => ({
  ...(await importOriginal<typeof import('../src/server/common/env')>()),
  getEnv: () => ({ INSTANCE_ENCRYPTION_KEY: 'test-secret' })
}))

function openDb() {
  const raw = new DatabaseSync(':memory:')
  for (const name of readdirSync('drizzle')
    .filter(name => /^\d+.*\.sql$/.test(name))
    .sort())
    raw.exec(readFileSync(`drizzle/${name}`, 'utf8'))
  raw.exec(`pragma foreign_keys = on;
    insert into user(id, name, email, email_verified, created_at, updated_at) values (1, 'Admin', 'admin@example.com', 1, 1, 1);
    insert into user(id, name, email, email_verified, created_at, updated_at) values (2, 'Member', 'member@example.com', 1, 1, 1);
    insert into workspaces(id, name, slug, owner_id) values (1, 'Workspace', 'ws', 1);
    insert into ai_agents(id, name) values (1, 'Chat');`)
  return { raw, db: getDb(createLocalD1(raw)) }
}

const actor = { userId: 1 } as Actor

test('templates insert values, URL-encode them for the URL and leave unknown keys empty', () => {
  const values = { site: 'a b', api_key: 'k/1' }
  assert.equal(
    fillTemplate('https://{{site}}.example.com/{{ api_key }}', values, true),
    'https://a%20b.example.com/k%2F1'
  )
  assert.equal(fillTemplate('Bearer {{api_key}}', values), 'Bearer k/1')
  assert.equal(fillTemplate('x-{{missing}}', values), 'x-')
  // Only lowercase keys are placeholders.
  assert.equal(fillTemplate('{{Site}}', values), '{{Site}}')
})

test('required fields without a value are reported', () => {
  const fields = [
    { key: 'site', label: 'Site', type: 'text' as const, required: true, description: '' },
    { key: 'api_key', label: 'Key', type: 'secret' as const, required: true, description: '' },
    { key: 'team', label: 'Team', type: 'text' as const, required: false, description: '' }
  ]
  assert.deepEqual(missingFields(fields, { site: 'x', api_key: '' }), ['api_key'])
  assert.deepEqual(missingFields(fields, { site: 'x', api_key: 'y' }), [])
})

test('values resolve user over workspace over agent over default; secrets are encrypted and decrypted', async () => {
  const { raw, db } = openDb()
  try {
    const serverId = await saveMcpServer(db, actor, null, {
      name: 'Docs',
      description: '',
      transport: 'http',
      url: 'https://{{site}}.example.com/mcp',
      headers: [{ name: 'Authorization', value: 'Bearer {{api_key}}' }],
      fields: [
        { key: 'site', label: 'Site', type: 'text', required: true, description: '' },
        { key: 'api_key', label: 'Key', type: 'secret', required: true, description: '' },
        { key: 'team', label: 'Team', type: 'text', required: false, description: '' }
      ],
      isActive: true
    })
    const server = await getMcpServerRow(db, serverId)
    await saveMcpValues(db, actor, serverId, 'default', {}, { site: 'default', api_key: 'default-key', team: 'core' })
    await saveMcpValues(db, actor, serverId, 'agent', { agentId: 1 }, { site: 'agent' })
    await saveMcpValues(db, actor, serverId, 'workspace', { workspaceId: 1 }, { site: 'workspace' })
    await saveMcpValues(db, actor, serverId, 'user', { userId: 2 }, { api_key: 'member-key', unknown: 'ignored' })

    const stored = raw
      .prepare("select value, is_encrypted from ai_mcp_values where key = 'api_key' and scope = 'user'")
      .get()
    assert.equal(stored?.is_encrypted, 1)
    assert.notEqual(stored?.value, 'member-key')
    assert.equal(raw.prepare("select count(*) as n from ai_mcp_values where key = 'unknown'").get()?.n, 0)

    assert.deepEqual(await resolveMcpValues(db, server, {}), { site: 'default', api_key: 'default-key', team: 'core' })
    assert.deepEqual(await resolveMcpValues(db, server, { agentId: 1 }), {
      site: 'agent',
      api_key: 'default-key',
      team: 'core'
    })
    assert.deepEqual(await resolveMcpValues(db, server, { agentId: 1, workspaceId: 1, userId: 2 }), {
      site: 'workspace',
      api_key: 'member-key',
      team: 'core'
    })
    // Another member gets the shared values.
    assert.equal((await resolveMcpValues(db, server, { agentId: 1, workspaceId: 1, userId: 1 })).api_key, 'default-key')

    // '' clears one level, so the less specific value applies again.
    await saveMcpValues(db, actor, serverId, 'workspace', { workspaceId: 1 }, { site: '' })
    assert.equal((await resolveMcpValues(db, server, { agentId: 1, workspaceId: 1 })).site, 'agent')

    // Removing a field from the server drops its stored values.
    await saveMcpServer(db, actor, serverId, {
      name: 'Docs',
      description: '',
      transport: 'http',
      url: 'https://{{site}}.example.com/mcp',
      headers: [],
      fields: [{ key: 'site', label: 'Site', type: 'text', required: true, description: '' }],
      isActive: true
    })
    const updated = await getMcpServerRow(db, serverId)
    assert.deepEqual(await resolveMcpValues(db, updated, { agentId: 1, workspaceId: 1, userId: 2 }), { site: 'agent' })
  } finally {
    raw.close()
  }
})
