import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { describe, it } from 'vitest'
import { createLocalD1 } from '../scripts/maintenance/d1-shim'
import { getDb } from '../src/db/client'
import {
  completedPerDay,
  completedRangeDays,
  dayIn,
  summarizeAssigned,
  summarizeCreated
} from '../src/lib/issue/my-work'
import type { WorkspaceIssueRow } from '../src/types/issue/view-schema'
import { listProjectLayoutIssues } from '../src/server/issue/list'
import { getMyWorkCounts, getMyWorkOverview } from '../src/server/view/my-work'
import { listWorkspaceViewIssues } from '../src/server/view/service'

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

it('uses the full filtered scope for My Work totals while issue lists remain pageable', async () => {
  const sqlite = new DatabaseSync(':memory:')
  try {
    sqlite.exec(readFileSync('drizzle/0000_init.sql', 'utf8'))
    const utc = Date.parse('2026-12-06T23:30:00.000Z')
    sqlite.exec(`
      insert into user (id, name, email, created_at, updated_at) values (1, 'Owner', 'owner@example.test', 1, 1);
      insert into workspaces (id, name, slug, owner_id) values (1, 'Workspace', 'ws', 1);
      insert into workspace_members (workspace_id, member_id, role) values (1, 1, 20);
      insert into projects (id, name, identifier, workspace_id) values (1, 'Project', 'PROJ', 1), (2, 'Other', 'OTHER', 1);
      insert into project_members (project_id, workspace_id, member_id, role) values (1, 1, 1, 20);
      insert into states (id, name, color, slug, "group", project_id, workspace_id) values
        (1, 'Open', '#000', 'open', 'started', 1, 1), (2, 'Done', '#000', 'done', 'completed', 1, 1);
      with recursive rows(n) as (values(1) union all select n + 1 from rows where n < 1001)
        insert into issues (id, name, sequence_id, project_id, workspace_id, state_id, created_by_id, priority, target_date, created_at, updated_at)
        select n, 'Item ' || n, n, 1, 1, 1, 1, 'high', '2026-12-08', ${utc}, ${utc} from rows;
      update issues set state_id = 2, completed_at = ${utc} where id = 1001;
      insert into issue_assignees (assignee_id, issue_id, project_id, workspace_id) select 1, id, 1, 1 from issues;
      insert into issues (id, name, sequence_id, project_id, workspace_id, created_by_id) values (1002, 'Hidden', 1, 2, 1, 1);
    `)
    const db = getDb(createLocalD1(sqlite))
    const actor = { userId: 1 }
    const first = await listWorkspaceViewIssues(
      db,
      actor,
      'ws',
      new URLSearchParams({ per_page: '1000', assignees: '1' })
    )
    const next = await listWorkspaceViewIssues(
      db,
      actor,
      'ws',
      new URLSearchParams({
        per_page: '1000',
        assignees: '1',
        cursor: first.next_cursor
      })
    )
    assert.equal(first.total_count, 1001)
    assert.equal(next.count, 1)
    assert.equal((await listProjectLayoutIssues(db, actor, 'ws', 1)).length, 1001)
    assert.deepEqual(await getMyWorkCounts(db, 1, 1), { assigned: 1001, created: 1001, subscribed: 0 })
    const overview = await getMyWorkOverview(db, 1, 1, today, 'Asia/Ho_Chi_Minh', { range: 'thisWeek' })
    assert.deepEqual(overview.assigned, { open: 1000, overdue: 1000, maxDaysLate: 1, dueThisWeek: 0, urgentHigh: 1000 })
    assert.deepEqual(overview.created, {
      assignedToYou: 1000,
      assignedToOthers: 0,
      unassigned: 0,
      oldestUnassignedDays: null
    })
    assert.deepEqual(overview.completion.points, [
      { day: '2026-12-07', count: 1 },
      { day: '2026-12-08', count: 0 },
      { day: '2026-12-09', count: 0 }
    ])
  } finally {
    sqlite.close()
  }
})
