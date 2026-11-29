'use client'

import { addDays, differenceInCalendarDays, eachDayOfInterval, max, min, startOfWeek } from 'date-fns'
import { useFormatter, useTranslations } from 'next-intl'
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Link } from '@/components/ui/custom/link'
import { cn } from '@/lib/utils'
import type { IssueRow } from '@/types/issue/view-schema'
import { QuickAdd } from '../issue-parts'
import { fromDay, toDay, useDayLabel } from '../pickers'
import { useIssueView } from '../view-context'

const ZOOMS = { week: 40, month: 16, quarter: 6 } as const
type Zoom = keyof typeof ZOOMS
const ROW = 36
const SIDEBAR = 300

/** Dates of an issue on the chart: both dates, or the one it has repeated, or none. */
function span(issue: IssueRow) {
  const start = issue.startDate ?? issue.targetDate
  const end = issue.targetDate ?? issue.startDate
  return start && end ? { start, end } : null
}

/** Plane's timeline: a bar from start to due date per work item. Drag a bar to move it, its edges to resize it. */
export function GanttLayout() {
  const t = useTranslations('issue')
  const format = useFormatter()
  const { visible, canEdit } = useIssueView()
  const [zoom, setZoom] = useState<Zoom>('week')
  const width = ZOOMS[zoom]
  const scroller = useRef<HTMLDivElement>(null)
  const today = new Date()

  const dated = visible.flatMap(issue => {
    const range = span(issue)
    return range ? [fromDay(range.start), fromDay(range.end)] : []
  })
  const first = startOfWeek(addDays(min([addDays(today, -14), ...dated]), -7))
  const last = addDays(max([addDays(today, 60), ...dated]), 21)
  const days = eachDayOfInterval({ start: first, end: last })
  const offset = (day: string) => differenceInCalendarDays(fromDay(day), first) * width

  useEffect(() => {
    // Open on today, a little in from the left edge.
    if (scroller.current) scroller.current.scrollLeft = differenceInCalendarDays(new Date(), first) * width - 4 * width
    // Only when the zoom changes; recomputing on every render would fight the user's scrolling.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom])

  const months: { key: string; label: string; days: number }[] = []
  for (const date of days) {
    const key = `${date.getFullYear()}-${date.getMonth()}`
    const current = months.at(-1)
    if (current?.key === key) current.days++
    else
      months.push({
        key,
        days: 1,
        label: format.dateTime(new Date(Date.UTC(date.getFullYear(), date.getMonth(), 15)), {
          timeZone: 'UTC',
          month: zoom === 'quarter' ? 'short' : 'long',
          year: 'numeric'
        })
      })
  }

  return (
    <div className='flex min-h-0 flex-1 flex-col'>
      <div className='flex items-center gap-2 border-b px-3 py-2'>
        <div role='group' aria-label={t('gantt.zoom')} className='flex rounded-md border p-0.5'>
          {(Object.keys(ZOOMS) as Zoom[]).map(value => (
            <button
              key={value}
              type='button'
              aria-pressed={zoom === value}
              onClick={() => setZoom(value)}
              className={cn(
                'rounded px-2 py-0.5 text-xs',
                zoom === value ? 'bg-muted font-medium' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {t(`gantt.${value}`)}
            </button>
          ))}
        </div>
        <button
          type='button'
          className='rounded-md border px-2 py-0.5 text-xs hover:bg-muted'
          onClick={() => {
            if (scroller.current)
              scroller.current.scrollTo({
                left: differenceInCalendarDays(new Date(), first) * width - 4 * width,
                behavior: 'smooth'
              })
          }}
        >
          {t('calendar.today')}
        </button>
        {canEdit && <span className='ml-auto text-xs text-muted-foreground'>{t('gantt.hint')}</span>}
      </div>
      <div ref={scroller} className='relative min-h-0 flex-1 overflow-auto'>
        <div style={{ width: SIDEBAR + days.length * width }}>
          <div className='sticky top-0 z-20 flex border-b bg-background'>
            <div
              style={{ width: SIDEBAR }}
              className='sticky left-0 z-10 flex shrink-0 items-end border-r bg-background px-3 pb-1 text-xs font-medium text-muted-foreground'
            >
              {t('properties.workItems')}
            </div>
            <div>
              <div className='flex'>
                {months.map(month => (
                  <div
                    key={month.key}
                    style={{ width: month.days * width }}
                    className='truncate border-r px-1.5 py-1 text-xs font-medium capitalize'
                  >
                    {month.label}
                  </div>
                ))}
              </div>
              <div className='flex'>
                {days.map(date => {
                  const showLabel = zoom === 'week' || (zoom === 'month' && date.getDay() === 1)
                  return (
                    <div
                      key={date.toISOString()}
                      style={{ width }}
                      className={cn(
                        'shrink-0 border-r py-0.5 text-center text-[10px] text-muted-foreground',
                        zoom !== 'week' && date.getDay() !== 1 && 'border-r-transparent',
                        toDay(date) === toDay(today) && 'font-semibold text-primary'
                      )}
                    >
                      {showLabel ? date.getDate() : ''}
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
          <div className='relative'>
            <div
              aria-hidden
              className='pointer-events-none absolute top-0 bottom-0 z-10 w-px bg-primary'
              style={{ left: SIDEBAR + offset(toDay(today)) + width / 2 }}
            />
            {visible.map(issue => (
              <GanttRow key={issue.id} issue={issue} width={width} offset={offset} first={first} />
            ))}
            {!visible.length && (
              <p className='sticky left-0 px-3 py-6 text-sm text-muted-foreground' style={{ width: SIDEBAR }}>
                {t('noMatch')}
              </p>
            )}
          </div>
        </div>
        <QuickAdd defaults={{}} className='sticky left-0' />
      </div>
    </div>
  )
}

function GanttRow({
  issue,
  width,
  offset,
  first
}: {
  issue: IssueRow
  width: number
  offset: (day: string) => number
  first: Date
}) {
  const t = useTranslations('issue')
  const dayLabel = useDayLabel()
  const { identifierOf, peekHrefOf, updateIssue, canEdit, options, settings } = useIssueView()
  const range = span(issue)
  const [preview, setPreview] = useState<{ start: string; end: string } | null>(null)
  const shown = preview ?? range
  const editable = canEdit && issue.id > 0
  const state = options.states.find(item => item.id === issue.stateId)

  function drag(event: ReactPointerEvent, mode: 'move' | 'start' | 'end') {
    if (!editable || !range) return
    event.preventDefault()
    event.stopPropagation()
    const originX = event.clientX
    const target = event.currentTarget as HTMLElement
    target.setPointerCapture(event.pointerId)
    let next = range
    const onMove = (move: PointerEvent) => {
      const delta = Math.round((move.clientX - originX) / width)
      const shift = (day: string) => toDay(addDays(fromDay(day), delta))
      next =
        mode === 'move'
          ? { start: shift(range.start), end: shift(range.end) }
          : mode === 'start'
            ? { start: shift(range.start) <= range.end ? shift(range.start) : range.end, end: range.end }
            : { start: range.start, end: shift(range.end) >= range.start ? shift(range.end) : range.start }
      setPreview(next)
    }
    const onUp = () => {
      target.removeEventListener('pointermove', onMove)
      target.removeEventListener('pointerup', onUp)
      target.removeEventListener('pointercancel', onUp)
      setPreview(null)
      if (next.start !== range.start || next.end !== range.end)
        updateIssue(issue, { startDate: next.start, targetDate: next.end })
    }
    target.addEventListener('pointermove', onMove)
    target.addEventListener('pointerup', onUp)
    target.addEventListener('pointercancel', onUp)
  }

  return (
    <div className='group flex border-b' style={{ height: ROW }}>
      <div
        style={{ width: SIDEBAR }}
        className='sticky left-0 z-10 flex shrink-0 items-center gap-2 border-r bg-background px-3 text-sm group-hover:bg-muted'
      >
        {settings.displayProperties.key && issue.id > 0 && (
          <span className='w-16 shrink-0 font-mono text-xs text-muted-foreground'>{identifierOf(issue)}</span>
        )}
        {issue.id > 0 ? (
          <Link href={peekHrefOf(issue)} scroll={false} className='truncate hover:underline'>
            {issue.name}
          </Link>
        ) : (
          <span className='truncate opacity-60'>{issue.name}</span>
        )}
      </div>
      <div
        className={cn('relative flex-1', editable && !range && 'cursor-copy')}
        onClick={event => {
          if (!editable || range) return
          const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
          const day = toDay(addDays(first, Math.floor((event.clientX - box.left) / width)))
          updateIssue(issue, { startDate: day, targetDate: day })
        }}
        title={editable && !range ? t('gantt.schedule') : undefined}
      >
        {shown && (
          <div
            role='img'
            aria-label={`${issue.name}: ${dayLabel(shown.start, true)} – ${dayLabel(shown.end, true)}`}
            onPointerDown={event => drag(event, 'move')}
            className={cn(
              'absolute top-1.5 flex h-6 items-center overflow-hidden rounded-md text-xs text-white shadow-sm',
              editable && 'cursor-grab active:cursor-grabbing',
              preview && 'ring-2 ring-primary'
            )}
            style={{
              left: offset(shown.start),
              width: (differenceInCalendarDays(fromDay(shown.end), fromDay(shown.start)) + 1) * width,
              backgroundColor: state?.color ?? '#60646C'
            }}
          >
            {editable && (
              <span
                aria-hidden
                onPointerDown={event => drag(event, 'start')}
                className='h-full w-1.5 shrink-0 cursor-ew-resize bg-black/20 opacity-0 group-hover:opacity-100'
              />
            )}
            <span className='min-w-0 flex-1 truncate px-1.5'>{issue.name}</span>
            {editable && (
              <span
                aria-hidden
                onPointerDown={event => drag(event, 'end')}
                className='h-full w-1.5 shrink-0 cursor-ew-resize bg-black/20 opacity-0 group-hover:opacity-100'
              />
            )}
          </div>
        )}
      </div>
    </div>
  )
}
