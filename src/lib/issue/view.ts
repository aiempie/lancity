import {
  ISSUE_PRIORITIES,
  STATE_GROUPS,
  type IssueFilterKey,
  type IssueGroupBy,
  type IssueOrderBy,
  type IssueRow,
  type LabelOption,
  type MemberOption,
  type EstimateView,
  type StateOption,
  type UpdateIssueInput
} from '@/types/issue/view-schema'

/** Key of the group of issues without a value (no label, no assignee), as upstream names it. */
export const NONE_GROUP = 'None'
/** Key of the only group when the layout is not grouped. */
export const ALL_GROUP = 'All'

export type IssueGroup = { key: string; issues: IssueRow[] }
export type ViewOptions = {
  states: StateOption[]
  labels: LabelOption[]
  members: MemberOption[]
  /** The estimate the project uses; null when estimates are off. */
  estimate?: EstimateView | null
  /** Cycles a work item can join; undefined when the project has cycles off. */
  cycles?: { id: number; name: string; status: string }[]
  /** Modules a work item can join; undefined when the project has modules off. */
  modules?: { id: number; name: string }[]
}

/** Upstream's `filters`: within a key any value matches, across keys all must match. `sub_issue: false` hides children. */
export function filterIssues(
  issues: IssueRow[],
  filters: Partial<Record<IssueFilterKey, string[] | null>>,
  showSubIssues: boolean,
  states: StateOption[]
) {
  const groupOf = new Map(states.map(state => [state.id, state.group]))
  const active = (key: IssueFilterKey) => {
    const values = filters[key]
    return values && values.length ? new Set(values) : null
  }
  const priority = active('priority')
  const state = active('state')
  const stateGroup = active('state_group')
  const assignees = active('assignees')
  const labels = active('labels')
  const createdBy = active('created_by')
  const startDate = filters.start_date?.length ? filters.start_date : null
  const targetDate = filters.target_date?.length ? filters.target_date : null
  const today = todayIso()
  const anyOf = (ids: number[], wanted: Set<string>) =>
    ids.length ? ids.some(id => wanted.has(String(id))) : wanted.has(NONE_GROUP)
  return issues.filter(issue => {
    if (!showSubIssues && issue.parentId) return false
    if (priority && !priority.has(issue.priority)) return false
    if (state && !state.has(String(issue.stateId))) return false
    if (stateGroup && !stateGroup.has(groupOf.get(issue.stateId ?? 0) ?? '')) return false
    if (assignees && !anyOf(issue.assigneeIds, assignees)) return false
    if (labels && !anyOf(issue.labelIds, labels)) return false
    if (createdBy && !createdBy.has(String(issue.createdBy))) return false
    if (startDate && !matchesDateFilters(issue.startDate, startDate, today)) return false
    if (targetDate && !matchesDateFilters(issue.targetDate, targetDate, today)) return false
    return true
  })
}

function todayIso() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

/** `YYYY-MM-DD` of `today` moved by `amount` days, weeks or months, like upstream's `processRelativeDate`. */
function shiftDay(today: string, amount: number, unit: string) {
  const [year, month, day] = today.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  if (unit === 'days') date.setUTCDate(date.getUTCDate() + amount)
  else if (unit === 'weeks') date.setUTCDate(date.getUTCDate() + amount * 7)
  else if (unit === 'months') date.setUTCMonth(date.getUTCMonth() + amount)
  else return null
  return date.toISOString().slice(0, 10)
}

/**
 * Parse one of upstream's date filter values: `2026-12-01;after`, `2026-12-31;before` or `2_weeks;after;fromnow`.
 * Returns the day to compare with and the direction, or null for a value it does not understand.
 */
export function parseDateFilter(value: string, today = todayIso()): { day: string; type: 'after' | 'before' } | null {
  const [when, type] = value.split(';')
  if (type !== 'after' && type !== 'before') return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(when)) return { day: when, type }
  const relative = /^(\d+)_(days|weeks|months)$/.exec(when)
  const day = relative && shiftDay(today, Number(relative[1]), relative[2])
  return day ? { day, type } : null
}

/** Every filter value must hold (a range is an `after` and a `before`); an issue without the date never matches. */
export function matchesDateFilters(date: string | null, values: string[], today = todayIso()) {
  if (!date) return false
  return values.every(value => {
    const parsed = parseDateFilter(value, today)
    if (!parsed) return true
    return parsed.type === 'after' ? date >= parsed.day : date <= parsed.day
  })
}

