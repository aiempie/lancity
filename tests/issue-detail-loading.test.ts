import assert from 'node:assert/strict'
import { test } from 'vitest'
import { getDb } from '../src/db/client'
import { createLocalD1 } from '../scripts/maintenance/d1-shim'
import { openTargetDatabase } from './helpers/target-schema'
import { listIssueComments, listIssueCommentsPage } from '../src/server/issue/comment'
import { searchDetailIssues } from '../src/server/issue/detail-search'

test('detail comments are bounded, stable across ties and preserve legacy ordering and permissions', async () => {
  const raw = openTargetDatabase('drizzle')
  raw.exec(`INSERT INTO user(id,name,email,created_at,updated_at) VALUES(1,'Owner','owner@example.com',1,1),(2,'Guest','guest@example.com',1,1);
    INSERT INTO workspaces(id,name,slug,owner_id) VALUES(1,'Workspace','ws',1);
    INSERT INTO workspace_members(workspace_id,member_id,role) VALUES(1,1,20),(1,2,5);
    INSERT INTO projects(id,name,identifier,workspace_id,guest_view_all_features) VALUES(1,'Project','PRJ',1,0);
    INSERT INTO project_members(project_id,workspace_id,member_id,role) VALUES(1,1,1,20),(1,1,2,5);
    INSERT INTO issues(id,name,sequence_id,project_id,workspace_id,created_by_id) VALUES(1,'One',1,1,1,1);
    WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<61)
      INSERT INTO issue_comments(id,issue_id,project_id,workspace_id,actor_id,created_at) SELECT x,1,1,1,1,100 FROM n;
    INSERT INTO comment_reactions(comment_id,project_id,workspace_id,actor_id,reaction) VALUES(1,1,1,1,'heart'),(61,1,1,1,'thumb');`)
  const db = getDb(createLocalD1(raw)), actor = { userId: 1 }
  try {
    const seen: number[] = []
    let cursor: { id: number; createdAt: Date } | undefined
    for (;;) {
      const page = await listIssueCommentsPage(db, actor, 'ws', 1, 1, cursor)
      assert.ok(page.comments.length <= 20)
      seen.push(...page.comments.map(row => row.id))
      for (const row of page.comments) {
        if (row.id === 1) assert.equal(row.commentReactions[0]?.reaction, 'heart')
        if (row.id === 61) assert.equal(row.commentReactions[0]?.reaction, 'thumb')
      }
      if (!page.hasMore) break
      const last = page.comments.at(-1)!
      cursor = { id: last.id, createdAt: last.createdAt }
    }
    assert.deepEqual(seen, Array.from({ length: 61 }, (_, i) => 61 - i))
    assert.deepEqual((await listIssueComments(db, actor, 'ws', 1, 1)).map(row => row.id), [...seen].reverse())
    await assert.rejects(listIssueCommentsPage(db, { userId: 2 }, 'ws', 1, 1))
  } finally { raw.close() }
})

test('detail pickers enforce hierarchy, workspace and guest visibility before limiting', async () => {
  const raw = openTargetDatabase('drizzle')
  raw.exec(`INSERT INTO user(id,name,email,created_at,updated_at) VALUES(1,'Owner','owner@example.com',1,1),(2,'Guest','guest@example.com',1,1);
    INSERT INTO workspaces(id,name,slug,owner_id) VALUES(1,'Workspace','ws',1);
    INSERT INTO workspace_members(workspace_id,member_id,role) VALUES(1,1,20),(1,2,5);
    INSERT INTO projects(id,name,identifier,workspace_id,guest_view_all_features) VALUES(1,'One','ONE',1,0),(2,'Two','TWO',1,0),(3,'Gone','GONE',1,0);
    UPDATE projects SET deleted_at=1 WHERE id=3;
    INSERT INTO project_members(project_id,workspace_id,member_id,role) VALUES(1,1,1,20),(1,1,2,5),(2,1,1,20),(3,1,1,20);
    INSERT INTO issues(id,name,sequence_id,project_id,workspace_id,created_by_id,parent_id) VALUES
      (1,'Root',1,1,1,1,NULL),(2,'Current',2,1,1,2,1),(3,'Child',3,1,1,2,2),(4,'Grandchild',4,1,1,2,3),
      (5,'Sibling',5,1,1,2,1),(6,'Other project',1,2,1,1,NULL),(7,'Deleted project',1,3,1,1,NULL);`)
  const db = getDb(createLocalD1(raw)), actor = { userId: 1 }
  try {
    const ids = async (kind: 'parent' | 'child' | 'relation') => (await searchDetailIssues(db, actor, 'ws', 1, 2, { kind, search: '' })).map(row => row.id)
    assert.deepEqual(new Set(await ids('parent')), new Set([1, 5]))
    assert.deepEqual(new Set(await ids('child')), new Set([4, 5]))
    assert.deepEqual(new Set(await ids('relation')), new Set([1, 3, 4, 5, 6]))
    assert.deepEqual(new Set((await searchDetailIssues(db, { userId: 2 }, 'ws', 1, 2, { kind: 'relation', search: '' })).map(row => row.id)), new Set([3, 4, 5]))
    await assert.rejects(searchDetailIssues(db, { userId: 2 }, 'ws', 1, 1, { kind: 'parent', search: '' }))
  } finally { raw.close() }
})

test('history snapshots use one bounded projection after authorization', async () => {
  const { listIssueSnapshots, getIssueVersion, listIssueVersionsPage } = await import('../src/server/issue/version')
  const raw = openTargetDatabase('drizzle')
  raw.exec(`INSERT INTO user(id,name,email,created_at,updated_at) VALUES(1,'Owner','owner@example.com',1,1);
    INSERT INTO workspaces(id,name,slug,owner_id) VALUES(1,'Workspace','ws',1);
    INSERT INTO workspace_members(workspace_id,member_id,role) VALUES(1,1,20);
    INSERT INTO projects(id,name,identifier,workspace_id) VALUES(1,'Project','PRJ',1);
    INSERT INTO project_members(project_id,workspace_id,member_id,role) VALUES(1,1,1,20);
    INSERT INTO issues(id,name,sequence_id,project_id,workspace_id,created_by_id) VALUES(1,'One',1,1,1,1);
    WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<35)
      INSERT INTO issue_versions(id,name,issue_id,project_id,workspace_id,owned_by_id) SELECT x,'Version ' || x,1,1,1,1 FROM n;
    UPDATE issue_versions SET deleted_at=1 WHERE id=35;`)
  const binding = createLocalD1(raw), prepare = binding.prepare.bind(binding)
  const statements: string[] = []
  binding.prepare = (query: string) => { statements.push(query); return prepare(query) }
  const db = getDb(binding), actor = { userId: 1 }
  try {
    const rows = await listIssueSnapshots(db, actor, 'ws', 1, 1)
    assert.equal(rows.length, 30)
    assert.equal(rows[0].id, 34)
    assert.ok(statements.length <= 5, `unexpected query count: ${statements.length}`)
    assert.equal(statements.filter(query => query.includes('from "issue_versions"')).length, 1)
    const legacy = await listIssueVersionsPage(db, actor, 'ws', 1, 1, { per_page: '30' })
    assert.deepEqual(rows.map(row => row.id), legacy.results.map(row => row.id))
    assert.equal(rows[0].name, (await getIssueVersion(db, actor, 'ws', 1, 1, rows[0].id)).name)
    await assert.rejects(listIssueSnapshots(db, { userId: 2 }, 'ws', 1, 1))
  } finally { raw.close() }
})
