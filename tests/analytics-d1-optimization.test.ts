import assert from 'node:assert/strict'
import { test } from 'vitest'
import { getDb } from '../src/db/client'
import { createLocalD1 } from '../scripts/maintenance/d1-shim'
import { openTargetDatabase } from './helpers/target-schema'
import { getOverviewDataAdvanceAnalytics, initializeWorkspaceAdvanceAnalyticsBase, workItemCounts, projectChartAdvanceAnalyticsChart } from '../src/server/analytics/advance'
import { issuesWhere } from '../src/server/analytics/queries'
import { loadIssueExportRecords } from '../src/server/export/queries'
import { createIssueRelations } from '../src/server/issue/relation'

function fixture() {
  const raw = openTargetDatabase('drizzle')
  raw.exec(`INSERT INTO user(id,name,email,created_at,updated_at) VALUES(1,'Owner','owner@example.com',1,1),(2,'Guest','guest@example.com',1,1),(3,'Bot','bot@example.com',1,1);
    INSERT INTO user_security(user_id,is_bot) VALUES(3,1);
    INSERT INTO workspaces(id,name,slug,owner_id) VALUES(1,'Workspace','ws',1);
    INSERT INTO workspace_members(workspace_id,member_id,role,created_at) VALUES(1,1,20,1),(1,2,5,1),(1,3,15,1);
    INSERT INTO projects(id,name,identifier,workspace_id,guest_view_all_features) VALUES(1,'Project','PRJ',1,0);
    INSERT INTO project_members(project_id,workspace_id,member_id,role,created_at) VALUES(1,1,1,20,1),(1,1,2,5,1),(1,1,3,15,1);
    INSERT INTO states(id,name,color,slug,project_id,workspace_id,"group") VALUES(1,'Todo','#000','todo',1,1,'unstarted'),(2,'Started','#000','started',1,1,'started');
    INSERT INTO issues(id,name,sequence_id,state_id,project_id,workspace_id,created_by_id,created_at) VALUES
      (1,'Owner issue',1,1,1,1,1,1),(2,'Guest issue',2,2,1,1,2,1704067200000),(3,'No state',3,NULL,1,1,1,1704067200000);`)
  const local = createLocalD1(raw)
  let requests = 0
  let beforeBatch: (() => void) | undefined
  const wrap = (statement: D1PreparedStatement): D1PreparedStatement => new Proxy(statement, {
    get(target, key, receiver) {
      if (key === 'bind') return (...values: unknown[]) => {
        assert.ok(values.length <= 100, `D1 statement has ${values.length} parameters`)
        return wrap(target.bind(...values))
      }
      if (key === 'raw' || key === 'all' || key === 'run' || key === 'first') return (...args: unknown[]) => {
        requests++
        return (Reflect.get(target, key, receiver) as (...params: unknown[]) => unknown)(...args)
      }
      return Reflect.get(target, key, receiver)
    }
  })
  const d1 = new Proxy(local, { get(target, key, receiver) {
    if (key === 'prepare') return (statement: string) => wrap(target.prepare(statement))
    if (key === 'batch') return (statements: D1PreparedStatement[]) => { requests++; beforeBatch?.(); beforeBatch = undefined; return target.batch(statements) }
    return Reflect.get(target, key, receiver)
  } })
  return { raw, db: getDb(d1), count: () => requests, beforeBatch: (fn: () => void) => { beforeBatch = fn } }
}

test('work item counts use one query, retain null-state total and date filtering', async () => {
  const f = fixture()
  const actor = { userId: 1 }
  const ctx = initializeWorkspaceAdvanceAnalyticsBase(f.db, actor, 'ws', 1, 'analytics', {}, new Date('2024-01-02T00:00:00Z'))
  const start = f.count()
  const stats = await workItemCounts(ctx, issuesWhere(ctx.scope))
  assert.equal(f.count() - start, 1)
  assert.equal(stats.total_work_items.count, 3)
  assert.equal(stats.started_work_items.count, 1)
  assert.equal(stats.un_started_work_items.count, 1)
  const dated = initializeWorkspaceAdvanceAnalyticsBase(f.db, actor, 'ws', 1, 'analytics', { date_filter: 'yesterday' }, new Date('2024-01-02T00:00:00Z'))
  const filtered = await workItemCounts(dated, issuesWhere(dated.scope))
  assert.equal(filtered.total_work_items.count, 2)
  assert.equal(filtered.un_started_work_items.count, 0)
  f.raw.close()
})

