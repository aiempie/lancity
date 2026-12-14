import { and, eq, inArray, isNull } from 'drizzle-orm'
import { z } from 'zod'
import { user } from '@/db/schema/auth'
import { issueAssignees } from '@/db/schema/issue'
import type { FilterParams } from '@/server/issue/filter'
import { findIssues } from '@/server/search/service'
import { prioritySchema, stateGroupSchema } from '@/types/issue/view-schema'
import { defineFunction, type AiFunctionContext } from './types'

const LIMIT = 30

/** A person: "me" (the user), or a member id from list_project_members. */
const person = z.union([z.literal('me'), z.number().int().positive()])
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const dateRange = z
  .object({
    after: date.optional().describe('On or after this day, YYYY-MM-DD'),
    before: date.optional().describe('On or before this day, YYYY-MM-DD')
  })
  .strict()

const inputSchema = z.object({
  query: z.string().trim().max(200).optional().describe('Words the work item name contains'),
  stateGroups: z
    .array(stateGroupSchema)
    .max(5)
    .optional()
    .describe('State groups. Open work (not done yet) is ["backlog","unstarted","started"]'),
  stateIds: z.array(z.number().int().positive()).max(50).optional().describe('States from list_project_states'),
  priorities: z.array(prioritySchema).max(5).optional(),
  assignees: z
    .array(z.union([person, z.literal('none')]))
    .max(20)
    .optional()
    .describe('Assigned to any of these; "none" for unassigned. ["me"] for "my work items"'),
  createdBy: z.array(person).max(20).optional(),
  mentions: z.array(person).max(20).optional().describe('Items whose description mentions any of these people'),
  subscribed: z.boolean().optional().describe('Only items the user subscribes to'),
  labelIds: z
    .array(z.union([z.number().int().positive(), z.literal('none')]))
    .max(50)
    .optional(),
  startDate: dateRange.optional(),
  targetDate: dateRange
    .optional()
    .describe('Due date. Overdue: `before` yesterday (the day before today), with the open state groups'),
  orderBy: z.enum(['newest', 'updated', 'priority', 'target_date']).optional().describe('Default newest'),
  projectId: z.number().int().positive().optional().describe('Defaults to the chat project')
})

const ids = (context: AiFunctionContext, people: (number | 'me' | 'none')[]) =>
  people.map(item => (item === 'me' ? String(context.actor.userId) : item === 'none' ? 'None' : String(item))).join(',')

const dates = (range: z.infer<typeof dateRange>) =>
  [range.after && `${range.after};after`, range.before && `${range.before};before`].filter(Boolean).join(',')

/** The input as the filter parameters of the work item list (`issueFilters`), the same ones its filter menus use. */
function filterParams(context: AiFunctionContext, input: z.infer<typeof inputSchema>): FilterParams {
  const params: FilterParams = {}
  if (input.query) params.name = input.query
  if (input.stateGroups?.length) params.state_group = input.stateGroups.join(',')
  if (input.stateIds?.length) params.state = input.stateIds.join(',')
  if (input.priorities?.length) params.priority = input.priorities.join(',')
  if (input.assignees?.length) params.assignees = ids(context, input.assignees)
  if (input.createdBy?.length) params.created_by = ids(context, input.createdBy)
  if (input.mentions?.length) params.mentions = ids(context, input.mentions)
  if (input.subscribed) params.subscriber = String(context.actor.userId)
  if (input.labelIds?.length) params.labels = ids(context, input.labelIds)
  if (input.startDate && dates(input.startDate)) params.start_date = dates(input.startDate)
  if (input.targetDate && dates(input.targetDate)) params.target_date = dates(input.targetDate)
  return params
}

export const searchWorkItemsFunction = defineFunction({
  name: 'search_work_items',
  kind: 'read',
  description:
    'Find or count work items with the filters of the work item list: name, state, priority, assignee, creator, ' +
    'mentions, labels, start and due dates. Put every condition of the question in the filters (for "my open ' +
    'items": assignees ["me"] and the open state groups) instead of listing everything and filtering yourself. ' +
    'Returns `total` (how many match in all) and up to 30 items. Searches one project, or every project of the user ' +
    'when no project is given or known.',
  inputSchema,
  execute: async (context, input) => {
    const { total, rows } = await findIssues(
      context.db,
      context.actor,
      context.workspaceSlug,
      input.projectId ?? context.projectId,
      { params: filterParams(context, input), orderBy: input.orderBy ?? 'newest', limit: LIMIT }
    )
    const assignees = rows.length
      ? await context.db
          .select({ issueId: issueAssignees.issueId, name: user.name })
          .from(issueAssignees)
          .innerJoin(user, eq(user.id, issueAssignees.assigneeId))
          .where(
            and(
              inArray(
                issueAssignees.issueId,
                rows.map(row => row.id)
              ),
              isNull(issueAssignees.deletedAt)
            )
          )
      : []
    return {
      total,
      shown: rows.length,
      items: rows.map(row => ({
        id: row.id,
        projectId: row.projectId,
        key: `${row.projectIdentifier}-${row.sequenceId}`,
        name: row.name,
        state: row.stateName,
        stateGroup: row.stateGroup,
        priority: row.priority,
        assignees: assignees.filter(item => item.issueId === row.id).map(item => item.name),
        startDate: row.startDate,
        targetDate: row.targetDate
      }))
    }
  }
})
