import assert from 'node:assert/strict'
import { test } from 'vitest'
import { sql } from 'drizzle-orm'
import { getDb } from '../src/db/client'
import { createLocalD1 } from '../scripts/maintenance/d1-shim'
import { openTargetDatabase } from './helpers/target-schema'
import { listProjectOptions } from '../src/server/project/options'
import { listStates } from '../src/server/issue/state'
import { listLabels } from '../src/server/issue/label'
import { listProjectMembers } from '../src/server/project/member'
import { createIssueReadContext } from '../src/server/issue/read-context'
import { listIssueComments } from '../src/server/issue/comment'
import { listIssueAttachments } from '../src/server/issue/attachment'
import { listIssueReactions } from '../src/server/issue/reaction'
import { retrieveIssueDetail, issueListContext, paginateIssues, listProjectLayoutIssues } from '../src/server/issue/list'

function fixture() {
  const raw = openTargetDatabase('drizzle')
  raw.exec(`INSERT INTO user(id,name,email,created_at,updated_at) VALUES(1,'Owner','owner@example.com',1,1),(2,'Guest','guest@example.com',1,1);
    INSERT INTO workspaces(id,name,slug,owner_id) VALUES(1,'Workspace','ws',1);
    INSERT INTO workspace_members(workspace_id,member_id,role) VALUES(1,1,20),(1,2,5);
    INSERT INTO projects(id,name,identifier,workspace_id,guest_view_all_features) VALUES(1,'Project','PRJ',1,0);
    INSERT INTO project_members(project_id,workspace_id,member_id,role) VALUES(1,1,1,20),(1,1,2,5);
    INSERT INTO states(id,name,color,slug,project_id,workspace_id,"group") VALUES(1,'Todo','#000','todo',1,1,'unstarted');
    INSERT INTO issues(id,name,sequence_id,state_id,project_id,workspace_id,created_by_id) VALUES(1,'Owner issue',1,1,1,1,1),(2,'Guest issue',2,1,1,1,2);`)
  return { raw, db: getDb(createLocalD1(raw)) }
}

test('batched project options match standalone readers including guest email privacy', async () => {
  const { raw, db } = fixture()
  for (const actor of [{ userId: 1 }, { userId: 2 }]) {
    const options = await listProjectOptions(db, actor, 'ws', 1)
    assert.deepEqual(options.states, await listStates(db, actor, 'ws', 1))
    assert.deepEqual(options.labels, await listLabels(db, actor, 'ws', 1))
    assert.deepEqual(options.members, await listProjectMembers(db, actor, 'ws', 1))
  }
  assert.equal((await listProjectOptions(db, { userId: 2 }, 'ws', 1)).members.find(m => m.memberId === 1)?.email, null)
  raw.close()
})

test('detail read scope preserves guest restrictions, archive behavior, and validates scope', async () => {
  const { raw, db } = fixture()
  const guest = { userId: 2 }
  const scope = createIssueReadContext(db, guest, 'ws', 1, 2)
  assert.equal((await retrieveIssueDetail(db, guest, 'ws', 1, sql`issues.id = ${2}`, scope)).id, 2)
  assert.deepEqual(await listIssueComments(db, guest, 'ws', 1, 2, scope), [])
  assert.deepEqual(await listIssueReactions(db, guest, 'ws', 1, 2, scope), [])
  await assert.rejects(listIssueComments(db, guest, 'ws', 1, 1, scope), /scope mismatch/)
  await assert.rejects(listIssueComments(db, guest, 'ws', 1, 1), (error: { status: number }) => error.status === 403)
  const hidden = createIssueReadContext(db, guest, 'ws', 1, 1)
  await assert.rejects(
    listIssueComments(db, guest, 'ws', 1, 1, hidden),
    (error: { status: number }) => error.status === 403
  )
  await assert.rejects(
    listIssueAttachments(db, guest, 'ws', 1, 1, hidden),
    (error: { status: number }) => error.status === 404
  )
  raw.exec('UPDATE issues SET archived_at=100 WHERE id=2')
  const fresh = createIssueReadContext(db, guest, 'ws', 1, 2)
  assert.deepEqual(await listIssueComments(db, guest, 'ws', 1, 2, fresh), [])
  raw.exec('UPDATE project_members SET is_active=0 WHERE member_id=2')
  await assert.rejects(listIssueComments(db, guest, 'ws', 1, 2), (error: { status: number }) => error.status === 404)
  raw.close()
})

