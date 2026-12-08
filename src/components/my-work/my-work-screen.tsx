'use client'

import { CalendarBlankIcon, CaretDownIcon, CheckIcon, ClockIcon, InfoIcon, UserGearIcon } from '@phosphor-icons/react'
import { subMonths } from 'date-fns'
import { useFormatter, useTranslations } from 'next-intl'
import { useMemo, useState, type ReactNode } from 'react'
import type { DateRange } from 'react-day-picker'
import { useActivityMessage } from '@/components/issue/issue-detail'
import { fromDay, toDay, useDayLabel } from '@/components/issue/pickers'
import { RelativeTime } from '@/components/issue/relative-time'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Link } from '@/components/ui/custom/link'
import { LinkTabs } from '@/components/ui/custom/link-tabs'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { WorkspaceIssueTable } from '@/components/view/workspace-views'
import { MemberAvatar } from '@/components/workspace/logos'
import { useRoleItems } from '@/components/workspace/settings/workspace-settings'
import { linkto } from '@/data/linkto'
import { completedPerDay, completedRangeDays, summarizeAssigned, summarizeCreated } from '@/lib/issue/my-work'
import { cn } from '@/lib/utils'
import type { MemberOption, StateOption, WorkspaceIssueRow } from '@/types/issue/view-schema'
import {
  COMPLETED_RANGES,
  MY_WORK_TABS,
  type CompletedRange,
  type DayKey,
  type MyWorkActivity,
  type MyWorkProfile,
  type MyWorkTab
} from '@/types/workspace/schema'

type Props = {
  slug: string
  tab: MyWorkTab
  userId: number
  /** Server time of the render, so the local time and "today" match between server and browser. */
  now: string
  today: DayKey
  canSeeActivity: boolean
  profile: MyWorkProfile
  assigned: WorkspaceIssueRow[]
  created: WorkspaceIssueRow[]
  subscribed: WorkspaceIssueRow[]
  /** Loaded only for the activity tab. */
  activity: MyWorkActivity[] | null
  projects: { id: number; identifier: string; name: string }[]
  states: StateOption[]
  members: MemberOption[]
}

/** "Your work" view: tabs across the top, the tab's content, and the user's card on the right. */
export function MyWorkScreen(props: Props) {
  const t = useTranslations('myWork')
  const { slug, tab, canSeeActivity } = props
  const counts: Partial<Record<MyWorkTab, number>> = {
    assigned: props.assigned.length,
    created: props.created.length,
    subscribed: props.subscribed.length
  }
  const tabs = MY_WORK_TABS.filter(key => key !== 'activity' || canSeeActivity)
  const list = tab === 'assigned' ? props.assigned : tab === 'created' ? props.created : props.subscribed

  return (
    <div className='flex min-h-0 flex-1 flex-col'>
      <div className='border-b px-4'>
        <LinkTabs
          label={t('title')}
          items={tabs.map(key => ({
            key,
            href: linkto.workspaceMyWork(slug, key),
            label: (
              <>
                {t(`tab.${key}`)}
                {counts[key] !== undefined && <span className='text-xs text-muted-foreground'>{counts[key]}</span>}
              </>
            ),
            active: key === tab
          }))}
        />
      </div>
      <div className='flex min-h-0 flex-1'>
        <div className='flex min-h-0 min-w-0 flex-1 flex-col overflow-auto'>
          {tab === 'summary' ? (
            <Summary {...props} />
          ) : tab === 'activity' ? (
            <ActivityFeed {...props} />
          ) : (
            <WorkspaceIssueTable
              slug={slug}
              issues={list}
              projects={props.projects}
              states={props.states}
              members={props.members}
            />
          )}
        </div>
        <ProfileCard profile={props.profile} now={props.now} />
      </div>
    </div>
  )
}

