import { sql } from 'drizzle-orm'
import { z } from 'zod'
import { htmlToText } from '@/lib/text/html'
import { listIssueComments } from '@/server/issue/comment'
import { retrieveIssueDetail } from '@/server/issue/list'
import { clip, defineFunction, field, projectOf } from './types'

export const getWorkItemFunction = defineFunction({
  name: 'get_work_item',
  kind: 'read',
  description: 'Read one work item: its fields, description and comments.',
  inputSchema: z.object({
    issueId: z.number().int().positive(),
    projectId: z.number().int().positive().optional().describe('Defaults to the chat project')
  }),
  execute: async (context, { issueId, projectId }) => {
    const project = projectOf(context, projectId)
    const { db, actor, workspaceSlug } = context
    const [detail, comments] = await Promise.all([
      retrieveIssueDetail(db, actor, workspaceSlug, project, sql`issues.id = ${issueId}`),
      listIssueComments(db, actor, workspaceSlug, project, issueId)
    ])
    const html = String(field(detail, 'description_html', 'descriptionHtml') ?? '')
    return {
      id: field(detail, 'id'),
      projectId: project,
      sequenceId: field(detail, 'sequence_id', 'sequenceId'),
      name: field(detail, 'name'),
      priority: field(detail, 'priority'),
      stateId: field(detail, 'state_id', 'stateId'),
      assigneeIds: field(detail, 'assignee_ids', 'assigneeIds'),
      labelIds: field(detail, 'label_ids', 'labelIds'),
      startDate: field(detail, 'start_date', 'startDate'),
      targetDate: field(detail, 'target_date', 'targetDate'),
      description: clip(htmlToText(html)),
      comments: (comments as unknown as Record<string, unknown>[]).slice(-50).map(comment => {
        const author = (field(comment, 'actorDetail', 'actor_detail') ?? {}) as Record<string, unknown>
        return {
          author: field(author, 'display_name', 'displayName', 'name'),
          createdAt: field(comment, 'createdAt', 'created_at'),
          text: clip(htmlToText(String(field(comment, 'commentHtml', 'comment_html') ?? '')), 2000)
        }
      })
    }
  }
})