test('overview counts active non-bot members in workspace and selected projects', async () => {
  const f = fixture()
  const actor = { userId: 1 }
  for (const project_ids of [undefined, '1']) {
    const ctx = initializeWorkspaceAdvanceAnalyticsBase(f.db, actor, 'ws', 1, 'analytics', { project_ids })
    const start = f.count()
    const overview = await getOverviewDataAdvanceAnalytics(ctx, Boolean(project_ids))
    assert.equal(f.count() - start, 1)
    assert.equal(overview.total_users.count, 2)
    assert.equal(overview.total_admins.count, 1)
    assert.equal(overview.total_guests.count, 1)
    assert.equal(overview.total_members.count, 0)
  }
  f.raw.close()
})

test('export batches associations and retains guest visibility and record shapes', async () => {
  const f = fixture()
  f.raw.exec(`INSERT INTO labels(id,name,color,project_id,workspace_id) VALUES(1,'Bug','#000',1,1);
    INSERT INTO issue_labels(issue_id,label_id,project_id,workspace_id) VALUES(1,1,1,1);
    INSERT INTO issue_comments(issue_id,project_id,workspace_id,actor_id,comment_stripped) VALUES(1,1,1,1,'hello');`)
  let start = f.count()
  const records = await loadIssueExportRecords(f.db, { workspaceId: 1, workspaceSlug: 'ws', userId: 1, projectIds: [1] })
  assert.equal(f.count() - start, 3)
  assert.equal(records.length, 3)
  assert.equal(records[0].labels[0].name, 'Bug')
  assert.equal(records[0].comments[0].commentStripped, 'hello')
  start = f.count()
  const guest = await loadIssueExportRecords(f.db, { workspaceId: 1, workspaceSlug: 'ws', userId: 2, projectIds: [1] })
  assert.equal(f.count() - start, 3)
  assert.deepEqual(guest.map(issue => issue.id), [2])
  f.raw.close()
})

test('relation target validation preserves the first failure and the 400/404 distinction', async () => {
  const f = fixture()
  const actor = { userId: 1 }
  const call = (ids: number[]) => createIssueRelations(f.db, actor, 'ws', 1, 1, { relation_type: 'blocking', issues: ids })
  let start = f.count()
  await assert.rejects(call([999, 1]), (error: { status: number }) => error.status === 404)
  assert.equal(f.count() - start, 5)
  start = f.count()
  await assert.rejects(call([1, 999]), (error: { status: number }) => error.status === 400)
  assert.equal(f.count() - start, 5)
  f.raw.close()
})


test('overview and chart honor the D1 bound limit with 80 project IDs', async () => {
  const f = fixture()
  const ids = Array.from({ length: 80 }, (_, i) => i + 1).join(',')
  const ctx = initializeWorkspaceAdvanceAnalyticsBase(f.db, { userId: 1 }, 'ws', 1, 'analytics', { project_ids: ids })
  let start = f.count()
  const overview = await getOverviewDataAdvanceAnalytics(ctx, true)
  assert.equal(f.count() - start, 1)
  assert.equal(overview.total_users.count, 2)
  start = f.count()
  const chart = await projectChartAdvanceAnalyticsChart(ctx)
  assert.equal(f.count() - start, 1)
  assert.equal(chart.find(row => row.key === 'work_items')?.count, 3)
  f.raw.close()
})

test('export batches associations separately for each 500-issue page', async () => {
  const f = fixture()
  f.raw.exec(`WITH RECURSIVE nums(n) AS (VALUES(4) UNION ALL SELECT n+1 FROM nums WHERE n<501)
    INSERT INTO issues(id,name,sequence_id,project_id,workspace_id,created_by_id) SELECT n,'Issue '||n,n,1,1,1 FROM nums;`)
  const start = f.count()
  const rows = await loadIssueExportRecords(f.db, { workspaceId: 1, workspaceSlug: 'ws', userId: 1, projectIds: [1] })
  assert.equal(rows.length, 501)
  assert.equal(f.count() - start, 5)
  f.raw.close()
})

