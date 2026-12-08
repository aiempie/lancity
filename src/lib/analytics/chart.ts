import {
  ANALYTICS_AXES,
  ANALYTICS_DURATIONS,
  type AnalyticsAxis,
  type AnalyticsDuration,
  type AnalyticsFilters,
  type ChartPoint
} from '@/types/issue/view-schema'

type RawChart = { data?: Record<string, unknown>[]; schema?: Record<string, string> } | Record<string, unknown>[]

/** Upstream chart responses (`{ data, schema }` or a plain list) as points with their group counts. */
export function toChartPoints(raw: RawChart): { points: ChartPoint[]; groups: string[] } {
  const rows = Array.isArray(raw) ? raw : (raw.data ?? [])
  const groups = Array.isArray(raw) ? [] : Object.keys(raw.schema ?? {})
  return {
    groups,
    points: rows.map(row => ({
      key: row.key === null || row.key === undefined ? '' : String(row.key),
      name: row.name === null || row.name === undefined ? '' : String(row.name),
      count: Number(row.count ?? 0),
      groups: Object.fromEntries(groups.map(group => [group, Number(row[group] ?? 0)]))
    }))
  }
}

/** Percentage of `value` in `total`, rounded, 0 for an empty total. */
export const percent = (value: number, total: number) => (total > 0 ? Math.round((value / total) * 100) : 0)

/** Analytics filters from the query string; unknown values are dropped. */
export function parseAnalyticsFilters(query: Record<string, string | string[] | undefined>): AnalyticsFilters {
  const first = (key: string) => {
    const value = query[key]
    return Array.isArray(value) ? value[0] : value
  }
  const axis = (value: string | undefined) =>
    (ANALYTICS_AXES as readonly string[]).includes(value ?? '') ? (value as AnalyticsAxis) : null
  const duration = first('duration')
  const xAxis = axis(first('x_axis')) ?? 'PRIORITY'
  const groupBy = axis(first('group_by'))
  return {
    projectIds: [
      ...new Set(
        (first('project_ids') ?? '')
          .split(',')
          .map(Number)
          .filter(id => Number.isSafeInteger(id) && id > 0)
      )
    ],
    duration: (ANALYTICS_DURATIONS as readonly string[]).includes(duration ?? '')
      ? (duration as AnalyticsDuration)
      : null,
    xAxis,
    groupBy: groupBy === xAxis ? null : groupBy
  }
}

/** Query string for analytics filters; defaults are left out. */
export function analyticsSearch(filters: Partial<AnalyticsFilters>) {
  const query = new URLSearchParams()
  if (filters.projectIds?.length) query.set('project_ids', filters.projectIds.join(','))
  if (filters.duration) query.set('duration', filters.duration)
  if (filters.xAxis && filters.xAxis !== 'PRIORITY') query.set('x_axis', filters.xAxis)
  if (filters.groupBy) query.set('group_by', filters.groupBy)
  const search = query.toString()
  return search ? `?${search}` : ''
}

const DURATION_DAYS: Record<AnalyticsDuration, number> = {
  yesterday: 1,
  last_7_days: 7,
  last_30_days: 30,
  last_3_months: 90
}

/**
 * Months (`YYYY-MM-01` keys) of the created vs resolved chart that overlap the duration. The service follows
 * Upstream and returns no counts when it is given a duration, so the chart is read for all months and cut here.
 */
export function monthsInDuration(points: ChartPoint[], duration: AnalyticsDuration | null, now = new Date()) {
  if (!duration) return points
  const from = new Date(now.getTime() - DURATION_DAYS[duration] * 86_400_000)
  const first = `${from.getUTCFullYear()}-${String(from.getUTCMonth() + 1).padStart(2, '0')}-01`
  return points.filter(point => point.key >= first)
}
