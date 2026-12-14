import { z } from 'zod'
import { textToHtml } from '@/lib/text/html'
import { createIssue } from '@/server/issue/service'
import { defineFunction, projectOf } from './types'

export const createWorkItemFunction = defineFunction({
  name: 'create_work_item',
  kind: 'write',
  description: 'Create a work item in a project. The user approves the call before it runs.',
  inputSchema: z.object({
    name: z.string().min(1).max(255),
    description: z.string().max(20_000).optional().describe('Plain text; blank lines start new paragraphs'),
    priority: z.enum(['urgent', 'high', 'medium', 'low', 'none']).optional(),
    stateId: z.number().int().positive().optional(),
    assigneeIds: z.array(z.number().int().positive()).max(20).optional(),
    projectId: z.number().int().positive().optional().describe('Defaults to the chat project')
  }),
  execute: async (context, { description, projectId, ...input }) => {
    const issue = await createIssue(context.db, context.actor, context.workspaceSlug, projectOf(context, projectId), {
      ...input,
      ...(description ? { descriptionHtml: textToHtml(description) } : {})
    })
    return { id: issue.id, sequenceId: issue.sequenceId, name: issue.name }
  }
})
