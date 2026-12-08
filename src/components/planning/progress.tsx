'use client'

import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'
import { StateGroupIcon } from '@/components/issue/icons'
import { useDayLabel } from '@/components/issue/pickers'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { MemberAvatar } from '@/components/workspace/logos'
import { useStoredChoice } from '@/hooks/use-stored-choice'
import { cn } from '@/lib/utils'
import { STATE_GROUPS, type ProgressBreakdownRow, type ProgressStats, type StateGroup } from '@/types/issue/view-schema'

/** Colours of the state groups in progress bars and dots. */
export const PROGRESS_COLORS: Record<StateGroup, string> = {
  backlog: '#A3A3A3',
  unstarted: '#60646C',
  started: '#F59E0B',
  completed: '#16A34A',
  cancelled: '#9AA4BC'
}

export type ProgressMetric = 'issues' | 'points'

/** Single progress stat row: a title with "x% of total", clickable when it filters the work items. */
export function ProgressStatRow({
  title,
  completed,
  total,
  onClick,
  selected = false
}: {
  title: ReactNode
  completed: number
  total: number
  onClick?: () => void
  selected?: boolean
}) {
  const t = useTranslations('planning')
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0
  const body = (
    <>
      <span className='min-w-0 flex-1 truncate'>{title}</span>
      <span className='shrink-0 px-2 whitespace-nowrap text-muted-foreground tabular-nums'>
        {t('ofTotal', { percent, total })}
      </span>
    </>
  )
  const className = cn('flex w-full items-center gap-4 rounded-md p-1 text-left text-xs', selected && 'bg-muted')
  if (!onClick) return <div className={className}>{body}</div>
  return (
    <button
      type='button'
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        className,
        'outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-70'
      )}
    >
      {body}
    </button>
  )
}

/** Segmented progress bar: one segment per state group, sized by its share. */
export function SegmentedProgress({
  groups,
  order = ['completed', 'started', 'unstarted', 'backlog'],
  className
}: {
  groups: Record<StateGroup, number>
  order?: StateGroup[]
  className?: string
}) {
  const t = useTranslations('issue')
  const parts = order.filter(group => groups[group] > 0)
  return (
    <div
      role='img'
      aria-label={order.map(group => `${t(`stateGroup.${group}`)}: ${groups[group]}`).join(', ')}
      className={cn('flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full bg-muted', className)}
    >
      {parts.map(group => (
        <span key={group} className='h-full' style={{ flexGrow: groups[group], background: PROGRESS_COLORS[group] }} />
      ))}
    </div>
  )
}

export function AssigneeTitle({ row }: { row: ProgressBreakdownRow }) {
  const t = useTranslations('issue')
  const name = row.id === null ? t('noAssignee') : (row.name ?? t('unknownMember'))
  return (
    <span className='flex min-w-0 items-center gap-2'>
      <MemberAvatar name={row.id === null ? '?' : name} image={row.image} />
      <span className='truncate'>{name}</span>
    </span>
  )
}

export function LabelTitle({ row }: { row: ProgressBreakdownRow }) {
  const t = useTranslations('issue')
  return (
    <span className='flex min-w-0 items-center gap-2'>
      <span className='size-3 shrink-0 rounded-full' style={{ background: row.color ?? 'transparent' }} />
      <span className='truncate'>{row.name ?? t('noLabel')}</span>
    </span>
  )
}

export type BreakdownTab = 'states' | 'assignees' | 'labels'
export type BreakdownSelection = { assignees: string[]; labels: string[]; state_group: string[] }

/**
 * Progress stats tabs: the share of each state group, assignee and label. With `onToggle`, a row adds or
 * removes its value from the page's work item filter; rows without an id ("No assignee", "No label") never filter.
 */
