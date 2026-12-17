import { describe, expect, test } from 'vitest'
import type { AnalyticsFilters } from '@/types/issue/view-schema'
import { analyticsSearch, parseAnalyticsFilters, percent, toChartPoints } from '@/lib/analytics/chart'

describe('analytics chart data', () => {
  test('reads grouped charts with their schema', () => {
    const { points, groups } = toChartPoints({
      data: [{ key: 'high', name: 'high', count: 2, backlog: 1, started: 1 }],
      schema: { backlog: 'backlog', started: 'started' }
    })
    expect(groups).toEqual(['backlog', 'started'])
    expect(points).toEqual([{ key: 'high', name: 'high', count: 2, groups: { backlog: 1, started: 1 } }])
  })
  test('reads plain lists and null keys', () => {
    const { points, groups } = toChartPoints([{ key: null, name: null, count: 3 }])
    expect(groups).toEqual([])
    expect(points[0]).toEqual({ key: '', name: '', count: 3, groups: {} })
  })
  test('percent', () => {
    expect(percent(1, 3)).toBe(33)
    expect(percent(1, 0)).toBe(0)
  })
})
describe('analytics filters', () => {
  test('parses known values and drops the rest', () => {
    expect(
      parseAnalyticsFilters({
        project_ids: '3,x,3,-1,5',
        duration: 'last_7_days',
        x_axis: 'LABELS',
        group_by: 'LABELS'
      })
    ).toEqual({ projectIds: [3, 5], duration: 'last_7_days', xAxis: 'LABELS', groupBy: null })
    expect(parseAnalyticsFilters({ duration: 'forever', x_axis: 'NOPE' })).toEqual({
      projectIds: [],
      duration: null,
      xAxis: 'PRIORITY',
      groupBy: null
    })
  })
  test('round trips through the query string', () => {
    const filters: AnalyticsFilters = {
      projectIds: [1, 2],
      duration: 'last_30_days',
      xAxis: 'STATES',
      groupBy: 'PRIORITY'
    }
    const search = analyticsSearch(filters)
    expect(parseAnalyticsFilters(Object.fromEntries(new URLSearchParams(search)))).toEqual(filters)
    expect(analyticsSearch({ xAxis: 'PRIORITY' })).toBe('')
  })
})
