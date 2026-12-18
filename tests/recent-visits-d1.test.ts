import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'vitest'
import { createLocalD1 } from '../scripts/maintenance/d1-shim'
import { getDb } from '../src/db/client'
import { listWorkspaceFavorites } from '../src/server/workspace/favorite'
import { getFavoriteEntitiesBatch } from '../src/server/workspace/presenters'
import { createRecentVisit, listUserRecentVisits, listUserRecentVisitsForMember, recordRecentVisit } from '../src/server/workspace/recent-visit'

function openDb() {
  const raw = new DatabaseSync(':memory:')
  for (const name of readdirSync('drizzle').filter(name => /^\d+.*\.sql$/.test(name)).sort())
    raw.exec(readFileSync(`drizzle/${name}`, 'utf8'))
  raw.exec(`pragma foreign_keys = on;
    insert into user(id, name, email, email_verified, created_at, updated_at) values
      (1, 'Owner', 'owner@example.com', 1, 1, 1), (2, 'Guest', 'guest@example.com', 1, 1, 1);
    insert into workspaces(id, name, slug, owner_id) values (1, 'Workspace', 'ws', 1), (2, 'Other', 'other', 1);
    insert into workspace_members(workspace_id, member_id, role) values (1, 1, 20), (1, 2, 5);
    insert into projects(id, name, identifier, workspace_id, logo_props) values (1, 'Project', 'PR', 1, '{"icon":"star"}');
    insert into project_members(project_id, workspace_id, member_id, role) values (1, 1, 1, 20), (1, 1, 2, 5);
    insert into pages(id, name, owned_by_id, workspace_id, access) values (1, 'Private', 1, 1, 1), (2, 'Public', 1, 1, 0);
    insert into project_pages(page_id, project_id, workspace_id) values (1, 1, 1), (2, 1, 1);`)
  const add = raw.prepare('insert into issues(id, name, sequence_id, project_id, workspace_id, created_by_id) values (?, ?, ?, 1, 1, ?)')
  for (let i = 1; i <= 21; i++) add.run(i, `Issue ${i}`, i, i === 1 ? 2 : 1)
  raw.exec('insert into issue_assignees(issue_id, assignee_id, project_id, workspace_id) values (1, 1, 1, 1)')
  const d1 = createLocalD1(raw)
  let prepares = 0
  const prepare = d1.prepare.bind(d1)
  d1.prepare = (query: string) => { prepares++; return prepare(query) }
  return { raw, db: getDb(d1), count: () => prepares }
}

test('recent visits load twenty issues in three database requests with the full shape', async () => {
  const { raw, db, count } = openDb()
  try {
    for (let i = 1; i <= 20; i++) raw.prepare(`insert into user_recent_visits
      (entity_name, entity_identifier, project_id, workspace_id, user_id, visited_at) values ('issue', ?, 1, 1, 1, ?)`).run(i, i)
    const before = count()
    const rows = await listUserRecentVisits(db, { userId: 1 }, 'ws')
    assert.equal(count() - before, 3)
    assert.equal(rows.length, 20)
    assert.equal(rows[0].entity_identifier, 20)
    assert.deepEqual(rows.at(-1)?.entity_data?.assignees, [1])
    assert.equal(rows.at(-1)?.entity_data?.project_identifier, 'PR')
    const lean = await listUserRecentVisitsForMember(db, { userId: 1 }, 1, undefined, true)
    assert.equal('assignees' in lean[0].entity_data!, false)
  } finally { raw.close() }
})

