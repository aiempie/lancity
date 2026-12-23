import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { userRecentVisits } from '@/db/schema/notification'
import { ServiceError } from '@/server/common/errors'
import { getFavoriteEntitiesBatch } from '@/server/workspace/presenters'
import { getWorkspace } from '@/server/workspace/service'
import type { Actor } from '@/types/auth/schema'
import type { LancityDb } from '@/types/database/schema'
import type { RecordRecentVisit } from '@/types/workspace/schema'

const MAX_RECENT_VISITS = 20

/** UserRecentVisitViewSet.list: the latest 20 visits of issues, pages and projects, with entity data. */
export async function listUserRecentVisits(
  db: LancityDb,
  actor: Actor,
  slug: string,
  entityName?: 'issue' | 'page' | 'project'
) {
  const { workspace } = await getWorkspace(db, actor, slug)
  return listUserRecentVisitsForMember(db, actor, workspace.id, entityName)
}

/** Caller must have already checked membership of the workspace. */
export async function listUserRecentVisitsForMember(
  db: LancityDb,
  actor: Actor,
  workspaceId: number,
  entityName?: 'issue' | 'page' | 'project',
  lean = false
) {
  const rows = await db
    .select()
    .from(userRecentVisits)
    .where(
      and(
        eq(userRecentVisits.workspaceId, workspaceId),
        eq(userRecentVisits.userId, actor.userId),
        isNull(userRecentVisits.deletedAt),
        entityName ? eq(userRecentVisits.entityName, entityName) : undefined,
        inArray(userRecentVisits.entityName, ['issue', 'page', 'project'])
      )
    )
    .orderBy(desc(userRecentVisits.visitedAt), desc(userRecentVisits.id))
    .limit(MAX_RECENT_VISITS)
  const entities = await getFavoriteEntitiesBatch(
    db,
    actor.userId,
    rows.map(row => ({
      entityType: row.entityName,
      entityIdentifier: row.entityIdentifier,
      projectId: row.projectId,
      workspaceId: row.workspaceId
    })),
    'recent',
    lean
  )
  return rows.map((row, index) => ({
    id: row.id,
    entity_name: row.entityName,
    entity_identifier: row.entityIdentifier,
    entity_data: entities[index],
    visited_at: row.visitedAt
  }))
}

/**
 * bgtasks/recent_visited_task.py: bump the visit time of an existing entry, otherwise insert one and evict the
 * oldest entry once the user holds 20 in the workspace.
 */
export async function recordRecentVisit(
  db: LancityDb,
  input: Omit<RecordRecentVisit, 'entity_name'> & { entity_name: string; userId: number; workspaceId: number }
) {
  const projectId = input.project_id ?? null
  const now = Date.now()
  const match = sql`entity_name = ${input.entity_name} and entity_identifier = ${input.entity_identifier}
    and user_id = ${input.userId} and workspace_id = ${input.workspaceId}
    and project_id is ${projectId} and deleted_at is null`
  // Update one legacy duplicate, insert only when none exists, then trim in the same D1 transaction.
  await db.batch([
    db.run(sql`update user_recent_visits set visited_at = ${now}, updated_at = ${now}
      where id = (select id from user_recent_visits where ${match} order by visited_at desc, id desc limit 1)`),
    db.run(sql`insert into user_recent_visits
      (entity_name, entity_identifier, project_id, user_id, workspace_id, visited_at, created_by_id, updated_by_id)
      select ${input.entity_name}, ${input.entity_identifier}, ${projectId}, ${input.userId}, ${input.workspaceId}, ${now}, ${input.userId}, ${input.userId}
      where not exists (select 1 from user_recent_visits where ${match})`),
    db.run(sql`delete from user_recent_visits where id in (
      select id from user_recent_visits where user_id = ${input.userId} and workspace_id = ${input.workspaceId}
        and deleted_at is null order by visited_at desc, id desc limit -1 offset ${MAX_RECENT_VISITS}
    )`)
  ])
}

/** Request-side entry: check the actor may see the entity, then record the visit synchronously. */
export async function createRecentVisit(db: LancityDb, actor: Actor, slug: string, input: RecordRecentVisit) {
  const { workspace } = await getWorkspace(db, actor, slug)
  const ref = {
    entityType: input.entity_name,
    entityIdentifier: input.entity_identifier,
    projectId: input.project_id ?? (input.entity_name === 'project' ? input.entity_identifier : null),
    workspaceId: workspace.id
  }
  if (!(await getFavoriteEntitiesBatch(db, actor.userId, [ref], 'recent', true))[0])
    throw new ServiceError(404, 'ENTITY_NOT_FOUND', 'Recent visit entity not found')
  await recordRecentVisit(db, {
    ...input,
    project_id: ref.projectId,
    userId: actor.userId,
    workspaceId: workspace.id
  })
  return { message: 'Recorded' }
}
