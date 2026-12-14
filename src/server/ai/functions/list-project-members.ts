import { z } from 'zod'
import { listProjectMembers } from '@/server/project/member'
import { defineFunction, field, projectOf } from './types'

export const listProjectMembersFunction = defineFunction({
  name: 'list_project_members',
  kind: 'read',
  description: 'List the members of a project with their user id and name, to assign work items.',
  inputSchema: z.object({ projectId: z.number().int().positive().optional().describe('Defaults to the chat project') }),
  execute: async (context, { projectId }) => {
    const members = await listProjectMembers(
      context.db,
      context.actor,
      context.workspaceSlug,
      projectOf(context, projectId)
    )
    return (members as unknown as Record<string, unknown>[]).map(member => {
      const detail = (field(member, 'memberDetail', 'member_detail', 'member') ?? {}) as Record<string, unknown>
      return {
        userId: field(member, 'memberId', 'member_id') ?? field(detail, 'id'),
        name: field(detail, 'display_name', 'displayName', 'name') ?? field(member, 'name', 'displayName'),
        role: field(member, 'role')
      }
    })
  }
})
