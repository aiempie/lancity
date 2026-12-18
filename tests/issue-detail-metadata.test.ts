import assert from 'node:assert/strict'
import { test } from 'vitest'
import { getDb } from '../src/db/client'
import { createLocalD1 } from '../scripts/maintenance/d1-shim'
import { openTargetDatabase } from './helpers/target-schema'
import { listIssueAttachments } from '../src/server/issue/attachment'
import { listIssueReactions } from '../src/server/issue/reaction'
import { getIssueVotes } from '../src/server/issue/vote'
import { listDescriptionVersionsPage } from '../src/server/issue/version'
import { getIssueDetailMetadata } from '../src/server/issue/detail-metadata'
import { createIssueReadContext } from '../src/server/issue/read-context'

test('batched issue metadata matches standalone reads and preserves guest restrictions', async () => {
  const raw = openTargetDatabase('drizzle')
  raw.exec(`INSERT INTO user(id,name,email,created_at,updated_at) VALUES(1,'Owner','owner@example.com',1,1),(2,'Guest','guest@example.com',1,1);
    INSERT INTO workspaces(id,name,slug,owner_id) VALUES(1,'Workspace','ws',1);
    INSERT INTO workspace_members(workspace_id,member_id,role) VALUES(1,1,20),(1,2,5);
    INSERT INTO projects(id,name,identifier,workspace_id,guest_view_all_features) VALUES(1,'Project','PRJ',1,0);
    INSERT INTO project_members(project_id,workspace_id,member_id,role) VALUES(1,1,1,20),(1,1,2,5);
    INSERT INTO states(id,name,color,slug,project_id,workspace_id,"group") VALUES(1,'Todo','#000','todo',1,1,'unstarted');
    INSERT INTO issues(id,name,sequence_id,state_id,project_id,workspace_id,created_by_id) VALUES(1,'Owner issue',1,1,1,1,1),(2,'Guest issue',2,1,1,1,2);
    INSERT INTO file_assets(id,asset,attributes,workspace_id,project_id,issue_id,entity_type,is_uploaded,is_deleted) VALUES
      (1,'one','{"name":"one"}',1,1,2,'ISSUE_ATTACHMENT',1,0),
      (2,'pending','{}',1,1,2,'ISSUE_ATTACHMENT',0,0),
      (3,'deleted','{}',1,1,2,'ISSUE_ATTACHMENT',1,1),
      (4,'other','{}',1,1,1,'ISSUE_ATTACHMENT',1,0);
    INSERT INTO issue_reactions(id,issue_id,project_id,workspace_id,actor_id,reaction,deleted_at) VALUES
      (1,2,1,1,1,'heart',NULL),(2,2,1,1,2,'thumb',1),(3,1,1,1,1,'heart',NULL);
    INSERT INTO issue_votes(issue_id,project_id,workspace_id,actor_id,vote) VALUES (2,1,1,1,1),(2,1,1,2,-1);
    WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<52)
      INSERT INTO issue_description_versions(issue_id,project_id,workspace_id,owned_by_id) SELECT 2,1,1,2 FROM n;`)
  // A legacy orphan must retain the standalone reader's nullable actor detail.
  raw.exec(`PRAGMA foreign_keys=OFF;
    INSERT INTO issue_reactions(id,issue_id,project_id,workspace_id,actor_id,reaction) VALUES(4,2,1,1,999,'orphan');
    PRAGMA foreign_keys=ON;`)
  const db = getDb(createLocalD1(raw))
  try {
    for (const actor of [{ userId: 1 }, { userId: 2 }]) {
      const scope = createIssueReadContext(db, actor, 'ws', 1, 2)
      const metadata = await getIssueDetailMetadata(db, actor, 'ws', 1, 2, scope)
      assert.deepEqual(metadata.attachments, await listIssueAttachments(db, actor, 'ws', 1, 2))
      assert.deepEqual(metadata.reactions, await listIssueReactions(db, actor, 'ws', 1, 2))
      assert.deepEqual(metadata.votes, await getIssueVotes(db, actor, 'ws', 1, 2))
      assert.deepEqual(metadata.versions, await listDescriptionVersionsPage(db, actor, 'ws', 1, 2, { per_page: '50' }))
      assert.equal(metadata.attachments.length, 1)
      assert.equal(metadata.reactions.length, 2)
      assert.equal(metadata.reactions.find(item => item.reaction === 'orphan')?.actorDetail, null)
      assert.deepEqual(metadata.votes, { up: 1, down: 1, vote: actor.userId === 1 ? 1 : -1 })
      assert.equal(metadata.versions.results.length, 50)
      assert.equal(metadata.versions.next_page_results, true)
    }
    const guest = { userId: 2 }
    await assert.rejects(getIssueDetailMetadata(db, guest, 'ws', 1, 1), (error: { status: number }) => error.status === 403)
    await assert.rejects(listIssueAttachments(db, guest, 'ws', 1, 1), (error: { status: number }) => error.status === 404)
    raw.exec('UPDATE issues SET archived_at=1 WHERE id=2')
    assert.equal((await getIssueDetailMetadata(db, guest, 'ws', 1, 2)).attachments.length, 1)
    raw.exec('UPDATE project_members SET is_active=0 WHERE member_id=2')
    await assert.rejects(getIssueDetailMetadata(db, guest, 'ws', 1, 2), (error: { status: number }) => error.status === 404)
  } finally {
    raw.close()
  }
})
