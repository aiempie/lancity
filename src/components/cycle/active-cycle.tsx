'use client'

import { CalendarCheckIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'
import { PriorityIcon, StateGroupIcon } from '@/components/issue/icons'
import { useDayLabel } from '@/components/issue/pickers'
import {
  AssigneeTitle,
  BurndownChart,
  LabelTitle,
  MetricSwitch,
  PROGRESS_COLORS,
  ProgressStatRow,
  SegmentedProgress,
  type ProgressMetric
} from '@/components/planning/progress'
import { Link } from '@/components/ui/custom/link'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { useStoredChoice } from '@/hooks/use-stored-choice'
import { saveIssueViewAction } from '@/server/web/actions/issue'
import {
  ISSUE_FILTER_KEYS,
  type CycleView,
  type IssueFilterKey,
  type IssueRow,
  type ProgressAnalytics,
  type ProgressBreakdownRow,
  type StateOption
} from '@/types/issue/view-schema'

type Scope = { slug: string; projectId: number }

/** Data for the active cycle cards, loaded by the cycle list page. */
export type ActiveCycleData = {
  cycle: CycleView
  analytics: ProgressAnalytics
  priorityIssues: IssueRow[]
  states: StateOption[]
  identifier: string
}

const METRICS = ['issues', 'points'] as const
const STATS_TABS = ['priority', 'assignees', 'labels'] as const
type StatsTab = (typeof STATS_TABS)[number]
/** Group order for the progress card: done, in flight, not started, backlog. */
const PROGRESS_GROUPS = ['completed', 'started', 'unstarted', 'backlog'] as const

/** The metric of a cycle's burndown, shared by the active cycle card and the cycle sidebar. */
export function useCycleMetric(cycleId: number, hasPoints: boolean): [ProgressMetric, (value: ProgressMetric) => void] {
  const [metric, setMetric] = useStoredChoice<ProgressMetric>(`lancity:cycle-metric:${cycleId}`, 'issues', METRICS)
  return [hasPoints ? metric : 'issues', setMetric]
}

/**
 * Open the cycle's work items with only the given filters: the user's filters of the cycle are replaced
 * and the cycle page opens (with a work item in the peek when given).
 */
function useOpenFiltered(scope: Scope, cycleId: number, canSave: boolean) {
  const router = useRouter()
  const { pending, run } = useServerAction()
  const href = linkto.projectCycle(scope.slug, scope.projectId, cycleId)
  const open = (filters: Partial<Record<IssueFilterKey, string[]>>, peekId?: number) => {
    const target = peekId ? `${href}?peekId=${peekId}` : href
    // Guests cannot save display settings; they only open the cycle.
    if (!canSave) return router.push(target)
    run(
      () =>
        saveIssueViewAction(
          scope,
          { filters: Object.fromEntries(ISSUE_FILTER_KEYS.map(key => [key, filters[key] ?? null])) },
          { kind: 'cycle', id: cycleId }
        ),
      () => router.push(target)
    )
  }
  return { pending, open }
}

/** Active cycle cards: progress, work item burndown and the priority, assignee and label stats. */
export function ActiveCycleCards({ scope, data, canEdit }: { scope: Scope; data: ActiveCycleData; canEdit: boolean }) {
  return (
    <div className='grid grid-cols-1 gap-3 lg:grid-cols-2 xl:grid-cols-3'>
      <ProgressCard scope={scope} data={data} canEdit={canEdit} />
      <BurndownCard scope={scope} data={data} />
      <StatsCard scope={scope} data={data} canEdit={canEdit} />
    </div>
  )
}

function Card({ title, actions, children }: { title: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className='flex min-h-68 flex-col gap-4 rounded-lg border bg-card px-3.5 py-4'>
      <div className='flex items-center justify-between gap-3'>
        <h3 className='text-sm font-semibold text-muted-foreground'>{title}</h3>
        {actions}
      </div>
      {children}
    </section>
  )
}

function Empty({ children }: { children: ReactNode }) {
  return <p className='m-auto max-w-64 text-center text-xs text-muted-foreground'>{children}</p>
}

function ProgressCard({ scope, data, canEdit }: { scope: Scope; data: ActiveCycleData; canEdit: boolean }) {
  const t = useTranslations('planning')
  const ti = useTranslations('issue')
  const { pending, open } = useOpenFiltered(scope, data.cycle.id, canEdit)
  const { total, groups } = data.analytics.issues
  // Cancelled work items count as closed and are excluded from the scope.
  const closed = groups.completed + groups.cancelled
  return (
    <Card
      title={t('progress')}
      actions={
        total > 0 && (
          <span className='text-xs text-muted-foreground'>
            {t('closed', { closed, total: total - groups.cancelled })}
          </span>
        )
      }
    >
      {total > 0 ? (
        <>
          <SegmentedProgress groups={groups} className='h-2' />
          <ul className='space-y-3'>
            {PROGRESS_GROUPS.filter(group => groups[group] > 0).map(group => (
              <li key={group}>
                <button
                  type='button'
                  disabled={pending}
                  onClick={() => open({ state_group: [group] })}
                  className='flex w-full items-center justify-between gap-2 rounded text-left text-xs outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 disabled:no-underline'
                >
                  <span className='flex items-center gap-1.5'>
                    <span className='size-3 rounded-full' style={{ background: PROGRESS_COLORS[group] }} />
                    <span className='font-medium text-muted-foreground'>{ti(`stateGroup.${group}`)}</span>
                  </span>
                  <span className='text-muted-foreground'>{t('workItemCount', { count: groups[group] })}</span>
                </button>
              </li>
            ))}
          </ul>
          {groups.cancelled > 0 && (
            <p className='text-xs text-muted-foreground'>{t('cancelledExcluded', { count: groups.cancelled })}</p>
          )}
        </>
      ) : (
        <Empty>{t('emptyProgress')}</Empty>
      )}
    </Card>
  )
}

function BurndownCard({ scope, data }: { scope: Scope; data: ActiveCycleData }) {
  const t = useTranslations('planning')
  const [metric, setMetric] = useCycleMetric(data.cycle.id, data.analytics.points !== null)
  const stats = (metric === 'points' && data.analytics.points) || data.analytics.issues
  const pending = stats.groups.backlog + stats.groups.unstarted + stats.groups.started
  const href = linkto.projectCycle(scope.slug, scope.projectId, data.cycle.id)
  return (
    <Card
      title={
        <Link href={href} className='hover:underline'>
          {t('burndown')}
        </Link>
      }
      actions={data.analytics.points && <MetricSwitch value={metric} onChange={setMetric} />}
    >
      {data.analytics.issues.total > 0 ? (
        <div className='space-y-1'>
          <p className='text-right text-xs text-muted-foreground'>
            {t(metric === 'points' ? 'pendingPoints' : 'pendingIssues', { count: pending })}
          </p>
          <BurndownChart chart={stats.chart} total={stats.total} metric={metric} />
        </div>
      ) : (
        <Empty>{t('emptyChart')}</Empty>
      )}
    </Card>
  )
}

function StatsCard({ scope, data, canEdit }: { scope: Scope; data: ActiveCycleData; canEdit: boolean }) {
  const t = useTranslations('planning')
  const day = useDayLabel()
  const [tab, setTab] = useStoredChoice<StatsTab>('lancity:active-cycle-tab', 'assignees', STATS_TABS)
  const { pending, open } = useOpenFiltered(scope, data.cycle.id, canEdit)
  const { assignees, labels } = data.analytics.issues
  const stateOf = new Map(data.states.map(state => [state.id, state]))
  return (
    <section className='col-span-1 flex min-h-68 flex-col gap-4 overflow-hidden rounded-lg border bg-card p-4 lg:col-span-2 xl:col-span-1'>
      <Tabs value={tab} onValueChange={value => setTab(value as StatsTab)} className='min-h-0 flex-1'>
        <TabsList className='w-full'>
          <TabsTrigger value='priority'>{t('priorityWorkItems')}</TabsTrigger>
          <TabsTrigger value='assignees'>{t('tabs.assignees')}</TabsTrigger>
          <TabsTrigger value='labels'>{t('tabs.labels')}</TabsTrigger>
        </TabsList>
        <TabsContent value='priority' className='flex h-52 flex-col gap-1 overflow-y-auto'>
          {data.priorityIssues.length ? (
            data.priorityIssues.map(issue => {
              const state = issue.stateId === null ? undefined : stateOf.get(issue.stateId)
              return (
                <button
                  key={issue.id}
                  type='button'
                  disabled={pending}
                  onClick={() => open({ priority: ['urgent', 'high'] }, issue.id)}
                  className='flex w-full items-center gap-2 rounded-md p-1 text-left text-xs outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50'
                >
                  <span className='shrink-0 text-muted-foreground'>{`${data.identifier}-${issue.sequenceId}`}</span>
                  <span className='min-w-0 flex-1 truncate' title={issue.name}>
                    {issue.name}
                  </span>
                  <PriorityIcon priority={issue.priority} />
                  {state && (
                    <span className='flex max-w-24 shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5'>
                      <StateGroupIcon group={state.group} color={state.color} />
                      <span className='truncate'>{state.name}</span>
                    </span>
                  )}
                  {issue.targetDate && (
                    <span
                      className='flex shrink-0 items-center gap-1 rounded bg-muted px-1.5 py-0.5'
                      title={day(issue.targetDate, true)}
                    >
                      <CalendarCheckIcon className='size-3' />
                      {day(issue.targetDate)}
                    </span>
                  )}
                </button>
              )
            })
          ) : (
            <Empty>{t('emptyPriority')}</Empty>
          )}
        </TabsContent>
        <TabsContent value='assignees' className='flex h-52 flex-col gap-1 overflow-y-auto'>
          {assignees.length ? (
            <StatsRows
              rows={assignees}
              kind='assignees'
              onOpen={pending ? undefined : id => open({ assignees: [id] })}
            />
          ) : (
            <Empty>{t('emptyAssignees')}</Empty>
          )}
        </TabsContent>
        <TabsContent value='labels' className='flex h-52 flex-col gap-1 overflow-y-auto'>
          {labels.length ? (
            <StatsRows rows={labels} kind='labels' onOpen={pending ? undefined : id => open({ labels: [id] })} />
          ) : (
            <Empty>{t('emptyLabels')}</Empty>
          )}
        </TabsContent>
      </Tabs>
    </section>
  )
}

function StatsRows({
  rows,
  kind,
  onOpen
}: {
  rows: ProgressBreakdownRow[]
  kind: 'assignees' | 'labels'
  onOpen?: (id: string) => void
}) {
  return (
    <>
      {rows.map((row, index) => (
        <ProgressStatRow
          key={row.id ?? `none-${index}`}
          title={kind === 'assignees' ? <AssigneeTitle row={row} /> : <LabelTitle row={row} />}
          completed={row.completed}
          total={row.total}
          onClick={row.id !== null && onOpen ? () => onOpen(String(row.id)) : undefined}
        />
      ))}
    </>
  )
}
