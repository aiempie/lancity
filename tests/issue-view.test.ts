import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import {
  ALL_GROUP,
  NONE_GROUP,
  applyIssuePatch,
  dropPatch,
  matchesDateFilters,
  parseDateFilter,
  filterIssues,
  groupDefaults,
  groupIssues,
  moveToGroupPatch,
  sortIssues,
  sortOrderBetween
} from '../src/lib/issue/view'
import { issueViewSettingsSchema, type IssueRow, type StateOption } from '../src/types/issue/schema'

const states: StateOption[] = [
  { id: 1, name: 'Backlog', color: '#000', group: 'backlog', default: true, description: null, sequence: 1 },
  { id: 2, name: 'Doing', color: '#000', group: 'started', default: false, description: null, sequence: 2 },
  { id: 3, name: 'Done', color: '#000', group: 'completed', default: false, description: null, sequence: 3 }
]
const options = {
  states,
  labels: [{ id: 7, name: 'bug', color: '#f00', parentId: null, sortOrder: 1 }],
  members: [{ id: 50, name: 'An', email: 'an@example.com', image: null }]
}

function issue(id: number, patch: Partial<IssueRow> = {}): IssueRow {
  return {
    id,
    sequenceId: id,
    name: `Issue ${id}`,
    stateId: 1,
    priority: 'none',
    assigneeIds: [],
    labelIds: [],
    startDate: null,
    targetDate: null,
    parentId: null,
    sortOrder: id * 1000,
    createdBy: 50,
    createdAt: `2026-11-0${id}T00:00:00.000Z`,
    updatedAt: `2026-11-0${id}T00:00:00.000Z`,
    completedAt: null,
    estimatePointId: null,
    cycleId: null,
    moduleIds: [],
    subIssuesCount: 0,
    linkCount: 0,
    attachmentCount: 0,
    ...patch
  }
}

