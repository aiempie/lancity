import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'vitest'
import { createLocalD1 } from '../scripts/maintenance/d1-shim'
import { getDb } from '../src/db/client'
import { getProjectProgressFunction } from '../src/server/ai/functions/get-project-progress'
import { listCyclesFunction } from '../src/server/ai/functions/list-cycles'
import { listModulesFunction } from '../src/server/ai/functions/list-modules'
import type { AiFunctionContext } from '../src/server/ai/functions/types'

const DAY = 86_400_000

/**
 * Project 1 with one state per group (and triage), members An (1) and Bình (2), and work items: two done (one
 * completed today), one in progress and overdue, one in backlog, one cancelled, one unassigned and unstarted, plus a
 * triage, a draft and an archived item that never count. Cycle 1 runs now with items 1–3; module 1 has items 1 and 5.
 */
function openDb() {
  const raw = new DatabaseSync(':memory:')
  for (const name of readdirSync('drizzle')
    .filter(name => /^\d+.*\.sql$/.test(name))
    .sort())
    raw.exec(readFileSync(`drizzle/${name}`, 'utf8'))
  const now = Date.now()
  raw.exec(`pragma foreign_keys = on;
    insert into user(id, name, email, email_verified, created_at, updated_at) values
      (1, 'An', 'an@example.com', 1, 1, 1), (2, 'Bình', 'binh@example.com', 1, 1, 1);
    insert into workspaces(id, name, slug, owner_id) values (1, 'Workspace', 'ws', 1);
    insert into workspace_members(workspace_id, member_id, role) values (1, 1, 20), (1, 2, 15);
    insert into projects(id, name, identifier, workspace_id) values (1, 'Web', 'WEB', 1);
    insert into project_members(project_id, workspace_id, member_id, role) values (1, 1, 1, 20), (1, 1, 2, 15);
    insert into states(id, name, slug, color, "group", project_id, workspace_id) values
      (1, 'Backlog', 'backlog', '#000', 'backlog', 1, 1), (2, 'Todo', 'todo', '#000', 'unstarted', 1, 1),
      (3, 'Doing', 'doing', '#000', 'started', 1, 1), (4, 'Done', 'done', '#000', 'completed', 1, 1),
      (5, 'Cancelled', 'cancelled', '#000', 'cancelled', 1, 1), (6, 'Triage', 'triage', '#000', 'triage', 1, 1);
    insert into issues(id, name, project_id, workspace_id, sequence_id, state_id, priority, target_date, completed_at, created_at, is_draft, archived_at) values
      (1, 'Done long ago', 1, 1, 1, 4, 'high', null, ${now - 30 * DAY}, ${now - 40 * DAY}, 0, null),
      (2, 'Done today', 1, 1, 2, 4, 'medium', null, ${now}, ${now - 2 * DAY}, 0, null),
      (3, 'Late', 1, 1, 3, 3, 'urgent', '2000-01-01', null, ${now - 20 * DAY}, 0, null),
      (4, 'Later', 1, 1, 4, 1, 'low', '2999-01-01', null, ${now - DAY}, 0, null),
      (5, 'Dropped', 1, 1, 5, 5, 'none', null, null, ${now - 10 * DAY}, 0, null),
      (6, 'Nobody', 1, 1, 6, 2, 'none', null, null, ${now - 10 * DAY}, 0, null),
      (7, 'Intake', 1, 1, 7, 6, 'none', null, null, ${now}, 0, null),
      (8, 'Draft', 1, 1, 8, 2, 'none', null, null, ${now}, 1, null),
      (9, 'Archived', 1, 1, 9, 2, 'none', null, null, ${now}, 0, ${now});
    insert into issue_assignees(issue_id, assignee_id, project_id, workspace_id) values
      (1, 1, 1, 1), (2, 1, 1, 1), (3, 2, 1, 1), (4, 2, 1, 1), (5, 1, 1, 1);
    insert into cycles(id, name, owned_by_id, project_id, workspace_id, start_date, end_date) values
      (1, 'Sprint 1', 1, 1, 1, ${now - 7 * DAY}, ${now + 7 * DAY}), (2, 'Sprint 0', 2, 1, 1, ${now - 30 * DAY}, ${now - 15 * DAY});
    insert into cycle_issues(cycle_id, issue_id, project_id, workspace_id) values (1, 1, 1, 1), (1, 2, 1, 1), (1, 3, 1, 1);
    insert into modules(id, name, status, lead_id, project_id, workspace_id) values (1, 'Checkout', 'in-progress', 2, 1, 1);
    insert into module_members(module_id, member_id, project_id, workspace_id) values (1, 1, 1, 1);
    insert into module_issues(module_id, issue_id, project_id, workspace_id) values (1, 1, 1, 1), (1, 5, 1, 1);`)
  const context: AiFunctionContext = {
    db: getDb(createLocalD1(raw)),
    actor: { userId: 1 },
    workspaceSlug: 'ws',
    projectId: 1
  }
  return { raw, context }
}

