import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import {
  completedPerDay,
  completedRangeDays,
  dayIn,
  summarizeAssigned,
  summarizeCreated
} from '../src/lib/issue/my-work'
import type { WorkspaceIssueRow } from '../src/types/issue/view-schema'

let nextId = 1
const issue = (patch: Partial<WorkspaceIssueRow>): WorkspaceIssueRow => ({
  id: nextId++,
  sequenceId: 1,
  name: 'Item',
  stateId: 1,
  priority: 'none',
  assigneeIds: [],
  labelIds: [],
  startDate: null,
  targetDate: null,
  parentId: null,
  sortOrder: 0,
  createdBy: 1,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  completedAt: null,
  cycleId: null,
  moduleIds: [],
  estimatePointId: null,
  subIssuesCount: 0,
  linkCount: 0,
  attachmentCount: 0,
  projectId: 1,
  stateGroup: 'started',
  ...patch
})

// 2026-12-09 is a Wednesday: its week runs from Monday 7 to Sunday 13.
const today = '2026-12-09'

describe('my work summary', () => {
  it('counts open assigned items, overdue ones, the week and urgent or high', () => {
    const result = summarizeAssigned(
      [
        issue({ targetDate: '2026-12-02', priority: 'urgent' }),
        issue({ targetDate: '2026-12-08' }),
        issue({ targetDate: '2026-12-09', priority: 'high' }),
        issue({ targetDate: '2026-12-13' }),
        issue({ targetDate: '2026-12-14' }),
        issue({ targetDate: '2026-11-01', stateGroup: 'completed', priority: 'urgent' }),
        issue({ stateGroup: 'cancelled' })
      ],
      today
    )
    assert.deepEqual(result, { open: 5, overdue: 2, maxDaysLate: 7, dueThisWeek: 2, urgentHigh: 2 })
  })

  it('splits open created items by assignee and ages the oldest unassigned one', () => {
    const result = summarizeCreated(
      [
        issue({ assigneeIds: [1] }),
        issue({ assigneeIds: [1, 2] }),
        issue({ assigneeIds: [2] }),
        issue({ createdAt: '2026-12-06T23:30:00.000Z' }),
        issue({ createdAt: '2026-12-08T01:00:00.000Z' }),
        issue({ stateGroup: 'completed' })
      ],
      1,
      today,
      'UTC'
    )
    assert.deepEqual(result, { assignedToYou: 2, assignedToOthers: 1, unassigned: 2, oldestUnassignedDays: 3 })
  })

  it('uses the time zone for the day of a timestamp', () => {
    assert.equal(dayIn('2026-12-06T23:30:00.000Z', 'Asia/Ho_Chi_Minh'), '2026-12-07')
    assert.equal(dayIn('2026-12-06T23:30:00.000Z', 'Not/AZone'), '2026-12-06')
  })

  it('resolves the chart periods', () => {
    assert.deepEqual(completedRangeDays('thisWeek', today), { from: '2026-12-07', to: today })
    assert.deepEqual(completedRangeDays('lastWeek', today), { from: '2026-11-30', to: '2026-12-06' })
    assert.deepEqual(completedRangeDays('thisMonth', today), { from: '2026-12-01', to: today })
    assert.deepEqual(completedRangeDays('lastMonth', '2026-03-15'), { from: '2026-02-01', to: '2026-02-28' })
    assert.deepEqual(completedRangeDays('lastMonth', '2026-01-15'), { from: '2025-12-01', to: '2025-12-31' })
    assert.deepEqual(completedRangeDays('thisYear', today), { from: '2026-01-01', to: today })
    assert.equal(completedRangeDays('last3Months', today).from, '2026-09-10')
  })

  it('counts completed items per day, with empty days', () => {
    const points = completedPerDay(
      [
        issue({ completedAt: '2026-12-07T08:00:00.000Z' }),
        issue({ completedAt: '2026-12-07T20:00:00.000Z' }),
        issue({ completedAt: '2026-12-09T08:00:00.000Z' }),
        issue({ completedAt: '2026-12-01T08:00:00.000Z' }),
        issue({})
      ],
      '2026-12-07',
      '2026-12-09',
      'UTC'
    )
    assert.deepEqual(points, [
      { day: '2026-12-07', count: 2 },
      { day: '2026-12-08', count: 0 },
      { day: '2026-12-09', count: 1 }
    ])
  })
})