export function BreakdownTabs({
  stats,
  tabs,
  storageKey,
  selected,
  onToggle,
  emptyAssignees,
  emptyLabels
}: {
  stats: ProgressStats
  tabs: readonly BreakdownTab[]
  /** Storage key that remembers the open tab. */
  storageKey: string
  selected?: BreakdownSelection
  onToggle?: (key: keyof BreakdownSelection, value: string) => void
  emptyAssignees?: string
  emptyLabels?: string
}) {
  const t = useTranslations('planning')
  const ti = useTranslations('issue')
  const [tab, setTab] = useStoredChoice<BreakdownTab>(
    storageKey,
    tabs.includes('assignees') ? 'assignees' : tabs[0],
    tabs
  )
  const toggle = (key: keyof BreakdownSelection, value: string) => (onToggle ? () => onToggle(key, value) : undefined)
  return (
    <Tabs value={tab} onValueChange={value => setTab(value as BreakdownTab)}>
      <TabsList className='w-full'>
        {tabs.map(value => (
          <TabsTrigger key={value} value={value}>
            {t(`tabs.${value}`)}
          </TabsTrigger>
        ))}
      </TabsList>
      {tabs.includes('states') && (
        <TabsContent value='states' className='space-y-0.5 py-2'>
          {STATE_GROUPS.map(group => (
            <ProgressStatRow
              key={group}
              title={
                <span className='flex items-center gap-2'>
                  <StateGroupIcon group={group} color={PROGRESS_COLORS[group]} />
                  {ti(`stateGroup.${group}`)}
                </span>
              }
              completed={stats.groups[group]}
              total={stats.total}
              onClick={toggle('state_group', group)}
              selected={selected?.state_group.includes(group)}
            />
          ))}
        </TabsContent>
      )}
      <TabsContent value='assignees' className='space-y-0.5 py-2'>
        {stats.assignees.length ? (
          stats.assignees.map((row, index) => (
            <ProgressStatRow
              key={row.id ?? `none-${index}`}
              title={<AssigneeTitle row={row} />}
              completed={row.completed}
              total={row.total}
              onClick={row.id === null ? undefined : toggle('assignees', String(row.id))}
              selected={row.id !== null && selected?.assignees.includes(String(row.id))}
            />
          ))
        ) : (
          <p className='p-2 text-xs text-muted-foreground'>{emptyAssignees ?? ti('noAssignee')}</p>
        )}
      </TabsContent>
      <TabsContent value='labels' className='space-y-0.5 py-2'>
        {stats.labels.length ? (
          stats.labels.map((row, index) => (
            <ProgressStatRow
              key={row.id ?? `none-${index}`}
              title={<LabelTitle row={row} />}
              completed={row.completed}
              total={row.total}
              onClick={row.id === null ? undefined : toggle('labels', String(row.id))}
              selected={row.id !== null && selected?.labels.includes(String(row.id))}
            />
          ))
        ) : (
          <p className='p-2 text-xs text-muted-foreground'>{emptyLabels ?? ti('noLabel')}</p>
        )}
      </TabsContent>
    </Tabs>
  )
}

/** Metric switch of the progress chart: work items, or estimate points when the project uses them. */
export function MetricSwitch({
  value,
  onChange,
  className
}: {
  value: ProgressMetric
  onChange: (value: ProgressMetric) => void
  className?: string
}) {
  const t = useTranslations('planning')
  return (
    <Tabs value={value} onValueChange={next => onChange(next as ProgressMetric)} className={className}>
      <TabsList aria-label={t('metric')}>
        <TabsTrigger value='issues'>{t('workItems')}</TabsTrigger>
        <TabsTrigger value='points'>{t('points')}</TabsTrigger>
      </TabsList>
    </Tabs>
  )
}

// Close to the width of a card or the sidebar, so the 10px labels keep their size.
const W = 360
const H = 200
const PAD = { top: 10, right: 8, bottom: 24, left: 28 }

/**
 * Progress burndown chart: what remains each day of the cycle (current) against a straight line from the scope to
 * zero (ideal, `total × (1 − i / (days − 1))`). Days after today have no value and the current line stops there.
 */
