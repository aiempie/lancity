'use client'

import {
  ArchiveIcon,
  ArrowCounterClockwiseIcon,
  BellSimpleIcon,
  ChecksIcon,
  ClockIcon,
  EnvelopeOpenIcon,
  EnvelopeSimpleIcon,
  FunnelSimpleIcon
} from '@phosphor-icons/react'
import { useFormatter, useTranslations } from 'next-intl'
import { useState, type ReactNode } from 'react'
import { StateGroupIcon } from '@/components/issue/icons'
import { RelativeTime } from '@/components/issue/issue-detail'
import { Button } from '@/components/ui/button'
import { Link } from '@/components/ui/custom/link'
import { LinkTabs } from '@/components/ui/custom/link-tabs'
import { TablePagination } from '@/components/ui/custom/table-layout'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Badge } from '@/components/ui/badge'
import { MemberAvatar } from '@/components/workspace/logos'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { cn } from '@/lib/utils'
import {
  markAllNotificationsReadAction,
  setNotificationStateAction,
  snoozeNotificationAction
} from '@/server/web/actions/notification'
import { NOTIFICATION_TYPES, type NotificationFilters, type NotificationItem } from '@/types/issue/view-schema'
import type { WebPage } from '@/types/common/schema'
import { formatEstimateMinutes } from '@/lib/estimate/value'

/** Fields whose change reads as "set the <field> to <value>". */
const SET_FIELDS = [
  'name',
  'state',
  'priority',
  'start_date',
  'target_date',
  'labels',
  'assignees',
  'estimate_point',
  'parent',
  'cycles',
  'modules'
] as const
type SetField = (typeof SET_FIELDS)[number]
const DATE_FIELDS = new Set(['start_date', 'target_date'])
/** Estimate activity is stored as `estimate_<type>`; all read "set the estimate to …". */
const ESTIMATE_FIELDS = new Set(['estimate_points', 'estimate_categories', 'estimate_time'])