function Summary({ assigned, created, userId, today, profile }: Props) {
  const t = useTranslations('myWork')
  const mine = summarizeAssigned(assigned, today)
  const own = summarizeCreated(created, userId, today, profile.timeZone)
  return (
    <div className='mx-auto w-full max-w-3xl space-y-10 px-4 py-8 md:px-6'>
      <section className='space-y-3'>
        <SectionTitle hint={t('assignedHint')}>{t('assignedTitle')}</SectionTitle>
        <StatGrid>
          <Stat label={t('open')} value={mine.open} />
          <Stat
            label={t('overdue')}
            value={mine.overdue}
            alert={mine.overdue > 0}
            note={
              mine.maxDaysLate > 0 ? t('daysLate', { days: t('dayCount', { count: mine.maxDaysLate }) }) : undefined
            }
          />
          <Stat label={t('dueThisWeek')} value={mine.dueThisWeek} />
          <Stat label={t('urgentHigh')} value={mine.urgentHigh} />
        </StatGrid>
      </section>
      <section className='space-y-3'>
        <SectionTitle hint={t('createdHint')}>{t('createdTitle')}</SectionTitle>
        <StatGrid columns={3}>
          <Stat label={t('assignedToYou')} value={own.assignedToYou} />
          <Stat label={t('assignedToOthers')} value={own.assignedToOthers} />
          <Stat
            label={t('unassigned')}
            value={own.unassigned}
            note={
              own.oldestUnassignedDays
                ? t('oldestDays', { days: t('dayCount', { count: own.oldestUnassignedDays }) })
                : undefined
            }
          />
        </StatGrid>
      </section>
      <Completed issues={assigned} today={today} timeZone={profile.timeZone} />
    </div>
  )
}

function SectionTitle({ hint, children, action }: { hint: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className='flex items-center gap-1.5'>
      <h2 className='text-sm font-semibold'>{children}</h2>
      <Tooltip>
        <TooltipTrigger
          render={
            <button type='button' aria-label={hint} className='rounded text-muted-foreground hover:text-foreground' />
          }
        >
          <InfoIcon className='size-4' />
        </TooltipTrigger>
        <TooltipContent className='max-w-64'>{hint}</TooltipContent>
      </Tooltip>
      {action && <div className='ml-auto'>{action}</div>}
    </div>
  )
}

function StatGrid({ columns = 4, children }: { columns?: 3 | 4; children: ReactNode }) {
  return (
    <dl
      className={cn(
        'grid grid-cols-2 divide-x divide-y rounded-lg border sm:divide-y-0',
        columns === 4 ? 'sm:grid-cols-4' : 'sm:grid-cols-3'
      )}
    >
      {children}
    </dl>
  )
}

function Stat({ label, value, note, alert }: { label: string; value: number; note?: string; alert?: boolean }) {
  return (
    <div className='flex flex-col gap-1 p-4'>
      <dt className='text-sm text-muted-foreground'>{label}</dt>
      <dd className='flex items-end justify-between gap-2'>
        <span className={cn('text-xl font-semibold tabular-nums', alert && 'text-destructive')}>{value}</span>
        {note && <span className='text-xs text-muted-foreground'>{note}</span>}
      </dd>
    </div>
  )
}

/** Work items assigned to the user that were completed in a period, per day. */
function Completed({ issues, today, timeZone }: { issues: WorkspaceIssueRow[]; today: DayKey; timeZone: string }) {
  const t = useTranslations('myWork')
  const day = useDayLabel()
  const [range, setRange] = useState<CompletedRange>('last3Months')
  const [custom, setCustom] = useState<{ from: DayKey; to: DayKey } | null>(null)
  const { from, to } =
    range === 'custom' && custom ? custom : completedRangeDays(range === 'custom' ? 'last3Months' : range, today)
  const points = useMemo(() => completedPerDay(issues, from, to, timeZone), [issues, from, to, timeZone])
  const total = points.reduce((sum, point) => sum + point.count, 0)
  const rangeLabel =
    range === 'custom' && custom ? `${day(custom.from, true)} – ${day(custom.to, true)}` : t(`range.${range}`)

  return (
    <section className='space-y-3'>
      <SectionTitle
        hint={t('completedHint')}
        action={
          <RangePicker
            range={range}
            label={rangeLabel}
            custom={custom}
            today={today}
            onRange={setRange}
            onCustom={value => {
              setCustom(value)
              setRange('custom')
            }}
          />
        }
      >
        {t('completedTitle')}
      </SectionTitle>
      <div className='space-y-4 rounded-lg border p-4'>
        <p className='text-sm font-medium'>{t('completedCount', { count: total })}</p>
        <CompletedChart
          points={points}
          label={t('chartLabel', { from: day(from, true), to: day(to, true) })}
          tickLabel={value => day(value)}
        />
      </div>
    </section>
  )
}