const priorityRank = Object.fromEntries(ISSUE_PRIORITIES.map((priority, index) => [priority, index]))

/** Upstream's order options. Dates sort ascending with empty dates last; ties keep the newest first. */
export function sortIssues(issues: IssueRow[], orderBy: IssueOrderBy) {
  const byCreated = (a: IssueRow, b: IssueRow) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id
  const byDate = (key: 'startDate' | 'targetDate') => (a: IssueRow, b: IssueRow) => {
    if (a[key] === b[key]) return byCreated(a, b)
    if (!a[key]) return 1
    if (!b[key]) return -1
    return a[key].localeCompare(b[key])
  }
  const compare: Record<IssueOrderBy, (a: IssueRow, b: IssueRow) => number> = {
    sort_order: (a, b) => a.sortOrder - b.sortOrder || byCreated(a, b),
    '-created_at': byCreated,
    '-updated_at': (a, b) => b.updatedAt.localeCompare(a.updatedAt) || byCreated(a, b),
    start_date: byDate('startDate'),
    target_date: byDate('targetDate'),
    '-priority': (a, b) => priorityRank[a.priority] - priorityRank[b.priority] || byCreated(a, b)
  }
  return [...issues].sort(compare[orderBy])
}

/** Every group of a grouping, in upstream's order, so empty groups can be shown. */
export function groupKeys(groupBy: IssueGroupBy | null, options: ViewOptions): string[] {
  switch (groupBy) {
    case null:
      return [ALL_GROUP]
    case 'state':
      return options.states.map(state => String(state.id))
    case 'state_detail.group':
      return [...STATE_GROUPS]
    case 'priority':
      return [...ISSUE_PRIORITIES]
    case 'labels':
      return [...options.labels.map(label => String(label.id)), NONE_GROUP]
    case 'assignees':
      return [...options.members.map(member => String(member.id)), NONE_GROUP]
    case 'created_by':
      return options.members.map(member => String(member.id))
  }
}

/** Keys of the groups an issue belongs to. With labels or assignees an issue appears once per value, like upstream. */
export function issueGroupKeys(issue: IssueRow, groupBy: IssueGroupBy | null, options: ViewOptions): string[] {
  switch (groupBy) {
    case null:
      return [ALL_GROUP]
    case 'state':
      return [String(issue.stateId)]
    case 'state_detail.group':
      return [options.states.find(state => state.id === issue.stateId)?.group ?? 'backlog']
    case 'priority':
      return [issue.priority]
    case 'labels':
      return issue.labelIds.length ? issue.labelIds.map(String) : [NONE_GROUP]
    case 'assignees':
      return issue.assigneeIds.length ? issue.assigneeIds.map(String) : [NONE_GROUP]
    case 'created_by':
      return [String(issue.createdBy)]
  }
}

/** Group sorted issues. Groups with no issues are kept only when `showEmpty` is set; unknown values get a group. */
export function groupIssues(
  issues: IssueRow[],
  groupBy: IssueGroupBy | null,
  options: ViewOptions,
  showEmpty: boolean
): IssueGroup[] {
  const groups = new Map<string, IssueRow[]>(groupKeys(groupBy, options).map(key => [key, []]))
  for (const issue of issues)
    for (const key of issueGroupKeys(issue, groupBy, options)) {
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key)!.push(issue)
    }
  return [...groups].map(([key, items]) => ({ key, issues: items })).filter(group => showEmpty || group.issues.length)
}

/**
 * Change that moves an issue from one group to another, or null when the grouping cannot be changed by dragging
 * (state group, creator). Labels and assignees swap the value of the source group for the target one.
 */
export function moveToGroupPatch(
  issue: IssueRow,
  groupBy: IssueGroupBy | null,
  from: string,
  to: string
): UpdateIssueInput | null {
  if (from === to || groupBy === null) return {}
  if (groupBy === 'state') return { stateId: Number(to) }
  if (groupBy === 'priority') return { priority: to as IssueRow['priority'] }
  if (groupBy === 'labels' || groupBy === 'assignees') {
    const key = groupBy === 'labels' ? 'labelIds' : 'assigneeIds'
    const ids = issue[key].filter(id => String(id) !== from)
    if (to !== NONE_GROUP && !ids.includes(Number(to))) ids.push(Number(to))
    return { [key]: to === NONE_GROUP ? [] : ids }
  }
  return null
}

