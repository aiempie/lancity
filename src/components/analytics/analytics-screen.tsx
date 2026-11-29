'use client'

import { useFormatter, useTranslations } from 'next-intl'
import type { ReactNode } from 'react'
import { OptionPicker } from '@/components/issue/pickers'
import { SelectField } from '@/components/ui/custom/select-field'
import { Link } from '@/components/ui/custom/link'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { MemberAvatar, ProjectLogo } from '@/components/workspace/logos'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { percent } from '@/lib/analytics/chart'
import { cn } from '@/lib/utils'
import {
  ANALYTICS_AXES,
  ANALYTICS_DURATIONS,
  ANALYTICS_TABS,
  ISSUE_PRIORITIES,
  STATE_GROUPS,
  type AnalyticsAxis,
  type AnalyticsFilters,
  type AnalyticsStatsRow,
  type AnalyticsTab,
  type ChartPoint,
  type WorkItemCounts
} from '@/types/issue/view-schema'

type Chart = { points: ChartPoint[]; groups: string[] }
type ProjectOption = { id: number; name: string; identifier: string; logoProps: unknown }

/** Plane's state group and priority colors; other groups take the palette in order. */
const KNOWN_COLORS: Record<string, string> = {
  backlog: '#a3a3a3',
  unstarted: '#3f76ff',
  started: '#f59e0b',
  completed: '#16a34a',
  cancelled: '#dc2626',
  urgent: '#ef4444',
  high: '#f97316',
  medium: '#eab308',
  low: '#3b82f6',
  none: '#a3a3a3'
}
const PALETTE = ['#3f76ff', '#16a34a', '#f59e0b', '#a855f7', '#ec4899', '#14b8a6', '#f97316', '#64748b']
const colorOf = (key: string, index: number) => KNOWN_COLORS[key] ?? PALETTE[index % PALETTE.length]

