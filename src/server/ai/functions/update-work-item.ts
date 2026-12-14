import { z } from 'zod'
import { updateIssue } from '@/server/issue/service'
import { defineFunction, projectOf } from './types'

export const updateWorkItemFunction = defineFunction({
  name: 'update_work_item',
  kind: 'write',
  description: "Change a work item's name, state, priority or assignees. The user approves the call before it runs.",
  inputSchema: z.object({
    issueId: z.number().int().positive(),
    name: z.string().min(1).max(255).optional(),
    priority: z.enum(['urgent', 'high', 'medium', 'low', 'none']).optional(),
    stateId: z.number().int().positive().optional(),
    assigneeIds: z.array(z.number().int().positive()).max(20).optional().describe('Replaces the current assignees'),
    projectId: z.number().int().positive().optional().describe('Defaults to the chat project')
  }),
  execute: async (context, { issueId, projectId, ...changes }) => {
    await updateIssue(context.db, context.actor, context.workspaceSlug, projectOf(context, projectId), issueId, changes)
    return { updated: true, issueId }
  }
})
