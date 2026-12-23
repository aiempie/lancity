import { sql } from 'drizzle-orm'
import { user } from '@/db/schema/auth'
import { profiles } from '@/db/schema/identity'
import { sqlRole } from '@/server/common/permissions'
import type { LancityDb } from '@/types/database/schema'
import { EUserRole } from '@/types/permission/schema'

// Select fragment for the UserLiteSerializer fields of a member (id, names, avatar, display name, bot flag).
export const memberUserFields = {
  userId: user.id,
  email: user.email,
  username: user.username,
  name: user.name,
  image: user.image,
  firstName: profiles.firstName,
  lastName: profiles.lastName
}
export type MemberUserRow = {
  userId: number
  email: string
  username: string | null
  name: string
  image: string | null
  firstName: string | null
  lastName: string | null
}

/** UserLiteSerializer. Pass `withEmail` for UserAdminLiteSerializer (admins and members only). */
export function toUserLite(row: MemberUserRow, withEmail = false) {
  return {
    id: row.userId,
    first_name: row.firstName ?? row.name.split(' ')[0] ?? '',
    last_name: row.lastName ?? '',
    avatar_url: row.image,
    is_bot: false,
    display_name: row.username ?? row.name,
    ...(withEmail ? { email: row.email } : {})
  }
}

/** Link to the invitation page. The token is only put in e-mail (WorkSpaceMemberInviteSerializer.get_invite_link). */
export function getInviteLinkWorkspaceMemberInvite(invite: { id: number; token: string }, slug: string, baseUrl = '') {
  const query = new URLSearchParams({ invitation_id: String(invite.id), slug, token: invite.token })
  return `${baseUrl.replace(/\/$/, '')}/workspace-invitations/?${query}`
}

const parseJson = (value: unknown) => {
  if (typeof value !== 'string') return value ?? {}
  try {
    return JSON.parse(value)
  } catch {
    return {}
  }
}

export type FavoriteEntityType = 'cycle' | 'issue' | 'module' | 'view' | 'page' | 'project' | 'folder'
/** get_entity_model_and_serializer: entity types that carry resolvable data. */
export function getEntityModelAndSerializer(entityType: string): { table: string | null; lite: boolean } {
  const table = {
    cycle: 'cycles',
    issue: 'issues',
    module: 'modules',
    view: 'issue_views',
    page: 'pages',
    project: 'projects'
  }[entityType]
  return { table: table ?? null, lite: ['cycle', 'module', 'view', 'page', 'project'].includes(entityType) }
}

type EntityRef = { entityType: string; entityIdentifier: number | null; projectId: number | null; workspaceId: number }

/**
 * get_favorite_entities + the lite serializers: the entity of a favorite or recent visit when the user can still
 * see it. Pages and views are owner-only unless public; guests without guest_view_all_features only see their own.
 * Returns null when the entity is gone or hidden.
 */
