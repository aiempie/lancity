import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'vitest'
import { createLocalD1 } from '../scripts/maintenance/d1-shim'
import { purgeDeletedFileAssets } from '../src/server/asset/jobs/file-asset'
import type { InfraEnv } from '../src/server/common/env'

const DAY = 86_400_000

test('deleted assets keep their R2 object for 7 days, then the object and the row go', async () => {
  const now = Date.UTC(2026, 0, 31)
  const raw = new DatabaseSync(':memory:')
  for (const name of readdirSync('drizzle')
    .filter(name => /^\d+.*\.sql$/.test(name))
    .sort())
    raw.exec(readFileSync(`drizzle/${name}`, 'utf8'))
  raw.exec(`pragma foreign_keys = on;
    insert into user(id, name, email, email_verified, created_at, updated_at) values (1, 'Admin', 'admin@example.com', 1, 1, 1);
    insert into workspaces(id, name, slug, owner_id) values (1, 'Workspace', 'ws', 1);
    insert into file_assets(id, asset, workspace_id, is_uploaded, is_deleted, deleted_at) values
      (1, 'ws/old', 1, 1, 1, ${now - 8 * DAY}),
      (2, 'ws/recent', 1, 1, 1, ${now - 2 * DAY}),
      (3, 'ws/shared', 1, 1, 0, null),
      (4, 'ws/shared', 1, 1, 1, ${now - 10 * DAY}),
      (5, 'ws/logo', 1, 1, 1, ${now - 9 * DAY}),
      (6, 'ws/hidden', 1, 1, 1, null);
    update workspaces set logo_asset_id = 5 where id = 1;`)
  const deleted: string[] = []
  const env = {
    DB: createLocalD1(raw),
    ASSET_BUCKET: { delete: async (keys: string[]) => void deleted.push(...keys) }
  } as unknown as InfraEnv

  assert.equal(await purgeDeletedFileAssets(env, now), 3)

  // Older than 7 days: rows 1, 4 and 5 are gone; the object of row 4 stays because row 3 still uses the key.
  assert.deepEqual(deleted.sort(), ['ws/logo', 'ws/old'])
  const ids = (raw.prepare('select id from file_assets order by id').all() as { id: number }[]).map(row => row.id)
  assert.deepEqual(ids, [2, 3, 6])
  // The workspace logo reference is cleared by `on delete set null`.
  assert.equal(
    (raw.prepare('select logo_asset_id from workspaces where id = 1').get() as { logo_asset_id: null }).logo_asset_id,
    null
  )

  // `DELETED_ASSET_PURGE_DAYS` changes the window.
  assert.equal(await purgeDeletedFileAssets({ ...env, DELETED_ASSET_PURGE_DAYS: '1' } as InfraEnv, now), 1)
  assert.deepEqual(deleted.sort(), ['ws/logo', 'ws/old', 'ws/recent'])
})
