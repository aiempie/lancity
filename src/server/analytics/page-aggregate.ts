import { sql } from 'drizzle-orm'
import { buildAnalyticsChart } from '@/server/analytics/build-chart'
import {
  getOverviewDataAdvanceAnalytics,
  getWorkItemsStatsAdvanceAnalytics,
  getWorkItemsStatsAdvanceAnalyticsStats,
  initializeWorkspaceAdvanceAnalyticsBase,
  projectChartAdvanceAnalyticsChart,
  workItemCompletionChartAdvanceAnalyticsChart
} from '@/server/analytics/advance'
import {
  getWorkItemsStatsProjectAdvanceAnalytics,
  getWorkItemsStatsProjectAdvanceAnalyticsStats,
  workItemCompletionChartProjectAdvanceAnalyticsChart
} from '@/server/analytics/project-analytics'
import { createdOnDays, issuesWhere, projectIssuesWhere } from '@/server/analytics/queries'
import { requireProjectRole, requireWorkspaceRole } from '@/server/common/permissions'
import type { Actor } from '@/types/auth/schema'
import type { LancityDb } from '@/types/database/schema'
import type { AdvanceAnalyticsQuery } from '@/types/reporting/analytics-schema'
import { EUserRole } from '@/types/permission/schema'

/** Page-only aggregates: authorize once, but retain the endpoints' distinct rolling and chart periods. */
export async function workspaceAnalyticsPage(
  db: LancityDb,
  actor: Actor,
  slug: string,
  tab: 'overview' | 'work-items',
  query: AdvanceAnalyticsQuery
) {
  const { workspaceId } = await requireWorkspaceRole(db, actor, slug, [EUserRole.ADMIN, EUserRole.MEMBER])
  const now = new Date()
  const counts = initializeWorkspaceAdvanceAnalyticsBase(db, actor, slug, workspaceId, 'analytics', query, now)
  const chart = initializeWorkspaceAdvanceAnalyticsBase(db, actor, slug, workspaceId, 'chart', query, now)
  if (tab === 'overview') {
    const [overview, projects] = await Promise.all([
      getOverviewDataAdvanceAnalytics(counts, Boolean(query.project_ids)),
      projectChartAdvanceAnalyticsChart(chart)
    ])
    return { tab, overview, projects } as const
  }
  const [workItems, stats, created, custom] = await Promise.all([
    getWorkItemsStatsAdvanceAnalytics(counts),
    getWorkItemsStatsAdvanceAnalyticsStats(chart),
    workItemCompletionChartAdvanceAnalyticsChart(chart),
    buildAnalyticsChart(
      db,
      issuesWhere(chart.scope, [createdOnDays('issues.created_at', chart.filters.chartPeriodRange)]),
      query.x_axis ?? 'PRIORITY',
      query.group_by
    )
  ])
  return { tab, counts: workItems, stats, created, custom } as const
}

export async function projectAnalyticsPage(
  db: LancityDb,
  actor: Actor,
  slug: string,
  projectId: number,
  query: AdvanceAnalyticsQuery
) {
  const { workspaceId } = await requireProjectRole(db, actor, slug, projectId, [EUserRole.ADMIN, EUserRole.MEMBER])
  const now = new Date()
  const counts = initializeWorkspaceAdvanceAnalyticsBase(db, actor, slug, workspaceId, 'analytics', query, now)
  const chart = initializeWorkspaceAdvanceAnalyticsBase(db, actor, slug, workspaceId, 'chart', query, now)
  const target = { projectId, cycleId: query.cycle_id, moduleId: query.module_id }
  const [workItems, stats, created, custom] = await Promise.all([
    getWorkItemsStatsProjectAdvanceAnalytics(counts, target),
    getWorkItemsStatsProjectAdvanceAnalyticsStats(chart, target),
    workItemCompletionChartProjectAdvanceAnalyticsChart(chart, target),
    buildAnalyticsChart(
      db,
      projectIssuesWhere(chart.scope, target, [
        sql`issues.project_id = ${projectId}`,
        createdOnDays('issues.created_at', chart.filters.chartPeriodRange)
      ]),
      query.x_axis ?? 'PRIORITY',
      query.group_by
    )
  ])
  return { counts: workItems, stats, created, custom }
}
