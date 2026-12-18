import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { drizzle } from 'drizzle-orm/d1'
import { test, vi } from 'vitest'
import * as schema from '../src/db/schema'
import { getWorkspace } from '../src/server/workspace/service'
import { getWorkspaceHomePreference } from '../src/server/workspace/home'
import { getCurrentUser, getUserTimeZoneForRender, retrieveUserSettings } from '../src/server/identity/service'

const binding = vi.hoisted(() => ({ db: undefined as unknown }))
vi.mock('@/db/client', () => ({ getDb: () => binding.db }))

function fixture() {
  const sqlite = new DatabaseSync(':memory:')
  for (const file of readdirSync('drizzle')
    .filter(name => name.endsWith('.sql'))
    .sort()) {
    for (const part of readFileSync(`drizzle/${file}`, 'utf8').split('--> statement-breakpoint')) {
      if (part.trim()) sqlite.exec(part)
    }
  }
  sqlite.exec(`INSERT INTO user(id,name,email,created_at,updated_at) VALUES
    (1,'Owner','owner@example.com',1,1),(2,'Guest','guest@example.com',1,1),(3,'Other','other@example.com',1,1);
    INSERT INTO workspaces(id,name,slug,owner_id) VALUES(1,'Workspace','ws',1);
    INSERT INTO workspace_members(workspace_id,member_id,role) VALUES(1,1,20),(1,2,5);`)
  let queries = 0
  let beforeInsert: (() => void) | undefined
  const statement = (sql: string, params: unknown[] = []) => ({
    bind: (...values: unknown[]) => statement(sql, values),
    raw: async () => {
      queries++
      if (/^insert into "profiles"/i.test(sql) && beforeInsert) {
        const callback = beforeInsert
        beforeInsert = undefined
        callback()
      }
      const prepared = sqlite.prepare(sql) as ReturnType<DatabaseSync['prepare']> & {
        setReturnArrays(enabled: boolean): void
      }
      prepared.setReturnArrays(true)
      return prepared.all(...(params as never[]))
    },
    run: async () => {
      queries++
      sqlite.prepare(sql).run(...(params as never[]))
      return { success: true, results: [], meta: {} }
    }
  })
  const db = drizzle({ prepare: (sql: string) => statement(sql) } as unknown as D1Database, { schema })
  binding.db = db
  return {
    sqlite,
    db,
    queries: () => queries,
    interleave: (fn: () => void) => {
      beforeInsert = fn
    }
  }
}

test('workspace lookup uses one query and preserves role and membership checks', async () => {
  const f = fixture()
  assert.equal((await getWorkspace(f.db, { userId: 1 }, 'ws')).workspace.id, 1)
  assert.equal(f.queries(), 1)
  await assert.rejects(getWorkspace(f.db, { userId: 2 }, 'ws', 15), (error: { status: number }) => error.status === 403)
  await assert.rejects(getWorkspace(f.db, { userId: 3 }, 'ws'), (error: { status: number }) => error.status === 404)
  f.sqlite.exec('UPDATE workspace_members SET is_active=0 WHERE member_id=1')
  await assert.rejects(getWorkspace(f.db, { userId: 1 }, 'ws'), (error: { status: number }) => error.status === 404)
  f.sqlite.close()
})

test('home preferences reuse existing results and preserve customized values', async () => {
  const f = fixture()
  const actor = { userId: 1 }
  const initial = await getWorkspaceHomePreference(f.db, actor, 'ws')
  assert.equal(initial.length, 3)
  f.sqlite.exec("UPDATE workspace_home_preferences SET is_enabled=0, sort_order=42 WHERE key='recents'")
  const before = f.queries()
  const existing = await getWorkspaceHomePreference(f.db, actor, 'ws')
  assert.equal(f.queries() - before, 2)
  assert.equal(existing.find(item => item.key === 'recents')?.is_enabled, false)
  assert.equal(existing.find(item => item.key === 'recents')?.sort_order, 42)
  f.sqlite.close()
})

test('profile reads avoid no-op writes and concurrent creation preserves customized data', async () => {
  const f = fixture()
  assert.equal(await getUserTimeZoneForRender({ userId: 1 }), undefined)
  assert.equal(f.sqlite.prepare('SELECT count(*) AS n FROM profiles').get()?.n, 0)
  f.interleave(() =>
    f.sqlite.exec("INSERT INTO profiles(user_id,user_timezone,first_name) VALUES(1,'Europe/Paris','Saved')")
  )
  const current = await getCurrentUser({ userId: 1 })
  assert.equal(current.first_name, 'Saved')
  assert.equal(current.user_timezone, 'Europe/Paris')
  const before = f.queries()
  await getCurrentUser({ userId: 1 })
  assert.equal(f.queries() - before, 1)
  const start = f.queries()
  const settings = await retrieveUserSettings({ userId: 1 })
  assert.equal(f.queries() - start, 3)
  assert.equal(settings.workspace.fallback_workspace_slug, 'ws')
  const legacy = await getCurrentUser({ userId: 2 })
  assert.equal(legacy.user_timezone, 'Asia/Ho_Chi_Minh')
  assert.equal(f.sqlite.prepare('SELECT count(*) AS n FROM profiles WHERE user_id=2').get()?.n, 1)
  f.sqlite.close()
})
