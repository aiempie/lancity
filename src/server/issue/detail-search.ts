import { sql } from 'drizzle-orm'
import { collabIssue } from '@/server/issue/collab-access'
import { searchIssues } from '@/server/issue/filter'
import { LIVE_ISSUES } from '@/server/issue/list'
import { readableTarget } from '@/server/issue/relation'
import type { Actor } from '@/types/auth/schema'
import type { LancityDb } from '@/types/database/schema'
import type { DetailIssueSearch } from '@/types/issue/schema'

/** Search a bounded projection, applying hierarchy and visibility constraints before the limit. */
export async function searchDetailIssues(
  db: LancityDb,
  actor: Actor,
  slug: string,
  projectId: number,
  issueId: number,
  query: DetailIssueSearch
) {
  const { issue } = await collabIssue(db, actor, slug, projectId, issueId, { includeArchived: true })
  const hierarchy =
    query.kind === 'parent'
      ? sql`issues.id not in (with recursive descendants(id) as (select ${issueId} union select i.id from issues i join descendants d on i.parent_id = d.id where i.project_id = ${projectId}) select id from descendants)`
      : query.kind === 'child'
        ? sql`issues.id not in (with recursive ancestors(id) as (select ${issueId} union select i.parent_id from issues i join ancestors a on i.id = a.id where i.parent_id is not null and i.project_id = ${projectId}) select id from ancestors) and (issues.parent_id is null or issues.parent_id != ${issueId})`
        : sql`issues.id != ${issueId} and issues.id not in (select r.related_issue_id from issue_relations r where r.issue_id = ${issueId} and r.deleted_at is null union select r.issue_id from issue_relations r where r.related_issue_id = ${issueId} and r.deleted_at is null)`
  const search = query.search.trim() ? searchIssues(query.search.trim()) : sql`1 = 1`
  const project = query.kind === 'relation' ? sql`1 = 1` : sql`issues.project_id = ${projectId}`
  const rows = await db.all<{ id: number; sequence_id: number; name: string; identifier: string }>(sql`
    select issues.id, issues.sequence_id, issues.name, p.identifier from issues join projects p on p.id = issues.project_id
    where issues.workspace_id = ${issue.workspaceId} and ${LIVE_ISSUES} and ${readableTarget(actor, slug, issue.workspaceId, sql`issues.id`)}
      and ${project} and ${hierarchy} and ${search}
    order by issues.created_at desc, issues.id desc limit 50`)
  return rows.map(row => ({ id: row.id, label: `${row.identifier}-${row.sequence_id} ${row.name}` }))
}
