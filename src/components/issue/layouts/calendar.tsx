'use client'

import { draggable, dropTargetForElements, monitorForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter'
import { CaretLeftIcon, CaretRightIcon, PlusIcon } from '@phosphor-icons/react'
import {
  addMonths,
  addWeeks,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  isSameMonth,
  startOfMonth,
  startOfWeek
} from 'date-fns'
import { useFormatter, useTranslations } from 'next-intl'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'
import type { IssueRow } from '@/types/issue/view-schema'
import { StateGroupIcon } from '../icons'
import { toDay } from '../pickers'
import { useIssueView } from '../view-context'
import { usePeekOnClick, PeekLink } from './dnd'

type ChipData = { type: 'calendar-issue'; issueId: number }
type DayData = { type: 'calendar-day'; day: string }

/** Calendar layout: work items on their due date, a month or week at a time. Drag a chip to change the due date. */
export function CalendarLayout() {
  const t = useTranslations('issue')
  const format = useFormatter()
  const { visible, issues, settings, updateSettings, updateIssue, canEdit } = useIssueView()
  const mode = settings.displayFilters.calendar.layout
  const [anchor, setAnchor] = useState(() => new Date())
  const today = toDay(new Date())
  const start = mode === 'month' ? startOfWeek(startOfMonth(anchor)) : startOfWeek(anchor)
  const end = mode === 'month' ? endOfWeek(endOfMonth(anchor)) : endOfWeek(anchor)
  const days = eachDayOfInterval({ start, end })
  const byDay = new Map<string, IssueRow[]>()
  for (const issue of visible)
    if (issue.targetDate) byDay.set(issue.targetDate, [...(byDay.get(issue.targetDate) ?? []), issue])
  const latest = useRef(issues)
  useEffect(() => {
    latest.current = issues
  })

  useEffect(() => {
    if (!canEdit) return
    return monitorForElements({
      canMonitor: ({ source }) => source.data.type === 'calendar-issue',
      onDrop({ source, location }) {
        const target = location.current.dropTargets.find(item => item.data.type === 'calendar-day')
        const issue = latest.current.find(item => item.id === (source.data as ChipData).issueId)
        if (!target || !issue) return
        const day = (target.data as DayData).day
        if (day === issue.targetDate) return
        if (issue.startDate && issue.startDate > day) {
          toast.error(t('dueBeforeStart'))
          return
        }
        updateIssue(issue, { targetDate: day })
      }
    })
  }, [canEdit, t, updateIssue])

  // Mid-month and noon UTC dates, so labels never shift a day whatever the user's time zone.
  const title =
    mode === 'month'
      ? format.dateTime(new Date(Date.UTC(anchor.getFullYear(), anchor.getMonth(), 15)), {
          timeZone: 'UTC',
          month: 'long',
          year: 'numeric'
        })
      : `${format.dateTime(new Date(`${toDay(start)}T12:00:00Z`), { timeZone: 'UTC', day: 'numeric', month: 'short' })} – ${format.dateTime(new Date(`${toDay(end)}T12:00:00Z`), { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })}`
  const weekdays = Array.from({ length: 7 }, (_, index) =>
    format.dateTime(new Date(Date.UTC(2023, 0, 1 + index, 12)), { timeZone: 'UTC', weekday: 'short' })
  )
  const move = (step: number) => setAnchor(mode === 'month' ? addMonths(anchor, step) : addWeeks(anchor, step))

  return (
    <div className='flex min-h-0 flex-1 flex-col'>
      <div className='flex items-center gap-2 border-b px-3 py-2'>
        <h2 className='text-sm font-semibold capitalize'>{title}</h2>
        <div className='ml-auto flex items-center gap-1'>
          <Button size='icon-sm' variant='ghost' aria-label={t('calendar.previous')} onClick={() => move(-1)}>
            <CaretLeftIcon />
          </Button>
          <Button size='sm' variant='secondary' onClick={() => setAnchor(new Date())}>
            {t('calendar.today')}
          </Button>
          <Button size='icon-sm' variant='ghost' aria-label={t('calendar.next')} onClick={() => move(1)}>
            <CaretRightIcon />
          </Button>
          <ToggleGroup
            aria-label={t('calendar.range')}
            variant='outline'
            size='xs'
            spacing={0}
            className='ml-2'
            value={[mode]}
            onValueChange={([next]) => next && updateSettings({ displayFilters: { calendar: { layout: next } } })}
          >
            {(['month', 'week'] as const).map(value => (
              <ToggleGroupItem key={value} value={value}>
                {t(`calendar.${value}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      </div>
      <div className='grid grid-cols-7 border-b text-xs text-muted-foreground'>
        {weekdays.map(name => (
          <div key={name} className='px-2 py-1.5 font-medium'>
            {name}
          </div>
        ))}
      </div>
      <div
        className={cn(
          'scrollbar-sm grid min-h-0 flex-1 auto-rows-fr grid-cols-7 overflow-auto',
          mode === 'week' && 'auto-rows-[minmax(20rem,1fr)]'
        )}
      >
        {days.map(date => {
          const day = toDay(date)
          return (
            <DayCell
              key={day}
              day={day}
              label={String(date.getDate())}
              outside={mode === 'month' && !isSameMonth(date, anchor)}
              isToday={day === today}
              issues={byDay.get(day) ?? []}
            />
          )
        })}
      </div>
    </div>
  )
}

function DayCell({
  day,
  label,
  outside,
  isToday,
  issues
}: {
  day: string
  label: string
  outside: boolean
  isToday: boolean
  issues: IssueRow[]
}) {
  const t = useTranslations('issue')
  const { canEdit, createIssue } = useIssueView()
  const cell = useRef<HTMLDivElement>(null)
  const [over, setOver] = useState(false)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')

  useEffect(() => {
    if (!cell.current || !canEdit) return
    return dropTargetForElements({
      element: cell.current,
      getData: () => ({ type: 'calendar-day', day }),
      canDrop: ({ source }) => source.data.type === 'calendar-issue',
      onDragEnter: () => setOver(true),
      onDragLeave: () => setOver(false),
      onDrop: () => setOver(false)
    })
  }, [canEdit, day])

  return (
    <div
      ref={cell}
      data-day={day}
      className={cn(
        'group flex min-h-28 flex-col gap-1 border-r border-b p-1',
        outside && 'bg-muted/40 text-muted-foreground',
        over && 'bg-primary/10'
      )}
    >
      <div className='flex items-center justify-between'>
        <span
          className={cn(
            'flex size-6 items-center justify-center rounded-full text-xs',
            isToday && 'bg-primary font-semibold text-primary-foreground'
          )}
        >
          {label}
        </span>
        {canEdit && (
          <Button
            variant='ghost'
            size='icon-xs'
            aria-label={t('calendar.addOn', { day })}
            onClick={() => setAdding(true)}
            className='text-muted-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
          >
            <PlusIcon className='size-3.5' />
          </Button>
        )}
      </div>
      <div className='scrollbar-sm flex min-h-0 flex-col gap-1 overflow-y-auto'>
        {issues.map(issue => (
          <CalendarChip key={issue.id} issue={issue} />
        ))}
        {adding && (
          <form
            onSubmit={event => {
              event.preventDefault()
              if (!name.trim()) return
              void createIssue({ name: name.trim(), targetDate: day })
              setName('')
            }}
          >
            <Input
              autoFocus
              aria-label={t('newWorkItem')}
              placeholder={t('quickAddPlaceholder')}
              value={name}
              maxLength={255}
              onChange={event => setName(event.target.value)}
              onKeyDown={event => event.key === 'Escape' && setAdding(false)}
              onBlur={() => !name.trim() && setAdding(false)}
              className='h-7 rounded-md bg-background px-1.5 text-xs md:text-xs'
            />
          </form>
        )}
      </div>
    </div>
  )
}

function CalendarChip({ issue }: { issue: IssueRow }) {
  const { options, identifierOf, canEdit, settings } = useIssueView()
  const chip = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState(false)
  const openPeek = usePeekOnClick(issue)
  const state = options.states.find(item => item.id === issue.stateId)

  useEffect(() => {
    if (!chip.current || !canEdit || issue.id < 0) return
    return draggable({
      element: chip.current,
      getInitialData: () => ({ type: 'calendar-issue', issueId: issue.id }),
      onDragStart: () => setDragging(true),
      onDrop: () => setDragging(false)
    })
  }, [canEdit, issue.id])

  return (
    <div
      ref={chip}
      data-peek-trigger
      onClick={openPeek}
      onAuxClick={openPeek}
      className={cn(
        'flex cursor-pointer items-center gap-1.5 rounded border bg-card px-1.5 py-1 text-xs shadow-xs hover:border-ring/50',
        canEdit && 'active:cursor-grabbing',
        dragging && 'opacity-40',
        issue.id < 0 && 'opacity-60'
      )}
    >
      {state && <StateGroupIcon group={state.group} color={state.color} className='size-3' />}
      {settings.displayProperties.key && issue.id > 0 && (
        <span className='shrink-0 font-mono text-muted-foreground'>{identifierOf(issue)}</span>
      )}
      {issue.id > 0 ? (
        <PeekLink issue={issue} className='truncate hover:underline'>
          {issue.name}
        </PeekLink>
      ) : (
        <span className='truncate'>{issue.name}</span>
      )}
    </div>
  )
}