test('batch resolution keeps per-reference visibility, shapes, order and project membership', async () => {
  const { raw, db } = openDb()
  try {
    const refs = [
      { entityType: 'issue', entityIdentifier: 1, projectId: 1, workspaceId: 1 },
      { entityType: 'issue', entityIdentifier: 2, projectId: 1, workspaceId: 1 },
      { entityType: 'page', entityIdentifier: 2, projectId: 1, workspaceId: 1 },
      { entityType: 'project', entityIdentifier: 1, projectId: 1, workspaceId: 1 },
      { entityType: 'project', entityIdentifier: 1, projectId: 1, workspaceId: 2 }
    ]
    const guest = await getFavoriteEntitiesBatch(db, 2, refs, 'recent')
    assert.equal(guest[0]?.name, 'Issue 1')
    assert.equal(guest[1], null)
    assert.equal(guest[2], null)
    assert.deepEqual(guest[3]?.project_members, [1, 2])
    assert.deepEqual(guest[3]?.logo_props, { icon: 'star' })
    assert.equal(guest[4], null)
    const owner = await getFavoriteEntitiesBatch(db, 1, refs, 'recent')
    assert.equal(owner[2]?.name, 'Public')
    assert.equal((await getFavoriteEntitiesBatch(db, 1, refs, 'favorite'))[0], null)
    await assert.rejects(createRecentVisit(db, { userId: 2 }, 'ws', {
      entity_name: 'issue', entity_identifier: 2, project_id: 1
    }), { status: 404 })
  } finally { raw.close() }
})

test('recording bumps a visit and trims by visit time including legacy duplicates', async () => {
  const { raw, db } = openDb()
  try {
    for (let i = 1; i <= 20; i++) raw.prepare(`insert into user_recent_visits
      (entity_name, entity_identifier, project_id, workspace_id, user_id, visited_at) values ('issue', ?, 1, 1, 1, ?)`).run(i, i)
    const input = { userId: 1, workspaceId: 1, entity_name: 'issue' as const, entity_identifier: 1, project_id: 1 }
    await recordRecentVisit(db, input)
    await recordRecentVisit(db, { ...input, entity_identifier: 21 })
    assert.equal(raw.prepare('select count(*) as n from user_recent_visits').get()?.n, 20)
    assert.equal(raw.prepare('select count(*) as n from user_recent_visits where entity_identifier = 1').get()?.n, 1)
    assert.equal(raw.prepare('select count(*) as n from user_recent_visits where entity_identifier = 2').get()?.n, 0)
    raw.exec(`insert into user_recent_visits(entity_name, entity_identifier, project_id, workspace_id, user_id, visited_at)
      values ('issue', 1, 1, 1, 1, 1)`)
    await recordRecentVisit(db, input)
    assert.equal(raw.prepare('select count(*) as n from user_recent_visits').get()?.n, 20)
    await recordRecentVisit(db, { ...input, entity_name: 'view', project_id: null })
    assert.equal(raw.prepare("select count(*) as n from user_recent_visits where entity_name = 'view' and project_id is null").get()?.n, 1)
  } finally { raw.close() }
})


test('favorites batch mixed kinds and preserve order and hidden values', async () => {
  const { raw, db, count } = openDb()
  try {
    raw.exec(`insert into cycles(id, name, owned_by_id, project_id, workspace_id) values (1, 'Cycle', 1, 1, 1);
      insert into modules(id, name, project_id, workspace_id) values (1, 'Module', 1, 1);
      insert into issue_views(id, name, query, project_id, workspace_id, owned_by_id) values
        (1, 'Project view', '{}', 1, 1, 1), (2, 'Workspace view', '{}', null, 1, 1);
      insert into user_favorites(entity_type, entity_identifier, project_id, user_id, workspace_id, sequence) values
        ('cycle', 1, 1, 1, 1, 1), ('module', 1, 1, 1, 1, 2), ('view', 1, 1, 1, 1, 3),
        ('view', 2, null, 1, 1, 4), ('page', 1, 1, 1, 1, 5), ('project', 1, 1, 1, 1, 6);`)
    const before = count()
    const favorites = await listWorkspaceFavorites(db, { userId: 1 }, 'ws')
    assert.equal(count() - before, 3)
    assert.deepEqual(favorites.map(item => item.entityData?.name),
      ['Cycle', 'Module', 'Project view', 'Workspace view', 'Private', 'Project'])
    raw.exec('update project_members set is_active = 0 where member_id = 1 and project_id = 1')
    const ref = { entityType: 'page', entityIdentifier: 1, projectId: 1, workspaceId: 1 }
    assert.equal((await getFavoriteEntitiesBatch(db, 1, [ref]))[0], null)
  } finally { raw.close() }
})
