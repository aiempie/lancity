import { and, eq, isNull, lt, sql } from 'drizzle-orm'
import { z } from 'zod'
import { user } from '@/db/schema/auth'
import { issueAssignees, issues, states } from '@/db/schema/issue'
import { projectIssueScope } from '@/server/search/service'
import { percentDone } from './people'
import { defineFunction, projectOf } from './types'

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const OPEN_GROUPS = ['backlog', 'unstarted', 'started']
const STATE_GROUPS = ['backlog', 'unstarted', 'started', 'completed', 'cancelled'] as const
const PRIORITIES = ['urgent', 'high', 'medium', 'low', 'none'] as const

/** `count(*)` as a number, and the sum of a condition. */
const total = sql<number>`count(*)`
const countIf = (condition: ReturnType<typeof sql>) => sql<number>`sum(case when ${condition} then 1 else 0 end)`
const isOpen = sql`${states.group} in ('backlog', 'unstarted', 'started')`
const isDone = sql`${states.group} = 'completed'`

export const getProjectProgressFunction = defineFunction({
  name: 'get_project_progress',
  kind: 'read',
  description:
    'Progress of a project in one call, for reports and dashboards: work items per state group, per priority and ' +
    'per assignee (open and done), overdue open items, and with `since` the items created and completed from that ' +
    'day. Counts the same items as the work item list (triage, drafts and archived items left out). Prefer it to ' +
    'counting with search_work_items.',
  inputSchema: z.object({
    projectId: z.number().int().positive().optional().describe('Defaults to the chat project'),
    since: date.optional().describe('Also count items created and completed on or after this day, YYYY-MM-DD')
  }),
  execute: async (context, input) => {
    const projectId = projectOf(context, input.projectId)
    const scope = await projectIssueScope(context.db, context.actor, context.workspaceSlug, projectId)
    // The work item list leaves out triage (intake) items.
    const where = and(scope, sql`coalesce(${states.group}, '') <> 'triage'`)
    const today = new Date().toISOString().slice(0, 10)
    const since = input.since ? new Date(`${input.since}T00:00:00Z`) : null
    const [groups, priorities, people, [unassigned], [overdue], [recent]] = await Promise.all([
      context.db
        .select({ group: states.group, count: total })
        .from(issues)
        .leftJoin(states, eq(states.id, issues.stateId))
        .where(where)
        .groupBy(states.group),
      context.db
        .select({ priority: issues.priority, open: countIf(isOpen), count: total })
        .from(issues)
        .leftJoin(states, eq(states.id, issues.stateId))
        .where(where)
        .groupBy(issues.priority),
      context.db
        .select({ id: user.id, name: user.name, open: countIf(isOpen), done: countIf(isDone), count: total })
        .from(issues)
        .leftJoin(states, eq(states.id, issues.stateId))
        .innerJoin(issueAssignees, and(eq(issueAssignees.issueId, issues.id), isNull(issueAssignees.deletedAt)))
        .innerJoin(user, eq(user.id, issueAssignees.assigneeId))
        .where(where)
        .groupBy(user.id, user.name)
        .orderBy(sql`count(*) desc`),
      context.db
        .select({ open: countIf(isOpen), done: countIf(isDone), count: total })
        .from(issues)
        .leftJoin(states, eq(states.id, issues.stateId))
        .where(
          and(
            where,
            sql`not exists (select 1 from issue_assignees ia where ia.issue_id = ${issues.id} and ia.deleted_at is null)`
          )
        ),
      context.db
        .select({ count: total })
        .from(issues)
        .leftJoin(states, eq(states.id, issues.stateId))
        .where(and(where, isOpen, lt(issues.targetDate, today))),
      since
        ? context.db
            .select({
              created: countIf(sql`${issues.createdAt} >= ${since.getTime()}`),
              completed: countIf(sql`${isDone} and ${issues.completedAt} >= ${since.getTime()}`)
            })
            .from(issues)
            .leftJoin(states, eq(states.id, issues.stateId))
            .where(where)
        : [null]
    ])
    const byGroup = Object.fromEntries(STATE_GROUPS.map(group => [group, 0])) as Record<string, number>
    for (const row of groups) if (row.group) byGroup[row.group] = Number(row.count)
    const all = groups.reduce((sum, row) => sum + Number(row.count), 0)
    return {
      today,
      total: all,
      stateGroups: byGroup,
      open: OPEN_GROUPS.reduce((sum, group) => sum + byGroup[group], 0),
      percentDone: percentDone({
        totalIssues: all,
        completedIssues: byGroup.completed,
        cancelledIssues: byGroup.cancelled
      }),
      overdue: Number(overdue?.count ?? 0),
      priorities: PRIORITIES.map(priority => {
        const row = priorities.find(item => item.priority === priority)
        return { priority, open: Number(row?.open ?? 0), total: Number(row?.count ?? 0) }
      }),
      assignees: [
        ...people.map(row => ({
          memberId: row.id,
          name: row.name,
          open: Number(row.open),
          done: Number(row.done),
          total: Number(row.count)
        })),
        ...(Number(unassigned?.count ?? 0)
          ? [
              {
                memberId: null,
                name: 'Unassigned',
                open: Number(unassigned.open),
                done: Number(unassigned.done),
                total: Number(unassigned.count)
              }
            ]
          : [])
      ],
      ...(recent &&
        input.since && {
          since: input.since,
          created: Number(recent.created ?? 0),
          completed: Number(recent.completed ?? 0)
        })
    }
  }
})