function RangePicker({
  range,
  label,
  custom,
  today,
  onRange,
  onCustom
}: {
  range: CompletedRange
  label: string
  custom: { from: DayKey; to: DayKey } | null
  today: DayKey
  onRange: (range: CompletedRange) => void
  onCustom: (value: { from: DayKey; to: DayKey }) => void
}) {
  const t = useTranslations('myWork')
  const [open, setOpen] = useState(false)
  const [picking, setPicking] = useState(false)
  const [draft, setDraft] = useState<DateRange | undefined>(
    custom ? { from: fromDay(custom.from), to: fromDay(custom.to) } : undefined
  )
  const item =
    'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm whitespace-nowrap outline-none hover:bg-accent focus-visible:bg-accent'
  return (
    <Popover
      open={open}
      onOpenChange={next => {
        setOpen(next)
        if (!next) setPicking(false)
      }}
    >
      <PopoverTrigger
        render={
          <Button size='sm' variant='secondary' aria-label={`${t('rangeLabel')}: ${label}`}>
            <CalendarBlankIcon />
            {label}
            <CaretDownIcon className='size-3' />
          </Button>
        }
      />
      <PopoverContent align='end' className='w-auto gap-0 p-1'>
        {picking ? (
          <Calendar
            mode='range'
            numberOfMonths={2}
            selected={draft}
            // Two months that end with the current one: the range is in the past.
            defaultMonth={draft?.from ?? subMonths(fromDay(today), 1)}
            endMonth={fromDay(today)}
            disabled={{ after: fromDay(today) }}
            onSelect={value => {
              setDraft(value)
              if (value?.from && value.to && value.from.getTime() !== value.to.getTime()) {
                onCustom({ from: toDay(value.from), to: toDay(value.to) })
                setOpen(false)
                setPicking(false)
              }
            }}
          />
        ) : (
          <div role='listbox' aria-label={t('rangeLabel')} className='flex min-w-44 flex-col'>
            {COMPLETED_RANGES.map(key => (
              <button
                key={key}
                type='button'
                role='option'
                aria-selected={range === key}
                className={item}
                onClick={() => {
                  onRange(key)
                  setOpen(false)
                }}
              >
                <span className='flex-1'>{t(`range.${key}`)}</span>
                {range === key && <CheckIcon className='size-4' />}
              </button>
            ))}
            <div className='-mx-1 my-1 h-px bg-border' />
            <button
              type='button'
              role='option'
              aria-selected={range === 'custom'}
              className={item}
              onClick={() => setPicking(true)}
            >
              <CalendarBlankIcon className='size-4' />
              <span className='flex-1'>{t('range.custom')}</span>
              {range === 'custom' && <CheckIcon className='size-4' />}
            </button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}

const CHART_HEIGHT = 140

/** An area chart of the completed count per day, with five day labels under it. */
function CompletedChart({
  points,
  label,
  tickLabel
}: {
  points: { day: DayKey; count: number }[]
  label: string
  tickLabel: (day: DayKey) => string
}) {
  const max = Math.max(1, ...points.map(point => point.count))
  const last = Math.max(1, points.length - 1)
  const coords = points.map((point, index) => [
    (index / last) * 100,
    CHART_HEIGHT - (point.count / max) * (CHART_HEIGHT - 8)
  ])
  const line = coords.map(([x, y], index) => `${index ? 'L' : 'M'}${x},${y}`).join(' ')
  const ticks = Array.from(new Set([0, 0.25, 0.5, 0.75, 1].map(share => Math.round(share * last))))
  return (
    <figure className='space-y-1'>
      <svg
        role='img'
        aria-label={label}
        viewBox={`0 0 100 ${CHART_HEIGHT}`}
        preserveAspectRatio='none'
        className='h-36 w-full overflow-visible text-primary'
      >
        {points.length > 1 && (
          <>
            <path d={`${line} L100,${CHART_HEIGHT} L0,${CHART_HEIGHT} Z`} className='fill-current opacity-10' />
            <path
              d={line}
              className='fill-none stroke-current'
              strokeWidth={2}
              vectorEffect='non-scaling-stroke'
              strokeLinejoin='round'
            />
          </>
        )}
        <line
          x1={0}
          x2={100}
          y1={CHART_HEIGHT}
          y2={CHART_HEIGHT}
          className='stroke-border'
          vectorEffect='non-scaling-stroke'
        />
      </svg>
      <figcaption aria-hidden className='relative h-4 text-xs text-muted-foreground'>
        {ticks.map(index => (
          <span
            key={index}
            className={cn(
              'absolute whitespace-nowrap',
              index === 0 ? 'left-0' : index === last ? 'right-0' : '-translate-x-1/2'
            )}
            style={index === 0 || index === last ? undefined : { left: `${(index / last) * 100}%` }}
          >
            {tickLabel(points[index].day)}
          </span>
        ))}
      </figcaption>
    </figure>
  )
}

/** The user's latest changes to work items, newest first, each linking to the work item. */
function ActivityFeed({ slug, activity, profile, userId, states }: Props) {
  const t = useTranslations('myWork')
  const message = useActivityMessage()
  const entries = activity ?? []
  if (entries.length === 0) return <p className='py-10 text-center text-sm text-muted-foreground'>{t('noActivity')}</p>
  const actor = { id: userId, name: profile.name, image: profile.image }
  return (
    <ul className='mx-auto w-full max-w-3xl space-y-4 px-4 py-6 md:px-6'>
      {entries.map(entry => (
        <li key={entry.id} className='flex items-start gap-2 text-sm text-muted-foreground'>
          <MemberAvatar name={profile.name} image={profile.image} className='mt-0.5' />
          <div className='min-w-0 flex-1'>
            <p>{message({ ...entry, actor }, { states })}</p>
            <p className='flex min-w-0 items-center gap-1.5 text-xs'>
              <Link href={linkto.workItem(slug, entry.identifier)} className='truncate hover:underline'>
                <span className='font-mono'>{entry.identifier}</span> {entry.issueName}
              </Link>
              <span aria-hidden>·</span>
              <span className='shrink-0'>
                <RelativeTime at={entry.createdAt} />
              </span>
            </p>
          </div>
        </li>
      ))}
    </ul>
  )
}

/** Cover, avatar and name of the user, then local time, workspace role and the day they joined. */
function ProfileCard({ profile, now }: { profile: MyWorkProfile; now: string }) {
  const t = useTranslations('myWork')
  const format = useFormatter()
  const roles = useRoleItems()
  let localTime: string
  try {
    localTime = format.dateTime(new Date(now), { timeStyle: 'short', timeZone: profile.timeZone })
  } catch {
    localTime = format.dateTime(new Date(now), { timeStyle: 'short', timeZone: 'UTC' })
  }
  const rows: { icon: ReactNode; label: string; value: string }[] = [
    { icon: <ClockIcon />, label: t('localTime'), value: `${localTime} · ${profile.timeZone}` },
    {
      icon: <UserGearIcon />,
      label: t('access'),
      value: roles.find(role => role.value === String(profile.role))?.label ?? ''
    },
    ...(profile.joinedAt
      ? [
          {
            icon: <CalendarBlankIcon />,
            label: t('joined'),
            value: format.dateTime(new Date(profile.joinedAt), { dateStyle: 'medium' })
          }
        ]
      : [])
  ]
  return (
    <aside className='hidden w-80 shrink-0 overflow-y-auto border-l lg:block'>
      <div
        className='h-28 bg-linear-to-br from-primary/30 to-primary/5 bg-cover bg-center'
        style={profile.coverImage ? { backgroundImage: `url(${JSON.stringify(profile.coverImage)})` } : undefined}
      />
      <div className='space-y-5 px-5 pb-6'>
        <MemberAvatar name={profile.name} image={profile.image} className='-mt-8 size-16 text-xl ring-4 ring-card' />
        <div className='min-w-0'>
          <p className='truncate text-base font-semibold'>{profile.name}</p>
          {profile.username && <p className='truncate text-sm text-muted-foreground'>@{profile.username}</p>}
        </div>
        <dl className='space-y-3 text-sm'>
          {rows.map(row => (
            <div key={row.label} className='grid grid-cols-[auto_1fr] items-center gap-x-2'>
              <dt className='flex items-center gap-2 text-muted-foreground [&_svg]:size-4'>
                {row.icon}
                {row.label}
              </dt>
              <dd className='text-right'>{row.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </aside>
  )
}