describe('issue view', () => {
  it('filters within a key by any value and across keys by all, and can hide sub-issues', () => {
    const items = [
      issue(1, { priority: 'high', labelIds: [7] }),
      issue(2, { priority: 'low', stateId: 2 }),
      issue(3, { priority: 'high', parentId: 1 })
    ]
    assert.deepEqual(
      filterIssues(items, { priority: ['high', 'urgent'] }, true, states).map(row => row.id),
      [1, 3]
    )
    assert.deepEqual(
      filterIssues(items, { priority: ['high'], labels: [NONE_GROUP] }, true, states).map(row => row.id),
      [3]
    )
    assert.deepEqual(
      filterIssues(items, { state_group: ['started'] }, true, states).map(row => row.id),
      [2]
    )
    assert.deepEqual(
      filterIssues(items, { priority: null, labels: [] }, false, states).map(row => row.id),
      [1, 2]
    )
  })

  it('sorts like upstream: dates ascending with empty dates last, priority urgent first', () => {
    const items = [issue(1, { targetDate: '2026-12-05' }), issue(2), issue(3, { targetDate: '2026-12-01' })]
    assert.deepEqual(
      sortIssues(items, 'target_date').map(row => row.id),
      [3, 1, 2]
    )
    assert.deepEqual(
      sortIssues(items, '-created_at').map(row => row.id),
      [3, 2, 1]
    )
    const prio = [issue(1, { priority: 'low' }), issue(2, { priority: 'urgent' }), issue(3, { priority: 'none' })]
    assert.deepEqual(
      sortIssues(prio, '-priority').map(row => row.id),
      [2, 1, 3]
    )
  })

  it('keeps empty groups on request and lists an issue under each of its labels', () => {
    const items = [issue(1, { labelIds: [7] }), issue(2)]
    const groups = groupIssues(items, 'labels', options, true)
    assert.deepEqual(
      groups.map(group => [group.key, group.issues.map(row => row.id)]),
      [
        ['7', [1]],
        [NONE_GROUP, [2]]
      ]
    )
    assert.deepEqual(
      groupIssues(items, 'state', options, false).map(group => group.key),
      ['1']
    )
    assert.deepEqual(
      groupIssues(items, null, options, true).map(group => group.key),
      [ALL_GROUP]
    )
  })

  it('turns a move between groups into an update, and refuses groupings that cannot change', () => {
    const row = issue(1, { assigneeIds: [50, 51] })
    assert.deepEqual(moveToGroupPatch(row, 'state', '1', '3'), { stateId: 3 })
    assert.deepEqual(moveToGroupPatch(row, 'assignees', '51', '52'), { assigneeIds: [50, 52] })
    assert.deepEqual(moveToGroupPatch(row, 'assignees', '50', NONE_GROUP), { assigneeIds: [] })
    assert.equal(moveToGroupPatch(row, 'created_by', '50', '51'), null)
    assert.deepEqual(groupDefaults('labels', '7'), { labelIds: [7] })
    assert.deepEqual(groupDefaults('labels', NONE_GROUP), {})
  })

  it('places manual order between neighbours and applies patches locally', () => {
    assert.equal(sortOrderBetween(), 65535)
    assert.equal(sortOrderBetween(undefined, 5000), -5000)
    assert.equal(sortOrderBetween(5000), 15000)
    assert.equal(sortOrderBetween(1000, 2000), 1500)
    assert.equal(applyIssuePatch(issue(1), { stateId: 2, targetDate: '2026-12-01' }).stateId, 2)
  })

  it('reads stored settings with upstream defaults and drops unknown values', () => {
    const parsed = issueViewSettingsSchema.parse({
      displayFilters: { layout: 'kanban', group_by: 'priority', order_by: 'bogus', type: null },
      displayProperties: { labels: false },
      filters: { priority: ['high'], state: 'oops', labels: null }
    })
    assert.equal(parsed.displayFilters.layout, 'kanban')
    assert.equal(parsed.displayFilters.order_by, '-created_at')
    assert.equal(parsed.displayProperties.labels, false)
    assert.equal(parsed.displayProperties.state, true)
    assert.deepEqual(parsed.filters.priority, ['high'])
    assert.equal(parsed.filters.state, null)
    assert.equal(issueViewSettingsSchema.parse({}).displayFilters.layout, 'list')
  })

  it('reads upstream date filters: absolute days, ranges and days relative to today', () => {
    assert.deepEqual(parseDateFilter('2026-12-01;after'), { day: '2026-12-01', type: 'after' })
    assert.deepEqual(parseDateFilter('2_weeks;after;fromnow', '2026-11-27'), { day: '2026-12-11', type: 'after' })
    assert.deepEqual(parseDateFilter('1_months;before;fromnow', '2026-01-31'), { day: '2026-03-03', type: 'before' })
    assert.equal(parseDateFilter('soon;after'), null)
    const range = ['2026-12-01;after', '2026-12-31;before']
    assert.equal(matchesDateFilters('2026-12-01', range), true)
    assert.equal(matchesDateFilters('2026-12-31', range), true)
    assert.equal(matchesDateFilters('2027-01-01', range), false)
    assert.equal(matchesDateFilters(null, range), false)
    const items = [issue(1, { targetDate: '2026-12-05' }), issue(2, { targetDate: '2027-02-01' }), issue(3)]
    assert.deepEqual(
      filterIssues(items, { target_date: range }, true, states).map(row => row.id),
      [1]
    )
  })

  it('turns a drop into an update: group, swimlane and manual position', () => {
    const row = issue(1, { stateId: 1, priority: 'low' })
    const target = [issue(2, { sortOrder: 1000 }), issue(3, { sortOrder: 2000 })]
    assert.deepEqual(
      dropPatch({
        issue: row,
        from: { groupKey: '1', subGroupKey: 'low' },
        to: { groupKey: '2', subGroupKey: 'high', onIssue: { id: 3, edge: 'top' } },
        groupBy: 'state',
        subGroupBy: 'priority',
        manual: true,
        targetIssues: target
      }),
      { patch: { stateId: 2, priority: 'high', sortOrder: 1500 } }
    )
    assert.deepEqual(
      dropPatch({
        issue: row,
        from: { groupKey: '1' },
        to: { groupKey: '1' },
        groupBy: 'state',
        subGroupBy: null,
        manual: false,
        targetIssues: target
      }),
      { refused: 'manual-order' }
    )
    assert.deepEqual(
      dropPatch({
        issue: row,
        from: { groupKey: '50' },
        to: { groupKey: '51' },
        groupBy: 'created_by',
        subGroupBy: null,
        manual: true,
        targetIssues: []
      }),
      { refused: 'grouping' }
    )
  })
})
