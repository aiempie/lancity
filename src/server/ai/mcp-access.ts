import type { McpOwnerRef, McpTarget } from '@/server/ai/mcp'
import { getMcpServerRow, rowOwner } from '@/server/ai/mcp'
import { ServiceError } from '@/server/common/errors'
import { loadProjectScope } from '@/server/project/permissions'
import { getWorkspace } from '@/server/workspace/service'
import type { AiMcpOwner, AiMcpScope } from '@/types/ai/schema'
import type { Actor } from '@/types/auth/schema'
import type { LancityDb } from '@/types/database/schema'
import { EUserRole } from '@/types/permission/schema'

/**
 * Who may add MCP servers where: workspace admins for the workspace; project admins (or workspace admins) for a
 * project, which its members can see; every member except guests for themself. Viewing a workspace's servers also
 * needs an admin, since they show the URLs and headers.
 */
export async function resolveMcpOwner(
  db: LancityDb,
  actor: Actor,
  owner: AiMcpOwner,
  mode: 'view' | 'edit'
): Promise<{ ref: McpOwnerRef; canEdit: boolean }> {
  if (owner.scope === 'workspace') {
    const { workspace } = await getWorkspace(db, actor, owner.workspaceSlug, EUserRole.ADMIN)
    return { ref: { scope: 'workspace', workspaceId: workspace.id }, canEdit: true }
  }
  if (owner.scope === 'project') {
    const { workspace, project, access } = await loadProjectScope(db, actor, owner.workspaceSlug, owner.projectId)
    const isWorkspaceAdmin = access.workspaceRole === EUserRole.ADMIN
    const canEdit = access.projectRole === EUserRole.ADMIN || isWorkspaceAdmin
    if (access.projectRole === null && !isWorkspaceAdmin)
      throw new ServiceError(404, 'PROJECT_NOT_FOUND', 'Project not found')
    if (mode === 'edit' && !canEdit) throw new ServiceError(403, 'FORBIDDEN', 'Insufficient project permissions')
    return { ref: { scope: 'project', workspaceId: workspace.id, projectId: project.id }, canEdit }
  }
  await getWorkspace(db, actor, owner.workspaceSlug, EUserRole.MEMBER)
  return { ref: { scope: 'user', userId: actor.userId }, canEdit: true }
}

/**
 * Check who may store values for a server added outside the admin console, and where they go. The owner fills in
 * values at its own level; for a workspace's server, each member may also store their own (user level), for example
 * a personal token.
 */
export async function ownedValuesTarget(
  db: LancityDb,
  actor: Actor,
  serverId: number,
  scope: AiMcpScope,
  input: { workspaceSlug?: string; projectId?: number }
): Promise<McpTarget | null> {
  const owner = rowOwner(await getMcpServerRow(db, serverId))
  if (!owner) return null
  const slug = input.workspaceSlug
  if (!slug) throw new ServiceError(400, 'VALIDATION_ERROR', 'Missing workspace')
  const notFound = new ServiceError(404, 'NOT_FOUND', 'MCP server not found')
  if (owner.scope === 'workspace') {
    if (scope === 'workspace') {
      const { ref } = await resolveMcpOwner(db, actor, { scope: 'workspace', workspaceSlug: slug }, 'edit')
      if (ref.scope !== 'workspace' || ref.workspaceId !== owner.workspaceId) throw notFound
      return { workspaceId: owner.workspaceId }
    }
    if (scope === 'user') {
      const { workspace } = await getWorkspace(db, actor, slug, EUserRole.MEMBER)
      if (workspace.id !== owner.workspaceId) throw notFound
      return { workspaceId: owner.workspaceId, userId: actor.userId }
    }
    throw notFound
  }
  if (owner.scope === 'project') {
    if (scope !== 'project' || input.projectId !== owner.projectId) throw notFound
    const { ref } = await resolveMcpOwner(
      db,
      actor,
      { scope: 'project', workspaceSlug: slug, projectId: owner.projectId },
      'edit'
    )
    if (ref.scope !== 'project' || ref.workspaceId !== owner.workspaceId) throw notFound
    return { workspaceId: owner.workspaceId, projectId: owner.projectId }
  }
  if (scope !== 'user' || owner.userId !== actor.userId) throw notFound
  return { userId: actor.userId }
}
