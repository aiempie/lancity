import { z } from 'zod'
import { createComment } from '@/server/issue/service'
import { defineFunction, projectOf } from './types'

export const addCommentFunction = defineFunction({
  name: 'add_comment',
  kind: 'write',
  description: 'Add a comment to a work item. The user approves the call before it runs.',
  inputSchema: z.object({
    issueId: z.number().int().positive(),
    text: z.string().min(1).max(10_000),
    projectId: z.number().int().positive().optional().describe('Defaults to the chat project')
  }),
  execute: async (context, { issueId, text, projectId }) => {
    const comment = await createComment(
      context.db,
      context.actor,
      context.workspaceSlug,
      projectOf(context, projectId),
      issueId,
      { text }
    )
    return { added: true, commentId: (comment as { id?: number }).id }
  }
})
