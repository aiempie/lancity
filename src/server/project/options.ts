import { and, eq, isNull, sql } from 'drizzle-orm'
import { labels, states } from '@/db/schema/issue'
import { projectMembers } from '@/db/schema/workspace'
import { withStateOrder } from '@/server/issue/state'
import { requireProjectAccess } from '@/server/project/permissions'
import { queryProjectMember } from '@/server/project/queries'
import type { Actor } from '@/types/auth/schema'
import type { LancityDb } from '@/types/database/schema'
import { EUserRole } from '@/types/permission/schema'

/** One permission check and one D1 batch for the issue picker options. */
export async function listProjectOptions(db: LancityDb, actor: Actor, slug: string, projectId: number) {
  const access = await requireProjectAccess(db, actor, slug, projectId)
  const [stateRows, labelRows, memberRows] = await db.batch([
    db
      .select()
      .from(states)
      .where(and(eq(states.projectId, projectId), eq(states.isTriage, false), isNull(states.deletedAt)))
      .orderBy(states.sequence, states.id),
    db
      .select()
      .from(labels)
      .where(and(eq(labels.projectId, projectId), isNull(labels.deletedAt)))
      .orderBy(labels.sortOrder, labels.id),
    queryProjectMember(
      db,
      access.workspace.id,
      projectId,
      eq(projectMembers.isActive, true),
      sql`exists (select 1 from workspace_members wm where wm.workspace_id = ${projectMembers.workspaceId}
        and wm.member_id = ${projectMembers.memberId} and wm.is_active = 1 and wm.deleted_at is null)`
    )
  ])
  return {
    states: withStateOrder(stateRows),
    labels: labelRows,
    members: memberRows.map(member => ({
      id: member.id,
      memberId: member.memberId,
      role: member.role,
      originalRole: member.role,
      createdAt: member.createdAt,
      name: member.name,
      image: member.image,
      email: access.membership.role === EUserRole.GUEST && member.memberId !== actor.userId ? null : member.email
    }))
  }
}
