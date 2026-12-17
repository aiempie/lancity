import type { WorkspaceIssueRow } from '@/types/issue/view-schema'
import type { CompletedRange, DayKey } from '@/types/workspace/schema'

// Numbers of upstream's "Your work" summary, from the work items the page already loaded. Days are `YYYY-MM-DD` in the
// user's time zone, so "today", "this week" and "overdue" match the dates the user sees.

const DAY = 86_400_000

/** Days since 1970-01-01 of a `YYYY-MM-DD` day, for differences between days. */
const dayNumber = (day: DayKey) => Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) / DAY
const fromDayNumber = (value: number): DayKey => new Date(value * DAY).toISOString().slice(0, 10)
export const addWorkDays = (day: DayKey, days: number) => fromDayNumber(dayNumber(day) + days)
export const workDaysBetween = (from: DayKey, to: DayKey) => dayNumber(to) - dayNumber(from)
/** The day of a timestamp in a time zone; an unknown zone falls back to UTC. */
export function dayIn(at: string | Date, timeZone: string): DayKey {
  const date = typeof at === 'string' ? new Date(at) : at
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
      date
    )
  } catch {
    return date.toISOString().slice(0, 10)
  }
}

/** Monday of the week of a day, as upstream's weeks start on Monday. */
const weekStart = (day: DayKey) => {
  const weekday = (new Date(dayNumber(day) * DAY).getUTCDay() + 6) % 7
  return addWorkDays(day, -weekday)
}
export const workWeekEnd = (day: DayKey) => addWorkDays(weekStart(day), 6)
const monthStart = (day: DayKey, monthsBack = 0) => {
  const date = new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1 - monthsBack, 1))
  return date.toISOString().slice(0, 10)
}

const isOpen = (issue: WorkspaceIssueRow) => issue.stateGroup !== 'completed' && issue.stateGroup !== 'cancelled'
const dayOf = (value: string | null) => (value ? value.slice(0, 10) : null)

/** "Assigned to you": open items, overdue ones (and the most days late), due this week, urgent and high. */
export function summarizeAssigned(issues: WorkspaceIssueRow[], today: DayKey) {
  const open = issues.filter(isOpen)
  const weekEnd = workWeekEnd(today)
  let overdue = 0
  let maxDaysLate = 0
  let dueThisWeek = 0
  for (const issue of open) {
    const due = dayOf(issue.targetDate)
    if (!due) continue
    if (due < today) {
      overdue += 1
      maxDaysLate = Math.max(maxDaysLate, dayNumber(today) - dayNumber(due))
    } else if (due <= weekEnd) dueThisWeek += 1
  }
  return {
    open: open.length,
    overdue,
    maxDaysLate,
    dueThisWeek,
    urgentHigh: open.filter(issue => issue.priority === 'urgent' || issue.priority === 'high').length
  }
}

/** "Created by you": open items assigned to the user, only to others, or to nobody (and the oldest one's age). */
export function summarizeCreated(issues: WorkspaceIssueRow[], userId: number, today: DayKey, timeZone: string) {
  const open = issues.filter(isOpen)
  const unassigned = open.filter(issue => issue.assigneeIds.length === 0)
  const oldest = unassigned.reduce<DayKey | null>((min, issue) => {
    const day = dayIn(issue.createdAt, timeZone)
    return min === null || day < min ? day : min
  }, null)
  return {
    assignedToYou: open.filter(issue => issue.assigneeIds.includes(userId)).length,
    assignedToOthers: open.filter(issue => issue.assigneeIds.length > 0 && !issue.assigneeIds.includes(userId)).length,
    unassigned: unassigned.length,
    oldestUnassignedDays: oldest === null ? null : dayNumber(today) - dayNumber(oldest)
  }
}

/** First and last day (both included) of a period of the "Completed" chart. */
export function completedRangeDays(range: Exclude<CompletedRange, 'custom'>, today: DayKey) {
  switch (range) {
    case 'thisWeek':
      return { from: weekStart(today), to: today }
    case 'lastWeek': {
      const from = addWorkDays(weekStart(today), -7)
      return { from, to: addWorkDays(from, 6) }
    }
    case 'thisMonth':
      return { from: monthStart(today), to: today }
    case 'lastMonth':
      return { from: monthStart(today, 1), to: addWorkDays(monthStart(today), -1) }
    case 'last3Months':
      return { from: addWorkDays(today, -90), to: today }
    case 'last6Months':
      return { from: addWorkDays(today, -182), to: today }
    case 'thisYear':
      return { from: `${today.slice(0, 4)}-01-01`, to: today }
  }
}

/** Work items completed on each day from `from` to `to`, both included, for the chart. */
export function completedPerDay(
  issues: Pick<WorkspaceIssueRow, 'completedAt'>[],
  from: DayKey,
  to: DayKey,
  timeZone: string
) {
  const counts = new Map<DayKey, number>()
  for (const issue of issues) {
    if (!issue.completedAt) continue
    const day = dayIn(issue.completedAt, timeZone)
    if (day >= from && day <= to) counts.set(day, (counts.get(day) ?? 0) + 1)
  }
  const points: { day: DayKey; count: number }[] = []
  for (let value = dayNumber(from); value <= dayNumber(to); value++) {
    const day = fromDayNumber(value)
    points.push({ day, count: counts.get(day) ?? 0 })
  }
  return points
}