export function BurndownChart({
  chart,
  total,
  metric,
  className
}: {
  chart: Record<string, number | null>
  total: number
  metric: ProgressMetric
  className?: string
}) {
  const t = useTranslations('planning')
  const day = useDayLabel()
  const days = Object.keys(chart).sort()
  if (!days.length) return <p className='text-xs text-muted-foreground'>{t('noData')}</p>
  const ideal = days.map((_, index) => (days.length > 1 ? total * (1 - index / (days.length - 1)) : total))
  const values = days.map(key => chart[key])
  const max = Math.max(1, total, ...values.map(value => value ?? 0))
  const x = (index: number) =>
    PAD.left +
    (days.length > 1 ? (index / (days.length - 1)) * (W - PAD.left - PAD.right) : (W - PAD.left - PAD.right) / 2)
  const y = (value: number) => PAD.top + (1 - value / max) * (H - PAD.top - PAD.bottom)
  const known = values.flatMap((value, index) => (value === null ? [] : [{ index, value }]))
  const currentPath = known.map((point, i) => `${i ? 'L' : 'M'}${x(point.index)},${y(point.value)}`).join(' ')
  const first = known.at(0)
  const today = known.at(-1)
  const areaPath = first && today ? `${currentPath} L${x(today.index)},${y(0)} L${x(first.index)},${y(0)} Z` : ''
  const idealPath = ideal.map((value, index) => `${index ? 'L' : 'M'}${x(index)},${y(value)}`).join(' ')
  const ticks = Array.from(new Set([0, Math.round(max / 2), Math.round(max)]))
  // At most about five date labels, the first and the last day always; none crowding the last one.
  const step = Math.max(1, Math.ceil(days.length / 5))
  const last = days.length - 1
  const labelled = days.flatMap((_, index) =>
    index === last || (index % step === 0 && last - index >= step) ? [index] : []
  )
  const currentLabel = t(metric === 'points' ? 'currentPoints' : 'currentIssues')
  const idealLabel = t(metric === 'points' ? 'idealPoints' : 'idealIssues')
  return (
    <figure className={cn('space-y-2', className)}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role='img'
        aria-label={
          today
            ? t(metric === 'points' ? 'chartSummaryPoints' : 'chartSummaryIssues', {
                remaining: today.value,
                total,
                day: day(days[today.index])
              })
            : t('chartLabel')
        }
        className='h-auto w-full text-muted-foreground'
      >
        {ticks.map(tick => (
          <g key={tick}>
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={y(tick)}
              y2={y(tick)}
              stroke='currentColor'
              strokeOpacity={0.2}
            />
            <text x={PAD.left - 6} y={y(tick)} dy='0.32em' textAnchor='end' fontSize={10} fill='currentColor'>
              {tick}
            </text>
          </g>
        ))}
        {labelled.map(index => (
          <text
            key={days[index]}
            x={x(index)}
            y={H - 8}
            textAnchor={index === 0 ? 'start' : index === days.length - 1 ? 'end' : 'middle'}
            fontSize={10}
            fill='currentColor'
          >
            {day(days[index])}
          </text>
        ))}
        {areaPath && <path d={areaPath} fill='#3F76FF33' />}
        <path d={idealPath} fill='none' stroke='#A9BBD0' strokeWidth={1.5} strokeDasharray='6 3' />
        {currentPath && <path d={currentPath} fill='none' stroke='#3F76FF' strokeWidth={2} />}
        {known.map(point => (
          <circle key={point.index} cx={x(point.index)} cy={y(point.value)} r={2.5} fill='#3F76FF'>
            <title>{`${day(days[point.index], true)}: ${point.value}`}</title>
          </circle>
        ))}
      </svg>
      <figcaption className='flex justify-center gap-4 text-xs text-muted-foreground'>
        <span className='flex items-center gap-1.5'>
          <span className='h-0.5 w-4 rounded bg-[#3F76FF]' />
          {currentLabel}
        </span>
        <span className='flex items-center gap-1.5'>
          <span className='w-4 border-t-2 border-dashed border-[#A9BBD0]' />
          {idealLabel}
        </span>
      </figcaption>
    </figure>
  )
}