export async function getFavoriteEntitiesBatch(
  db: LancityDb,
  userId: number,
  refs: EntityRef[],
  shape: 'favorite' | 'recent' = 'favorite',
  lean = false
): Promise<(Record<string, unknown> | null)[]> {
  if (!refs.length) return []
  // Each reference keeps its own project and workspace binding, including duplicate entity IDs.
  const rows = await db.all<{
    idx: number
    kind: string
    id: number
    name: string
    logo: string | null
    project_id: number | null
    identifier: string | null
    owned_by: number | null
    state: number | null
    priority: string | null
    issue_type: number | null
    sequence_id: number | null
    related: string | null
  }>(sql`
    with refs as (
      select cast(key as integer) as idx, value ->> 'entityType' as kind,
        value ->> 'entityIdentifier' as id, value ->> 'projectId' as project_id,
        value ->> 'workspaceId' as workspace_id from json_each(${JSON.stringify(refs)})
    ), visible as (
      select r.*, p.guest_view_all_features, p.identifier,
        exists (select 1 from project_members pm where pm.project_id = p.id and pm.member_id = ${userId}
          and pm.is_active = 1 and pm.deleted_at is null and pm.role = ${sqlRole(EUserRole.GUEST)}
          and p.guest_view_all_features = 0) as restricted
      from refs r join projects p on p.id = r.project_id and p.workspace_id = r.workspace_id
      where p.archived_at is null and p.deleted_at is null and exists (
        select 1 from project_members pm where pm.project_id = p.id and pm.member_id = ${userId}
          and pm.is_active = 1 and pm.deleted_at is null
      )
    ), planning as (
      select 'cycle' as kind, id, name, logo_props, project_id, workspace_id, deleted_at from cycles
      union all
      select 'module', id, name, logo_props, project_id, workspace_id, deleted_at from modules
    ), views as (
      select r.idx, r.kind, v.id, v.name, v.logo_props as logo, v.project_id
      from visible r join issue_views v on v.id = r.id and v.project_id = r.project_id and v.workspace_id = r.workspace_id
      where r.kind = 'view' and v.deleted_at is null
        and (v.owned_by_id = ${userId} or (v.access = 1 and not r.restricted))
      union all
      select r.idx, r.kind, v.id, v.name, v.logo_props, null
      from refs r join issue_views v on v.id = r.id and v.workspace_id = r.workspace_id and v.project_id is null
      where r.kind = 'view' and r.project_id is null and v.deleted_at is null
        and exists (select 1 from workspace_members w where w.workspace_id = v.workspace_id and w.member_id = ${userId} and w.is_active = 1 and w.deleted_at is null)
        and (v.owned_by_id = ${userId} or (v.access = 1 and not exists
          (select 1 from workspace_members w where w.workspace_id = v.workspace_id and w.member_id = ${userId} and w.is_active = 1 and w.role = ${sqlRole(EUserRole.GUEST)})))
    )
    select r.idx, r.kind, p.id, p.name, p.logo_props as logo, p.id as project_id, p.identifier,
      null as owned_by, null as state, null as priority, null as issue_type, null as sequence_id,
      ${shape === 'recent' && !lean ? sql`(select json_group_array(member_id) from project_members where project_id = p.id and is_active = 1 and deleted_at is null)` : sql`null`} as related
      from visible r join projects p on p.id = r.id and p.id = r.project_id
      where r.kind = 'project' and p.workspace_id = r.workspace_id and p.deleted_at is null
    union all
    select r.idx, r.kind, i.id, i.name, null, i.project_id, r.identifier, null, i.state_id, i.priority, i.type_id, i.sequence_id,
      ${shape === 'recent' && !lean ? sql`(select json_group_array(assignee_id) from issue_assignees where issue_id = i.id and deleted_at is null)` : sql`null`}
      from visible r join issues i on i.id = r.id and i.project_id = r.project_id and i.workspace_id = r.workspace_id
      where r.kind = 'issue' and ${shape === 'recent' ? 1 : 0} = 1 and i.deleted_at is null
        and (i.created_by_id = ${userId} or not r.restricted)
    union all
    select r.idx, r.kind, g.id, g.name, g.logo_props, r.project_id, r.identifier, g.owned_by_id, null, null, null, null, null
      from visible r join project_pages pp on pp.project_id = r.project_id and pp.deleted_at is null
      join pages g on g.id = pp.page_id and g.id = r.id and g.workspace_id = r.workspace_id
      where r.kind = 'page' and g.deleted_at is null
        and (g.owned_by_id = ${userId} or (g.access = 0 and (not r.restricted)))
    union all
    select r.idx, r.kind, t.id, t.name, t.logo_props, t.project_id, null, null, null, null, null, null, null
      from visible r join planning t on t.kind = r.kind and t.id = r.id and t.project_id = r.project_id and t.workspace_id = r.workspace_id
      where t.deleted_at is null
    union all
    select idx, kind, id, name, logo, project_id, null, null, null, null, null, null, null from views
  `)
  const result: (Record<string, unknown> | null)[] = refs.map(() => null)
  for (const row of rows) {
    const base = { id: row.id, name: row.name }
    const logo = { ...base, logo_props: parseJson(row.logo) }
    if (row.kind === 'project')
      result[row.idx] =
        shape === 'favorite'
          ? logo
          : {
              ...logo,
              ...(!lean && { project_members: parseJson(row.related) }),
              identifier: row.identifier
            }
    else if (row.kind === 'issue')
      result[row.idx] = {
        ...base,
        state: row.state,
        priority: row.priority,
        ...(!lean && { assignees: parseJson(row.related) }),
        type: row.issue_type,
        sequence_id: row.sequence_id,
        project_id: row.project_id,
        project_identifier: row.identifier
      }
    else if (row.kind === 'page')
      result[row.idx] = {
        ...logo,
        project_id: row.project_id,
        ...(shape === 'recent' && { owned_by: row.owned_by, project_identifier: row.identifier })
      }
    else result[row.idx] = { ...logo, project_id: row.project_id }
  }
  return result
}

export async function getFavoriteEntities(
  db: LancityDb,
  userId: number,
  ref: EntityRef,
  shape: 'favorite' | 'recent' = 'favorite'
): Promise<Record<string, unknown> | null> {
  return (await getFavoriteEntitiesBatch(db, userId, [ref], shape))[0]
}

/** UserFavoriteSerializer.get_entity_data. */
export const getEntityDataUserFavorite = (db: LancityDb, userId: number, ref: EntityRef) =>
  getFavoriteEntities(db, userId, ref, 'favorite')
/** WorkspaceRecentVisitSerializer.get_entity_data and the issue/project/page recent serializers. */
export const getEntityDataWorkspaceRecentVisit = (db: LancityDb, userId: number, ref: EntityRef) =>
  getFavoriteEntities(db, userId, ref, 'recent')
export const getProjectIdPageFavoriteLite = (projectId: number | null) => projectId
export const getProjectIdentifierIssueRecentVisit = (identifier: string | null) => identifier ?? null
export const getAssigneesIssueRecentVisit = (rows: { assignee_id: number }[]) => rows.map(row => row.assignee_id)
export const getProjectMembersProjectRecentVisit = (rows: { member_id: number }[]) => rows.map(row => row.member_id)
export const getProjectIdPageRecentVisit = getProjectIdPageFavoriteLite
export const getProjectIdentifierPageRecentVisit = getProjectIdentifierIssueRecentVisit

// Model __str__ labels (reference only: logs and display labels).
export const formatUserFavorite = (email: string, entityType: string) => `${email} <${entityType}>`
export const formatUserRecentVisit = (email: string, entityName: string) => `${entityName} ${email}`
export const formatWorkspace = (workspace: { name: string }) => workspace.name
export const formatWorkspaceMember = (workspaceName: string, email: string) => `${email} <${workspaceName}>`
export const formatWorkspaceMemberInvite = (workspaceName: string, email: string, accepted: boolean) =>
  `${workspaceName} ${email} ${accepted ? 'True' : 'False'}`
export const formatTeam = (team: { name: string }, workspaceName: string) => `${team.name} <${workspaceName}>`
export const formatWorkspaceTheme = (theme: { name: string }, actorEmail: string) => `${theme.name}${actorEmail}`
export const formatWorkspaceUserProperties = (workspaceName: string, email: string) => `${workspaceName} ${email}`
export const formatWorkspaceUserLink = (workspaceId: number, url: string) => `${workspaceId} ${url}`
export const formatWorkspaceHomePreference = (workspaceName: string, email: string, key: string) =>
  `${workspaceName} ${email} ${key}`