test('project progress counts the work item list by state group, priority and assignee in one call', async () => {
  const { raw, context } = openDb()
  try {
    const since = new Date(Date.now() - 3 * DAY).toISOString().slice(0, 10)
    const result = (await getProjectProgressFunction.execute(context, { since })) as Record<string, unknown>
    assert.equal(result.total, 6)
    assert.deepEqual(result.stateGroups, { backlog: 1, unstarted: 1, started: 1, completed: 2, cancelled: 1 })
    assert.equal(result.open, 3)
    // 2 done of the 5 that count (the cancelled one is left out).
    assert.equal(result.percentDone, 40)
    assert.equal(result.overdue, 1)
    assert.deepEqual((result.priorities as { priority: string; total: number }[])[0], {
      priority: 'urgent',
      open: 1,
      total: 1
    })
    assert.deepEqual(result.assignees, [
      { memberId: 1, name: 'An', open: 0, done: 2, total: 3 },
      { memberId: 2, name: 'Bình', open: 2, done: 0, total: 2 },
      { memberId: null, name: 'Unassigned', open: 1, done: 0, total: 1 }
    ])
    assert.deepEqual([result.since, result.created, result.completed], [since, 2, 1])
    assert.equal('since' in ((await getProjectProgressFunction.execute(context, {})) as object), false)
    await assert.rejects(getProjectProgressFunction.execute({ ...context, actor: { userId: 99 } }, {}))
  } finally {
    raw.close()
  }
})

test('cycles and modules come with their progress and the names of the people on them', async () => {
  const { raw, context } = openDb()
  try {
    const cycles = (await listCyclesFunction.execute(context, {})) as Record<string, unknown>[]
    assert.deepEqual(
      cycles.map(cycle => [cycle.name, cycle.status, cycle.owner]),
      [
        ['Sprint 1', 'current', 'An'],
        ['Sprint 0', 'completed', 'Bình']
      ]
    )
    assert.deepEqual(cycles[0].workItems, {
      total: 3,
      backlog: 0,
      unstarted: 0,
      started: 1,
      completed: 2,
      cancelled: 0
    })
    assert.equal(cycles[0].percentDone, 67)
    const current = (await listCyclesFunction.execute(context, { status: ['current'] })) as unknown[]
    assert.equal(current.length, 1)
    const [module] = (await listModulesFunction.execute(context, {})) as Record<string, unknown>[]
    assert.deepEqual(
      [module.name, module.status, module.lead, module.members],
      ['Checkout', 'in-progress', 'Bình', ['An']]
    )
    // One done of the one that counts.
    assert.deepEqual([(module.workItems as { total: number }).total, module.percentDone], [2, 100])
    assert.deepEqual(await listModulesFunction.execute(context, { status: ['completed'] }), [])
  } finally {
    raw.close()
  }
})
