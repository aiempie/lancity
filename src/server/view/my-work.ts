import { sql } from 'drizzle-orm'
import {
  addWorkDays,
  completedPerDay,
  completedRangeDays,
  dayIn,
  workDaysBetween,
  workWeekEnd
} from '@/lib/issue/my-work'
import { projectDayStart } from '@/server/common/timezone-converter'
import { queryWorkspaceViewIssues } from '@/server/view/queries'
import type { LancityDb } from '@/types/database/schema'
import type {
  DayKey,
  MyWorkCompletionFilter,
  MyWorkCounts,
  MyWorkListTab,
  MyWorkOverview
} from '@/types/workspace/schema'

export function myWorkIssueFilters(userId: number): Record<MyWorkListTab, Record<string, string>> {
  return {
    assigned: { assignees: String(userId) },
    created: { created_by: String(userId) },
    subscribed: { subscriber: String(userId) }
  }
}

function myWorkConditions(workspaceId: number, userId: number) {
  const filters = myWorkIssueFilters(userId)
  const where = (tab: MyWorkListTab) => queryWorkspaceViewIssues(workspaceId, userId, new URLSearchParams(filters[tab]))
  return { assigned: where('assigned'), created: where('created'), subscribed: where('subscribed') }
}

export async function getMyWorkCounts(db: LancityDb, workspaceId: number, userId: number): Promise<MyWorkCounts> {
  const { assigned, created, subscribed } = myWorkConditions(workspaceId, userId)
  const [counts] = await db.all<MyWorkCounts>(sql`select
    (select count(*) from issues where ${assigned}) as assigned,
    (select count(*) from issues where ${created}) as created,
    (select count(*) from issues where ${subscribed}) as subscribed`)
  return { ...counts }
}

export async function getMyWorkOverview(
  db: LancityDb,
  workspaceId: number,
  userId: number,
  today: DayKey,
  timeZone: string,
  filter: MyWorkCompletionFilter
): Promise<MyWorkOverview> {
  const { assigned, created } = myWorkConditions(workspaceId, userId)
  const open = sql`coalesce(s."group", '') not in ('completed', 'cancelled')`
  const due = sql`substr(issues.target_date, 1, 10)`
  const anyAssignee = sql`select 1 from issue_assignees a where a.issue_id = issues.id
    and a.workspace_id = issues.workspace_id and a.project_id = issues.project_id and a.deleted_at is null`
  const mine = sql`exists (${anyAssignee} and a.assignee_id = ${userId})`
  const { from, to } = filter.range === 'custom' ? filter : completedRangeDays(filter.range, today)
  const [assignedRows, createdRows, completedRows] = await Promise.all([
    db.all<MyWorkOverview['assigned']>(sql`select
      count(*) as open,
      count(*) filter (where ${due} < ${today}) as overdue,
      cast(coalesce(julianday(${today}) - julianday(min(${due}) filter (where ${due} < ${today})), 0) as integer) as maxDaysLate,
      count(*) filter (where ${due} between ${today} and ${workWeekEnd(today)}) as dueThisWeek,
      count(*) filter (where issues.priority in ('urgent', 'high')) as urgentHigh
      from issues left join states s on s.id = issues.state_id where ${assigned} and ${open}`),
    db.all<Omit<MyWorkOverview['created'], 'oldestUnassignedDays'> & { oldest: number | null }>(sql`
      with scoped as (
        select issues.created_at, exists (${anyAssignee}) as has_assignee, ${mine} as assigned_to_you
        from issues left join states s on s.id = issues.state_id where ${created} and ${open}
      ) select
        count(*) filter (where assigned_to_you) as assignedToYou,
        count(*) filter (where has_assignee and not assigned_to_you) as assignedToOthers,
        count(*) filter (where not has_assignee) as unassigned,
        min(created_at) filter (where not has_assignee) as oldest
      from scoped`),
    db.all<{ completedAt: number }>(sql`select issues.completed_at as completedAt from issues
      where ${assigned} and issues.completed_at >= ${projectDayStart(from, timeZone).getTime()}
      and issues.completed_at < ${projectDayStart(addWorkDays(to, 1), timeZone).getTime()}`)
  ])
  const { oldest, ...createdCounts } = createdRows[0]
  return {
    assigned: { ...assignedRows[0] },
    created: {
      ...createdCounts,
      oldestUnassignedDays: oldest === null ? null : workDaysBetween(dayIn(new Date(oldest), timeZone), today)
    },
    completion: {
      filter,
      from,
      to,
      points: completedPerDay(
        completedRows.map(row => ({ completedAt: new Date(row.completedAt).toISOString() })),
        from,
        to,
        timeZone
      )
    }
  }
}