/** Whether issues can be dropped into the groups of this grouping. */
export function canDragBetweenGroups(groupBy: IssueGroupBy | null) {
  return groupBy !== 'state_detail.group' && groupBy !== 'created_by'
}

/** Values a new issue created from a group's quick add takes, so it lands in that group. */
export function groupDefaults(groupBy: IssueGroupBy | null, key: string): Partial<IssueRow> {
  if (groupBy === 'state') return { stateId: Number(key) }
  if (groupBy === 'priority') return { priority: key as IssueRow['priority'] }
  if (groupBy === 'labels' && key !== NONE_GROUP) return { labelIds: [Number(key)] }
  if (groupBy === 'assignees' && key !== NONE_GROUP) return { assigneeIds: [Number(key)] }
  return {}
}

/** Upstream's manual ordering: midway between the neighbours, or 10000 before the first / after the last. */
export function sortOrderBetween(before?: number, after?: number) {
  if (before === undefined && after === undefined) return 65535
  if (before === undefined) return after! - 10000
  if (after === undefined) return before + 10000
  return (before + after) / 2
}

/** Apply an update to the local copy of an issue, for optimistic rendering. */
export function applyIssuePatch(issue: IssueRow, patch: UpdateIssueInput): IssueRow {
  const next = { ...issue }
  if (patch.name !== undefined) next.name = patch.name
  if (patch.priority !== undefined) next.priority = patch.priority
  if (patch.stateId !== undefined) next.stateId = patch.stateId
  if (patch.assigneeIds !== undefined) next.assigneeIds = patch.assigneeIds
  if (patch.labelIds !== undefined) next.labelIds = patch.labelIds
  if (patch.startDate !== undefined) next.startDate = patch.startDate
  if (patch.targetDate !== undefined) next.targetDate = patch.targetDate
  if (patch.sortOrder !== undefined) next.sortOrder = patch.sortOrder
  if (patch.parentId !== undefined) next.parentId = patch.parentId
  if (patch.estimatePointId !== undefined) next.estimatePointId = patch.estimatePointId
  next.updatedAt = new Date().toISOString()
  return next
}

/** Where a dragged issue lands: its group (and swimlane on a board) and the issue it was dropped on, if any. */
export type IssueDropTarget = {
  groupKey: string
  subGroupKey?: string
  /** The issue under the pointer and whether the issue goes above or below it. */
  onIssue?: { id: number; edge: 'top' | 'bottom' | null }
}

/**
 * The update a drop makes, or `null` with the reason when the drop is refused. Moving between groups (and swimlanes)
 * changes the grouped property; with the manual order the issue also gets a sort order between its new neighbours.
 */
export function dropPatch(input: {
  issue: IssueRow
  from: { groupKey: string; subGroupKey?: string }
  to: IssueDropTarget
  groupBy: IssueGroupBy | null
  subGroupBy: IssueGroupBy | null
  manual: boolean
  /** Issues of the target group (and swimlane), in display order. */
  targetIssues: IssueRow[]
}): { patch: UpdateIssueInput } | { refused: 'grouping' | 'manual-order' } {
  const { issue, from, to, groupBy, subGroupBy, manual, targetIssues } = input
  const groupPatch = moveToGroupPatch(issue, groupBy, from.groupKey, to.groupKey)
  const subPatch =
    subGroupBy && from.subGroupKey !== undefined && to.subGroupKey !== undefined
      ? moveToGroupPatch(issue, subGroupBy, from.subGroupKey, to.subGroupKey)
      : {}
  if (groupPatch === null || subPatch === null) return { refused: 'grouping' }
  const patch: UpdateIssueInput = { ...groupPatch, ...subPatch }
  const moved = Object.keys(patch).length > 0
  if (manual) {
    const list = targetIssues.filter(item => item.id !== issue.id)
    let index = list.length
    if (to.onIssue) {
      const at = list.findIndex(item => item.id === to.onIssue!.id)
      if (at >= 0) index = to.onIssue.edge === 'bottom' ? at + 1 : at
    }
    patch.sortOrder = sortOrderBetween(list[index - 1]?.sortOrder, list[index]?.sortOrder)
  } else if (!moved) return { refused: 'manual-order' }
  return { patch }
}