/** Workspace analytics (tabs and project filter) or a project's analytics (work items only). */
export function AnalyticsScreen({
  hrefFor,
  filters,
  tab,
  projects,
  overview,
  entities,
  workItems
}: {
  /** Where the same screen lives with other filters or tab, built from `linkto`. */
  hrefFor: { kind: 'workspace'; slug: string } | { kind: 'project'; slug: string; projectId: number }
  filters: AnalyticsFilters
  tab: AnalyticsTab
  /** Projects for the filter; absent on a project's page. */
  projects?: ProjectOption[]
  overview?: Record<'users' | 'admins' | 'members' | 'guests' | 'projects' | 'workItems' | 'cycles' | 'intake', number>
  entities?: ChartPoint[]
  workItems?: { counts: WorkItemCounts; stats: AnalyticsStatsRow[]; createdVsResolved: Chart; custom: Chart }
}) {
  const t = useTranslations('analytics')
  const router = useRouter()
  const href = (next: Partial<AnalyticsFilters>, nextTab: AnalyticsTab = tab) => {
    const merged = { ...filters, ...next }
    return hrefFor.kind === 'workspace'
      ? linkto.workspaceAnalytics(hrefFor.slug, nextTab, merged)
      : linkto.projectAnalytics(hrefFor.slug, hrefFor.projectId, merged)
  }
  const go = (next: Partial<AnalyticsFilters>) => router.push(href(next))
  const projectsLabel = filters.projectIds.length
    ? t('projectsSelected', { count: filters.projectIds.length })
    : t('allProjects')

  return (
    <div className='flex flex-col gap-6 p-4 md:p-6'>
      <div className='flex flex-wrap items-center gap-2'>
        {projects && (
          <nav aria-label={t('tabs')} className='mr-2 flex items-center gap-1'>
            {ANALYTICS_TABS.map(key => (
              <Link
                key={key}
                href={href({}, key)}
                aria-current={key === tab ? 'page' : undefined}
                className={cn(
                  'rounded-md px-2.5 py-1 text-sm',
                  key === tab ? 'bg-muted font-medium' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {t(`tab.${key}`)}
              </Link>
            ))}
          </nav>
        )}
        <div className='ml-auto flex flex-wrap items-center gap-2'>
          {projects && (
            <OptionPicker
              multiple
              appearance='chip'
              label={`${t('projects')}: ${projectsLabel}`}
              searchPlaceholder={t('searchProjects')}
              selected={filters.projectIds.map(String)}
              items={projects.map(project => ({
                value: String(project.id),
                label: project.name,
                icon: <ProjectLogo logoProps={project.logoProps} identifier={project.identifier} />,
                keywords: [project.identifier]
              }))}
              onChange={values => go({ projectIds: values.map(Number) })}
              trigger={projectsLabel}
            />
          )}
          <SelectField
            aria-label={t('duration')}
            className='w-44'
            value={filters.duration ?? 'all'}
            onValueChange={value => go({ duration: value === 'all' ? null : (value as AnalyticsFilters['duration']) })}
            items={[
              { value: 'all', label: t('durationAll') },
              ...ANALYTICS_DURATIONS.map(value => ({ value, label: t(`durations.${value}`) }))
            ]}
          />
        </div>
      </div>
      {tab === 'overview' && overview && (
        <>
          <InsightCards
            label={t('insights')}
            items={[
              { key: 'users', value: overview.users },
              { key: 'admins', value: overview.admins },
              { key: 'members', value: overview.members },
              { key: 'guests', value: overview.guests },
              { key: 'projects', value: overview.projects },
              { key: 'workItems', value: overview.workItems },
              { key: 'cycles', value: overview.cycles },
              { key: 'intake', value: overview.intake }
            ]}
          />
          {entities && (
            <Panel title={t('entitiesTitle')} description={t('entitiesDescription')}>
              <BarList
                points={entities.map(point => ({ ...point, name: t(`entity.${point.key as 'work_items'}`) }))}
                groups={[]}
                emptyLabel={t('noData')}
              />
            </Panel>
          )}
        </>
      )}
      {tab === 'work-items' && workItems && (
        <WorkItemsTab
          filters={filters}
          data={workItems}
          perProject={hrefFor.kind === 'workspace'}
          onAxes={(xAxis, groupBy) => go({ xAxis, groupBy })}
        />
      )}
    </div>
  )
}

function WorkItemsTab({
  filters,
  data,
  perProject,
  onAxes
}: {
  filters: AnalyticsFilters
  data: { counts: WorkItemCounts; stats: AnalyticsStatsRow[]; createdVsResolved: Chart; custom: Chart }
  perProject: boolean
  onAxes: (xAxis: AnalyticsAxis, groupBy: AnalyticsAxis | null) => void
}) {
  const t = useTranslations('analytics')
  const axisItems = ANALYTICS_AXES.map(value => ({ value, label: t(`axis.${value}`) }))
  return (
    <>
      <InsightCards
        label={t('insights')}
        items={[
          { key: 'total', value: data.counts.total },
          { key: 'started', value: data.counts.started },
          { key: 'backlog', value: data.counts.backlog },
          { key: 'unstarted', value: data.counts.unstarted },
          { key: 'completed', value: data.counts.completed }
        ]}
      />
      <Panel title={t('createdVsResolved')} description={t('createdVsResolvedDescription')}>
        <MonthlyColumns points={data.createdVsResolved.points} />
      </Panel>
      <Panel
        title={t('customized')}
        description={t('customizedDescription')}
        actions={
          <div className='flex flex-wrap items-center gap-2'>
            <SelectField
              aria-label={t('xAxis')}
              className='w-44'
              value={filters.xAxis}
              onValueChange={value =>
                onAxes(value as AnalyticsAxis, filters.groupBy === value ? null : filters.groupBy)
              }
              items={axisItems}
            />
            <SelectField
              aria-label={t('groupBy')}
              className='w-44'
              value={filters.groupBy ?? 'none'}
              onValueChange={value => onAxes(filters.xAxis, value === 'none' ? null : (value as AnalyticsAxis))}
              items={[
                { value: 'none', label: t('noGrouping') },
                ...axisItems.filter(item => item.value !== filters.xAxis)
              ]}
            />
          </div>
        }
      >
        <CustomChart chart={data.custom} xAxis={filters.xAxis} groupBy={filters.groupBy} />
      </Panel>
      <Panel title={perProject ? t('byProject') : t('byAssignee')}>
        <StatsTable rows={data.stats} perProject={perProject} />
      </Panel>
    </>
  )
}

function InsightCards({ label, items }: { label: string; items: { key: string; value: number }[] }) {
  const t = useTranslations('analytics.card')
  const format = useFormatter()
  return (
    <section aria-label={label}>
      <dl className='grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5'>
        {items.map(item => (
          <div key={item.key} className='rounded-lg border bg-card p-3'>
            <dt className='text-xs text-muted-foreground'>{t(item.key as 'total')}</dt>
            <dd className='text-2xl font-semibold tabular-nums'>{format.number(item.value)}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function Panel({
  title,
  description,
  actions,
  children
}: {
  title: string
  description?: string
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <section aria-label={title} className='rounded-lg border bg-card p-4'>
      <div className='mb-4 flex flex-wrap items-start justify-between gap-2'>
        <div>
          <h2 className='text-base font-semibold'>{title}</h2>
          {description && <p className='text-sm text-muted-foreground'>{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  )
}

/** Horizontal bars, stacked by group when there are groups; each row also states its numbers in text. */
function BarList({
  points,
  groups,
  groupLabel = key => key,
  emptyLabel
}: {
  points: ChartPoint[]
  groups: string[]
  groupLabel?: (key: string) => string
  emptyLabel: string
}) {
  const max = Math.max(1, ...points.map(point => point.count))
  if (points.every(point => point.count === 0)) return <p className='text-sm text-muted-foreground'>{emptyLabel}</p>
  return (
    <div className='space-y-3'>
      {groups.length > 0 && (
        <ul className='flex flex-wrap gap-3 text-xs text-muted-foreground'>
          {groups.map((group, index) => (
            <li key={group} className='flex items-center gap-1.5'>
              <span className='size-2.5 rounded-sm' style={{ background: colorOf(group, index) }} />
              {groupLabel(group)}
            </li>
          ))}
        </ul>
      )}
      <ul className='space-y-2'>
        {points.map(point => {
          const detail = groups
            .filter(group => point.groups[group])
            .map(group => `${groupLabel(group)}: ${point.groups[group]}`)
            .join(', ')
          return (
            <li key={point.key} className='grid grid-cols-[minmax(6rem,12rem)_1fr_3rem] items-center gap-3 text-sm'>
              <span className='truncate' title={point.name}>
                {point.name}
              </span>
              <span
                className='flex h-5 overflow-hidden rounded bg-muted'
                role='img'
                aria-label={detail ? `${point.name}: ${point.count} (${detail})` : `${point.name}: ${point.count}`}
              >
                {groups.length ? (
                  groups.map((group, index) => (
                    <span
                      key={group}
                      style={{ width: `${(point.groups[group] / max) * 100}%`, background: colorOf(group, index) }}
                    />
                  ))
                ) : (
                  <span className='bg-primary' style={{ width: `${(point.count / max) * 100}%` }} />
                )}
              </span>
              <span className='text-right tabular-nums'>{point.count}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** Created and resolved work items per month as paired columns. */
function MonthlyColumns({ points }: { points: ChartPoint[] }) {
  const t = useTranslations('analytics')
  const format = useFormatter()
  const created = (point: ChartPoint) => point.groups.created_issues ?? 0
  const resolved = (point: ChartPoint) => point.groups.completed_issues ?? 0
  const max = Math.max(1, ...points.flatMap(point => [created(point), resolved(point)]))
  if (points.every(point => !created(point) && !resolved(point)))
    return <p className='text-sm text-muted-foreground'>{t('noData')}</p>
  const series = [
    { key: 'created', label: t('created'), color: '#3f76ff', value: created },
    { key: 'resolved', label: t('resolved'), color: '#16a34a', value: resolved }
  ]
  return (
    <div className='space-y-3'>
      <ul className='flex gap-3 text-xs text-muted-foreground'>
        {series.map(item => (
          <li key={item.key} className='flex items-center gap-1.5'>
            <span className='size-2.5 rounded-sm' style={{ background: item.color }} />
            {item.label}
          </li>
        ))}
      </ul>
      <ol className='flex h-48 items-end gap-3 overflow-x-auto border-b pb-1'>
        {points.map(point => {
          const month = /^\d{4}-\d{2}/.test(point.key)
            ? format.dateTime(new Date(`${point.key.slice(0, 7)}-01T00:00:00`), { month: 'short', year: 'numeric' })
            : point.name
          return (
            <li
              key={point.key}
              aria-label={`${month}: ${t('created')} ${created(point)}, ${t('resolved')} ${resolved(point)}`}
              className='flex h-full min-w-14 flex-col items-center justify-end gap-1'
            >
              <span className='flex h-full items-end gap-1'>
                {series.map(item => (
                  <span
                    key={item.key}
                    title={`${item.label}: ${item.value(point)}`}
                    className='w-4 rounded-t'
                    style={{ height: `${(item.value(point) / max) * 100}%`, background: item.color }}
                  />
                ))}
              </span>
              <span className='text-xs whitespace-nowrap text-muted-foreground'>{month}</span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

/** The customized chart; keys of priority and state group axes are translated. */
function CustomChart({ chart, xAxis, groupBy }: { chart: Chart; xAxis: AnalyticsAxis; groupBy: AnalyticsAxis | null }) {
  const t = useTranslations('analytics')
  const ti = useTranslations('issue')
  const label = (axis: AnalyticsAxis | null, key: string, fallback: string) => {
    if (!key || key === 'None' || key === 'null') return t('none')
    if (axis === 'PRIORITY' && (ISSUE_PRIORITIES as readonly string[]).includes(key))
      return ti(`priority.${key as 'urgent'}`)
    if (axis === 'STATE_GROUPS' && (STATE_GROUPS as readonly string[]).includes(key))
      return ti(`stateGroup.${key as 'backlog'}`)
    return fallback || key
  }
  return (
    <BarList
      points={chart.points.map(point => ({ ...point, name: label(xAxis, point.key, point.name) }))}
      groups={chart.groups}
      groupLabel={key => label(groupBy, key, key)}
      emptyLabel={t('noData')}
    />
  )
}

const STAT_COLUMNS = ['backlog', 'unstarted', 'started', 'completed', 'cancelled'] as const

function StatsTable({ rows, perProject }: { rows: AnalyticsStatsRow[]; perProject: boolean }) {
  const t = useTranslations('analytics')
  const ti = useTranslations('issue')
  if (rows.length === 0) return <p className='text-sm text-muted-foreground'>{t('noData')}</p>
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{perProject ? t('project') : t('assignee')}</TableHead>
          {STAT_COLUMNS.map(column => (
            <TableHead key={column} className='text-right'>
              {ti(`stateGroup.${column}`)}
            </TableHead>
          ))}
          <TableHead className='text-right'>{t('completion')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(row => {
          const total = STAT_COLUMNS.reduce((sum, column) => sum + row[column], 0)
          return (
            <TableRow key={row.id ?? 'none'}>
              <TableCell>
                <span className='flex items-center gap-2'>
                  {!perProject && <MemberAvatar name={row.name || t('unassigned')} image={row.image} />}
                  {row.name || t('unassigned')}
                </span>
              </TableCell>
              {STAT_COLUMNS.map(column => (
                <TableCell key={column} className='text-right tabular-nums'>
                  {row[column]}
                </TableCell>
              ))}
              <TableCell className='text-right tabular-nums'>{percent(row.completed, total)}%</TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
