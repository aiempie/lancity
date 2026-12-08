'use client'

import { CaretRightIcon, HashIcon, StackIcon, UserIcon, UsersIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useCycleMetric } from '@/components/cycle/active-cycle'
import { useIssueView } from '@/components/issue/view-context'
import { useDayLabel } from '@/components/issue/pickers'
import { BreakdownTabs, BurndownChart, MetricSwitch, type BreakdownSelection } from '@/components/planning/progress'
import {
  PlanningSidebar,
  SidebarProperty as Property,
  todayIso,
  usePlanningSidebar
} from '@/components/planning/sidebar'
import { Badge } from '@/components/ui/badge'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { MemberAvatar } from '@/components/workspace/logos'
import type { CycleView, ProgressAnalytics } from '@/types/issue/view-schema'

/**
 * Cycle details sidebar on the cycle page: dates and status, lead and members, the work item (and point)
 * count, then the progress: burndown chart and the state, assignee and label breakdowns. A row of a breakdown
 * adds its value to the page's filters, or removes it.
 */
export function CycleSidebar({ cycle, analytics }: { cycle: CycleView; analytics: ProgressAnalytics }) {
  const t = useTranslations('planning')
  const tc = useTranslations('cycle')
  const tm = useTranslations('common')
  const ti = useTranslations('issue')
  const day = useDayLabel()
  const [state] = usePlanningSidebar('cycle')
  const { options, settings, updateSettings } = useIssueView()
  const [metric, setMetric] = useCycleMetric(cycle.id, analytics.points !== null)
  if (state === 'closed') return null

  const stats = (metric === 'points' && analytics.points) || analytics.issues
  const lead = options.members.find(member => member.id === cycle.ownedById)
  const members = cycle.assigneeIds
    .map(id => options.members.find(member => member.id === id))
    .filter(member => member !== undefined)
  const completed = cycle.status === 'COMPLETED'
  const { startDate, endDate } = cycle
  const hasDates = Boolean(startDate && endDate)
  // Draw the chart once the cycle has started and its dates are in order.
  const datesValid = Boolean(startDate && endDate && startDate <= todayIso() && endDate >= startDate)
  const selection: BreakdownSelection = {
    assignees: settings.filters.assignees ?? [],
    labels: settings.filters.labels ?? [],
    state_group: settings.filters.state_group ?? []
  }
  const toggle = (key: keyof BreakdownSelection, value: string) => {
    const current = selection[key]
    const next = current.includes(value) ? current.filter(item => item !== value) : [...current, value]
    updateSettings({ filters: { [key]: next.length ? next : null } })
  }
  const count = (done: number, total: number) => (total === 0 ? t('workItemCount', { count: 0 }) : `${done}/${total}`)

  return (
    <PlanningSidebar label={t('details')}>
      <div className='flex flex-col gap-3 pb-6'>
        <h2 className='text-base font-semibold break-words'>{cycle.name}</h2>
        <div className='flex flex-wrap items-center gap-2 text-xs'>
          <span className='rounded-md border px-2 py-0.5 text-muted-foreground'>
            {startDate && endDate ? `${day(startDate, true)} – ${day(endDate, true)}` : tc('noDates')}
          </span>
          <Badge variant='secondary' className='rounded-md px-1.5'>
            {tc(`status.${cycle.status}`)}
          </Badge>
        </div>
        {cycle.description.trim() && (
          <p className='text-sm whitespace-pre-wrap text-muted-foreground'>{cycle.description}</p>
        )}
      </div>
      <section className='border-t py-6'>
        <h3 className='mb-2 text-sm font-medium'>{t('properties')}</h3>
        <Property icon={<UserIcon />} label={t('lead')}>
          {lead ? (
            <>
              <MemberAvatar name={lead.name} image={lead.image} />
              <span className='truncate'>{lead.name}</span>
            </>
          ) : (
            <span className='text-muted-foreground'>{tm('none')}</span>
          )}
        </Property>
        <Property icon={<UsersIcon />} label={t('members')}>
          {members.length ? (
            <span className='flex -space-x-1'>
              {members.slice(0, 2).map(member => (
                <MemberAvatar key={member.id} name={member.name} image={member.image} />
              ))}
              {members.length > 2 && <span className='pl-2 text-muted-foreground'>+{members.length - 2}</span>}
            </span>
          ) : (
            <span className='text-muted-foreground'>{ti('noAssignee')}</span>
          )}
        </Property>
        <Property icon={<StackIcon />} label={t('workItems')}>
          {count(analytics.issues.groups.completed, analytics.issues.total)}
        </Property>
        {analytics.points && !completed && (
          <Property icon={<HashIcon />} label={t('points')}>
            {count(analytics.points.groups.completed, analytics.points.total)}
          </Property>
        )}
      </section>
      <Collapsible defaultOpen className='border-t py-6'>
        <CollapsibleTrigger className='group flex w-full items-center justify-between gap-2 rounded text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring/50'>
          {t('progress')}
          <CaretRightIcon className='size-3.5 text-muted-foreground transition-transform group-data-[panel-open]:rotate-90' />
        </CollapsibleTrigger>
        <CollapsibleContent>
          {hasDates ? (
            <div className='divide-y'>
              {datesValid && (
                <div className='space-y-3 py-4'>
                  {analytics.points && <MetricSwitch value={metric} onChange={setMetric} />}
                  <BurndownChart chart={stats.chart} total={stats.total} metric={metric} />
                </div>
              )}
              <div className='py-4'>
                <BreakdownTabs
                  stats={stats}
                  tabs={['states', 'assignees', 'labels']}
                  storageKey={`lancity:cycle-analytics-tab:${cycle.id}`}
                  selected={selection}
                  onToggle={toggle}
                />
              </div>
            </div>
          ) : (
            <p className='my-2 rounded-md bg-muted px-2 py-2 text-xs text-muted-foreground'>{t('noData')}</p>
          )}
        </CollapsibleContent>
      </Collapsible>
    </PlanningSidebar>
  )
}