test('relation creation inserts visible targets and preserves duplicate behavior', async () => {
  const f = fixture()
  const actor = { userId: 1 }
  const created = await createIssueRelations(f.db, actor, 'ws', 1, 1, { relation_type: 'blocking', issues: [2, 3] })
  assert.equal(created.length, 2)
  const again = await createIssueRelations(f.db, actor, 'ws', 1, 1, { relation_type: 'blocking', issues: [2, 3] })
  assert.equal(again.length, 0)
  assert.equal((f.raw.prepare('select count(*) as n from issue_relations where deleted_at is null').get() as { n: number }).n, 2)
  f.raw.close()
})


test('relation mutations recheck access inside the batch after a membership change', async () => {
  const f = fixture()
  f.beforeBatch(() => f.raw.exec('UPDATE project_members SET is_active=0 WHERE member_id=1'))
  await assert.rejects(
    createIssueRelations(f.db, { userId: 1 }, 'ws', 1, 1, { relation_type: 'blocking', issues: [2, 3] }),
    (error: { status: number }) => error.status === 404
  )
  assert.equal((f.raw.prepare('select count(*) as n from issue_relations').get() as { n: number }).n, 0)
  f.raw.close()
})

test('analytics page aggregates match standalone services with one permission check', async () => {
  const { workspaceAnalyticsPage, projectAnalyticsPage } = await import('../src/server/analytics/page-aggregate')
  const { getAdvanceAnalytics, getAdvanceAnalyticsStats, getAdvanceAnalyticsChart } = await import('../src/server/analytics/advance')
  const { getProjectAdvanceAnalytics, getProjectAdvanceAnalyticsStats, getProjectAdvanceAnalyticsChart } = await import('../src/server/analytics/project-analytics')
  const f = fixture()
  try {
    const actor = { userId: 1 }
    const query = { date_filter: 'last_30_days', project_ids: '1', x_axis: 'PRIORITY' }
    let start = f.count()
    const workspace = await workspaceAnalyticsPage(f.db, actor, 'ws', 'work-items', query)
    const workspaceCalls = f.count() - start
    assert.equal(workspace.tab, 'work-items')
    if (workspace.tab !== 'work-items') throw new Error('wrong tab')
    start = f.count()
    const expectedWorkspace = await Promise.all([
      getAdvanceAnalytics(f.db, actor, 'ws', { ...query, tab: 'work-items' }),
      getAdvanceAnalyticsStats(f.db, actor, 'ws', query),
      getAdvanceAnalyticsChart(f.db, actor, 'ws', { ...query, type: 'work-items' }),
      getAdvanceAnalyticsChart(f.db, actor, 'ws', { ...query, type: 'custom-work-items' })
    ])
    assert.deepEqual([workspace.counts, workspace.stats, workspace.created, workspace.custom], expectedWorkspace)
    assert.equal(f.count() - start - workspaceCalls, 3)
    start = f.count()
    const project = await projectAnalyticsPage(f.db, actor, 'ws', 1, query)
    const projectCalls = f.count() - start
    start = f.count()
    const expectedProject = await Promise.all([
      getProjectAdvanceAnalytics(f.db, actor, 'ws', 1, query),
      getProjectAdvanceAnalyticsStats(f.db, actor, 'ws', 1, query),
      getProjectAdvanceAnalyticsChart(f.db, actor, 'ws', 1, { ...query, type: 'work-items' }),
      getProjectAdvanceAnalyticsChart(f.db, actor, 'ws', 1, { ...query, type: 'custom-work-items' })
    ])
    assert.deepEqual([project.counts, project.stats, project.created, project.custom], expectedProject)
    assert.equal(f.count() - start - projectCalls, 6)
    await assert.rejects(workspaceAnalyticsPage(f.db, { userId: 2 }, 'ws', 'overview', query))
    await assert.rejects(projectAnalyticsPage(f.db, { userId: 2 }, 'ws', 1, query))
  } finally { f.raw.close() }
})
