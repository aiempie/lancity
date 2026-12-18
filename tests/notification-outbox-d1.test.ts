import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'vitest'
import { createLocalD1 } from '../scripts/maintenance/d1-shim'
import { getDb } from '../src/db/client'
import { notifications } from '../src/db/schema/notification'
import { enqueueOutboxChild } from '../src/server/common/outbox'
import { loadNotificationDetails } from '../src/server/notification/queries'
import type { InfraEnv } from '../src/server/common/env'

function openDb() {
  const raw = new DatabaseSync(':memory:')
  for (const name of readdirSync('drizzle').filter(name => /^\d+.*\.sql$/.test(name)).sort())
    raw.exec(readFileSync(`drizzle/${name}`, 'utf8'))
  raw.exec(`pragma foreign_keys = on;
    insert into user(id, name, email, email_verified, created_at, updated_at) values (1, 'Admin', 'admin@example.test', 1, 1, 1);
    insert into workspaces(id, name, slug, owner_id) values (1, 'Workspace', 'ws', 1);`)
  const d1 = createLocalD1(raw)
  let batches = 0
  const batch = d1.batch.bind(d1)
  d1.batch = (...args: Parameters<typeof d1.batch>) => { batches++; return batch(...args) }
  return { raw, d1, db: getDb(d1), batches: () => batches }
}

test('notification details use one batch for many repeated users and issue identifiers', async () => {
  const { raw, db, batches } = openDb()
  try {
    const insert = raw.prepare(`insert into notifications(entity_identifier, entity_name, title, sender, receiver_id, triggered_by_id, workspace_id)
      values (?, 'issue', 'test', 'assigned', 1, 1, 1)`)
    for (let id = 1; id <= 150; id++) insert.run(id)
    const rows = await db.select().from(notifications)
    const before = batches()
    const details = await loadNotificationDetails(db, 1, rows)
    assert.equal(batches() - before, 1)
    assert.equal(details.users.get(1)?.display_name, 'Admin')
    assert.equal(details.intake.size, 0)
  } finally { raw.close() }
})

test('outbox child keeps its stable key across publication failures and retries', async () => {
  const { raw, d1, db } = openDb()
  let calls = 0
  const env = { DB: d1, JOBS_QUEUE: { send: async () => { calls++; if (calls === 1) throw new Error('offline') } } } as unknown as InfraEnv
  try {
    await assert.rejects(enqueueOutboxChild(db, 'child:1', 'test', { value: 1 }, env), /offline/)
    assert.equal(raw.prepare('select count(*) as n from job_outbox').get()?.n, 1)
    assert.equal(raw.prepare('select published_at from job_outbox').get()?.published_at, null)
    await enqueueOutboxChild(db, 'child:1', 'test', { value: 2 }, env)
    await enqueueOutboxChild(db, 'child:1', 'test', { value: 3 }, env)
    const row = raw.prepare('select payload, published_at from job_outbox').get()
    assert.equal(row?.payload, '{"value":1}')
    assert.notEqual(row?.published_at, null)
    assert.equal(calls, 2)
  } finally { raw.close() }
})