test('group pagination uses an extra row per group and retains empty offsets', async () => {
  const { raw, db } = fixture()
  const ctx = await issueListContext(db, { userId: 1 }, 'ws', 1)
  const first = await paginateIssues(db, ctx, { group_by: 'state_id', per_page: '1' })
  assert.equal(first.next_page_results, true)
  assert.equal(first.count, 1)
  const last = await paginateIssues(db, ctx, { group_by: 'state_id', per_page: '1', cursor: '1:1:0' })
  assert.equal(last.next_page_results, false)
  assert.equal(last.count, 1)
  const empty = await paginateIssues(db, ctx, { group_by: 'state_id', per_page: '1', cursor: '1:2:0' })
  assert.equal(empty.count, 0)
  assert.equal(empty.total_count, 2)
  raw.close()
})

test('comment reactions remain associated with more than 100 comments', async () => {
  const { raw, db } = fixture()
  raw.exec(`WITH RECURSIVE nums(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM nums WHERE n<110)
    INSERT INTO issue_comments(id,issue_id,project_id,workspace_id,actor_id) SELECT n,1,1,1,1 FROM nums;
    INSERT INTO comment_reactions(comment_id,project_id,workspace_id,actor_id,reaction) VALUES(1,1,1,1,'heart'),(110,1,1,2,'thumb');`)
  const comments = await listIssueComments(db, { userId: 1 }, 'ws', 1, 1)
  assert.equal(comments.length, 110)
  assert.equal(comments.find(c => c.id === 1)?.commentReactions[0]?.reaction, 'heart')
  assert.equal(comments.find(c => c.id === 110)?.commentReactions[0]?.reaction, 'thumb')
  assert.equal(comments.find(c => c.id === 50)?.commentReactions.length, 0)
  raw.close()
})


test('scoped planning layouts match filtering the full layout, including archived modules', async () => {
  const { raw, db } = fixture()
  raw.exec(`INSERT INTO cycles(id,name,owned_by_id,project_id,workspace_id) VALUES(1,'Cycle',1,1,1),(2,'Other',1,1,1);
    INSERT INTO modules(id,name,project_id,workspace_id,archived_at) VALUES(1,'Module',1,1,NULL),(2,'Archived',1,1,1);
    INSERT INTO cycle_issues(issue_id,cycle_id,project_id,workspace_id) VALUES(1,1,1,1),(2,2,1,1);
    INSERT INTO module_issues(issue_id,module_id,project_id,workspace_id) VALUES(1,1,1,1),(2,2,1,1);`)
  const actor = { userId: 1 }
  const all = await listProjectLayoutIssues(db, actor, 'ws', 1)
  const ids = (rows: Record<string, unknown>[]) => rows.map(row => row.id)
  assert.deepEqual(ids(await listProjectLayoutIssues(db, actor, 'ws', 1, { cycleId: 1 })), ids(all.filter(row => row.cycleId === 1)))
  assert.deepEqual(ids(await listProjectLayoutIssues(db, actor, 'ws', 1, { moduleId: 1 })), ids(all.filter(row => (row.moduleIds as number[]).includes(1))))
  assert.deepEqual(ids(await listProjectLayoutIssues(db, actor, 'ws', 1, { moduleId: 2 })), ids(all.filter(row => (row.moduleIds as number[]).includes(2))))
  raw.close()
})