/** Workspace inbox: notifications about work items, with tabs, filters and per-item actions. */
export function NotificationInbox({
  slug,
  filters,
  results,
  unread
}: {
  slug: string
  filters: NotificationFilters
  results: WebPage<NotificationItem>
  unread: { all: number; mentions: number }
}) {
  const t = useTranslations('notification')
  const router = useRouter()
  const { pending, run } = useServerAction()
  const { items, page, pageCount } = results
  const go = (next: Partial<NotificationFilters>) =>
    router.push(linkto.workspaceNotifications(slug, { ...filters, ...next }))
  const tabs = [
    { key: 'all', label: t('tab.all'), count: unread.all },
    { key: 'mentions', label: t('tab.mentions'), count: unread.mentions }
  ] as const
  const activeFilters =
    filters.type.length + Number(filters.unread) + Number(filters.archived) + Number(filters.snoozed)

  return (
    <div className='flex min-h-0 flex-1 flex-col'>
      <div className='flex flex-wrap items-center gap-2 border-b px-4 py-2'>
        <LinkTabs
          variant='default'
          label={t('tabsLabel')}
          items={tabs.map(tab => ({
            key: tab.key,
            href: linkto.workspaceNotifications(slug, { ...filters, tab: tab.key }),
            label: (
              <>
                {tab.label}
                {tab.count > 0 && (
                  <Badge className='h-4 min-w-4 px-1 text-[10px]'>{tab.count > 99 ? '99+' : tab.count}</Badge>
                )}
              </>
            ),
            active: filters.tab === tab.key
          }))}
        />
        <div className='ml-auto flex items-center gap-2'>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button size='sm' variant='secondary'>
                  <FunnelSimpleIcon />
                  {t('filters')}
                  {activeFilters > 0 && <Badge className='h-4 min-w-4 px-1 text-[10px]'>{activeFilters}</Badge>}
                </Button>
              }
            />
            <DropdownMenuContent align='end' className='w-56'>
              <DropdownMenuGroup>
                <DropdownMenuLabel>{t('filterType')}</DropdownMenuLabel>
                {NOTIFICATION_TYPES.map(type => (
                  <DropdownMenuCheckboxItem
                    key={type}
                    checked={filters.type.includes(type)}
                    onCheckedChange={checked =>
                      go({ type: checked ? [...filters.type, type] : filters.type.filter(item => item !== type) })
                    }
                  >
                    {t(`type.${type}`)}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel>{t('show')}</DropdownMenuLabel>
                <DropdownMenuCheckboxItem checked={filters.unread} onCheckedChange={unread => go({ unread })}>
                  {t('showUnread')}
                </DropdownMenuCheckboxItem>
                {/* Archived and snoozed are separate lists. */}
                <DropdownMenuCheckboxItem
                  checked={filters.archived}
                  onCheckedChange={archived => go({ archived, snoozed: false })}
                >
                  {t('showArchived')}
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem
                  checked={filters.snoozed}
                  onCheckedChange={snoozed => go({ snoozed, archived: false })}
                >
                  {t('showSnoozed')}
                </DropdownMenuCheckboxItem>
              </DropdownMenuGroup>
              {activeFilters > 0 && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => go({ type: [], unread: false, archived: false, snoozed: false })}>
                    {t('clearFilters')}
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            size='sm'
            variant='secondary'
            disabled={pending || results.total === 0}
            onClick={() =>
              run(() =>
                markAllNotificationsReadAction(slug, {
                  archived: filters.archived,
                  snoozed: filters.snoozed,
                  mentioned: filters.tab === 'mentions',
                  type: filters.type.length ? filters.type : 'all'
                })
              )
            }
          >
            <ChecksIcon />
            {t('markAllRead')}
          </Button>
        </div>
      </div>
      {items.length === 0 ? (
        <div className='flex flex-1 flex-col items-center justify-center gap-2 p-10 text-sm text-muted-foreground'>
          <BellSimpleIcon className='size-8' />
          {t(filters.archived ? 'empty.archived' : filters.snoozed ? 'empty.snoozed' : 'empty.all')}
        </div>
      ) : (
        <ul aria-label={t('title')} className='min-h-0 flex-1 divide-y overflow-auto'>
          {items.map(item => (
            <NotificationRow key={item.id} slug={slug} item={item} />
          ))}
        </ul>
      )}
      {pageCount > 1 && (
        <div className='border-t px-4 py-2'>
          <TablePagination
            page={page}
            pageCount={pageCount}
            onPageChange={next => router.push(linkto.workspaceNotifications(slug, filters, next))}
          />
        </div>
      )}
    </div>
  )
}

function NotificationRow({ slug, item }: { slug: string; item: NotificationItem }) {
  const t = useTranslations('notification')
  const format = useFormatter()
  const { pending, run } = useServerAction()
  const identifier = `${item.identifier}-${item.sequenceId}`
  const setState = (field: 'read' | 'archive', enabled: boolean) =>
    run(() => setNotificationStateAction(slug, item.id, field, enabled))
  return (
    <li className={cn('group relative flex gap-3 px-4 py-3 hover:bg-muted/50', !item.readAt && 'bg-primary/5')}>
      {!item.readAt && (
        <span aria-hidden className='absolute top-1/2 left-1.5 size-1.5 -translate-y-1/2 rounded-full bg-primary' />
      )}
      <MemberAvatar name={item.actor?.name ?? '?'} image={item.actor?.image ?? null} />
      <div className='min-w-0 flex-1'>
        <Link
          href={linkto.workItem(slug, identifier)}
          onClick={() => {
            if (!item.readAt) void setNotificationStateAction(slug, item.id, 'read', true)
          }}
          className='block focus-visible:outline-none'
        >
          <span className='flex items-center gap-1.5 text-xs text-muted-foreground'>
            {item.stateGroup && <StateGroupIcon group={item.stateGroup} color='currentColor' />}
            <span className='font-mono'>{identifier}</span>
            <span className='truncate'>{item.issueName}</span>
          </span>
          <span className={cn('mt-0.5 block text-sm', !item.readAt && 'font-medium')}>
            <ActivityText item={item} />
          </span>
          {item.message && <span className='mt-0.5 block truncate text-sm text-muted-foreground'>{item.message}</span>}
        </Link>
        <span className='mt-1 flex items-center gap-2 text-xs text-muted-foreground'>
          <RelativeTime at={item.createdAt} />
          {item.snoozedTill && (
            <span className='flex items-center gap-1'>
              <ClockIcon />
              {t('snoozedTill', {
                date: format.dateTime(new Date(item.snoozedTill), { dateStyle: 'medium', timeStyle: 'short' })
              })}
            </span>
          )}
        </span>
      </div>
      <div className='flex shrink-0 items-start gap-0.5'>
        <IconAction
          label={item.readAt ? t('markUnread') : t('markRead')}
          disabled={pending}
          onClick={() => setState('read', !item.readAt)}
        >
          {item.readAt ? <EnvelopeSimpleIcon /> : <EnvelopeOpenIcon />}
        </IconAction>
        <IconAction
          label={item.archivedAt ? t('unarchive') : t('archive')}
          disabled={pending}
          onClick={() => setState('archive', !item.archivedAt)}
        >
          {item.archivedAt ? <ArrowCounterClockwiseIcon /> : <ArchiveIcon />}
        </IconAction>
        {!item.archivedAt &&
          (item.snoozedTill ? (
            <IconAction
              label={t('unsnooze')}
              disabled={pending}
              onClick={() => run(() => snoozeNotificationAction(slug, item.id, null))}
            >
              <ArrowCounterClockwiseIcon />
            </IconAction>
          ) : (
            <SnoozeMenu
              disabled={pending}
              onSnooze={until => run(() => snoozeNotificationAction(slug, item.id, until.toISOString()))}
            />
          ))}
      </div>
    </li>
  )
}

function IconAction({
  label,
  disabled,
  onClick,
  children
}: {
  label: string
  disabled: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Button size='icon-sm' variant='ghost' aria-label={label} title={label} disabled={disabled} onClick={onClick}>
      {children}
    </Button>
  )
}

/** Snooze presets (1 day to 2 weeks) and a custom date and time. */
function SnoozeMenu({ disabled, onSnooze }: { disabled: boolean; onSnooze: (until: Date) => void }) {
  const t = useTranslations('notification')
  const [open, setOpen] = useState(false)
  const [custom, setCustom] = useState('')
  const pick = (until: Date) => {
    setOpen(false)
    onSnooze(until)
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button size='icon-sm' variant='ghost' aria-label={t('snooze')} title={t('snooze')} disabled={disabled}>
            <ClockIcon />
          </Button>
        }
      />
      <PopoverContent align='end' className='w-60 space-y-2'>
        <p className='text-xs font-medium text-muted-foreground'>{t('snooze')}</p>
        <div className='grid grid-cols-2 gap-1'>
          {[1, 3, 5, 7, 14].map(days => (
            <Button key={days} size='sm' variant='ghost' onClick={() => pick(new Date(Date.now() + days * 86_400_000))}>
              {t('snoozeFor', { days })}
            </Button>
          ))}
        </div>
        <form
          className='flex items-end gap-2'
          onSubmit={event => {
            event.preventDefault()
            const until = new Date(custom)
            if (until.getTime() > Date.now()) pick(until)
          }}
        >
          <div className='flex-1 space-y-1'>
            <Label htmlFor='notification-snooze'>{t('snoozeUntil')}</Label>
            <Input
              id='notification-snooze'
              type='datetime-local'
              value={custom}
              onChange={e => setCustom(e.target.value)}
            />
          </div>
          <Button size='sm' type='submit' disabled={!custom}>
            {t('snooze')}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  )
}

/** "Alice set the priority to High": the activity in the reader's language. */
function ActivityText({ item }: { item: NotificationItem }) {
  const t = useTranslations('notification.activity')
  const ti = useTranslations('issue')
  const format = useFormatter()
  const actor = <strong className='font-semibold'>{item.actor?.name ?? t('someone')}</strong>
  const value = (raw: string | null) => {
    if (!raw) return null
    if (DATE_FIELDS.has(item.field ?? '') && /^\d{4}-\d{2}-\d{2}/.test(raw))
      return format.dateTime(new Date(`${raw.slice(0, 10)}T00:00:00`), { dateStyle: 'medium' })
    if (item.field === 'priority' && ['urgent', 'high', 'medium', 'low', 'none'].includes(raw))
      return ti(`priority.${raw as 'urgent'}`)
    // Format a time estimate (minutes) as "2h 30m".
    if (item.field === 'estimate_time') return formatEstimateMinutes(raw)
    return raw
  }
  const field = item.field && ESTIMATE_FIELDS.has(item.field) ? 'estimate_point' : item.field
  let text: string
  let shown: string | null = null
  if (item.mentioned) text = t('mentioned')
  else if (item.verb === 'created' && item.field === 'comment') text = t('commented')
  else if (item.verb === 'created' && !item.field) text = t('created')
  else if (item.verb === 'deleted' && item.field === 'comment') text = t('commentDeleted')
  else if (item.field === 'description') text = t('description')
  else if (field && (SET_FIELDS as readonly string[]).includes(field)) {
    const setField = field as SetField
    // A list field reports what was added in new_value and what was removed in old_value.
    if (item.newValue) {
      text = t(`set.${setField}`)
      shown = value(item.newValue)
    } else {
      text = t(`removed.${setField}`)
      shown = value(item.oldValue)
    }
  } else text = t('updated', { field: (item.field ?? '').replaceAll('_', ' ') })
  return (
    <>
      {actor} {text}
      {shown && (
        <>
          {' '}
          <strong className='font-semibold'>{shown}</strong>
        </>
      )}
    </>
  )
}
