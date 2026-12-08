'use client'

import {
  ArrowSquareOutIcon,
  CalendarBlankIcon,
  CaretRightIcon,
  CircleDashedIcon,
  DotsThreeIcon,
  HashIcon,
  LinkIcon,
  PencilSimpleIcon,
  PlusIcon,
  StackIcon,
  TrashIcon,
  UserIcon,
  UsersIcon,
  WarningCircleIcon
} from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useState, type ReactNode } from 'react'
import { useIssueView } from '@/components/issue/view-context'
import { DatePicker, MembersPicker, OptionPicker } from '@/components/issue/pickers'
import {
  BreakdownTabs,
  MetricSwitch,
  PROGRESS_COLORS,
  type BreakdownSelection,
  type ProgressMetric
} from '@/components/planning/progress'
import { PlanningSidebar, SidebarProperty, todayIso, usePlanningSidebar } from '@/components/planning/sidebar'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MemberAvatar } from '@/components/workspace/logos'
import { useServerAction } from '@/hooks/use-server-action'
import { useStoredChoice } from '@/hooks/use-stored-choice'
import { cn } from '@/lib/utils'
import {
  createModuleLinkAction,
  deleteModuleLinkAction,
  updateModuleLinkAction,
  updateModuleAction
} from '@/server/web/actions/module'
import {
  MODULE_STATUSES,
  type ModuleLinkItem,
  type ModuleView,
  type ProgressAnalytics,
  type StateGroup
} from '@/types/issue/view-schema'

const METRICS = ['issues', 'points'] as const
/** Order of the module progress bar and grid: done, in flight, not started, dropped. */
const SUMMARY_ORDER: StateGroup[] = ['completed', 'started', 'unstarted', 'backlog', 'cancelled']

/** A folding group of the sidebar. */
function SidebarGroup({
  label,
  trailing,
  defaultOpen = true,
  children
}: {
  label: string
  trailing?: ReactNode
  defaultOpen?: boolean
  children: ReactNode
}) {
  return (
    <Collapsible defaultOpen={defaultOpen} className='flex flex-col border-t py-5'>
      <div className='flex min-h-6 items-center justify-between gap-2'>
        <CollapsibleTrigger className='group flex min-w-0 items-center gap-1 rounded text-xs font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring/50'>
          <span className='truncate'>{label}</span>
          <CaretRightIcon className='size-3.5 shrink-0 text-muted-foreground transition-transform group-data-[panel-open]:rotate-90' />
        </CollapsibleTrigger>
        {trailing && <div className='flex shrink-0 items-center gap-2'>{trailing}</div>}
      </div>
      <CollapsibleContent className='pt-4 text-xs'>{children}</CollapsibleContent>
    </Collapsible>
  )
}

/**
 * Module analytics sidebar on the module page: the properties (state, dates, lead and members can be
 * changed in place), the progress by state group with the assignee and label breakdowns, and the links.
 */
export function ModuleSidebar({
  module,
  analytics,
  links
}: {
  module: ModuleView
  analytics: ProgressAnalytics
  links: ModuleLinkItem[]
}) {
  const t = useTranslations('planning')
  const tm = useTranslations('module')
  const [state] = usePlanningSidebar('module')
  const { slug, project, options, canEdit, settings, updateSettings } = useIssueView()
  const { pending, run } = useServerAction()
  const [storedMetric, setMetric] = useStoredChoice<ProgressMetric>(
    `lancity:module-metric:${module.id}`,
    'issues',
    METRICS
  )
  if (state === 'closed') return null

  const scope = { slug, projectId: project.id }
  const editable = canEdit && !module.archivedAt
  const metric = analytics.points ? storedMetric : 'issues'
  const stats = (metric === 'points' && analytics.points) || analytics.issues
  const update = (input: Record<string, unknown>) => run(() => updateModuleAction(scope, module.id, input))
  const lead = options.members.find(member => member.id === module.leadId)

  // Leave cancelled work items out of the scope instead of counting them as done.
  const scopeTotal = Math.max(stats.total - stats.groups.cancelled, 0)
  const done = Math.min(stats.groups.completed, scopeTotal)
  const percent = scopeTotal > 0 ? Math.round((done * 100) / scopeTotal) : 0
  const { startDate, targetDate } = module
  const datesValid = Boolean(startDate && targetDate && startDate <= todayIso() && targetDate >= startDate)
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
  const count = (completed: number, total: number) =>
    total === 0 ? t('workItemCount', { count: 0 }) : `${completed}/${total}`

  return (
    <PlanningSidebar label={t('details')}>
      <div className='flex flex-col gap-3 pb-5'>
        <h2 className='text-base font-semibold break-words'>{module.name}</h2>
        {module.description.trim() && (
          <p className='text-sm whitespace-pre-wrap text-muted-foreground'>{module.description}</p>
        )}
      </div>

      <SidebarGroup label={t('properties')}>
        <SidebarProperty icon={<CircleDashedIcon />} label={tm('statusLabel')}>
          <OptionPicker
            appearance='field'
            label={tm('statusLabel')}
            searchPlaceholder={tm('statusLabel')}
            disabled={!editable || pending}
            selected={[module.status]}
            onChange={([status]) => status && update({ status })}
            items={MODULE_STATUSES.map(value => ({ value, label: tm(`status.${value}`) }))}
            trigger={<span className='truncate'>{tm(`status.${module.status}`)}</span>}
          />
        </SidebarProperty>
        <SidebarProperty icon={<CalendarBlankIcon />} label={t('dateRange')}>
          <DatePicker
            kind='start'
            value={startDate}
            max={targetDate}
            disabled={!editable || pending}
            onChange={day => update({ start_date: day })}
          />
          <DatePicker
            kind='due'
            label={tm('targetDate')}
            value={targetDate}
            min={startDate}
            disabled={!editable || pending}
            onChange={day => update({ target_date: day })}
          />
        </SidebarProperty>
        <SidebarProperty icon={<UserIcon />} label={tm('lead')}>
          <OptionPicker
            appearance='field'
            label={tm('lead')}
            searchPlaceholder={tm('lead')}
            disabled={!editable || pending}
            selected={lead ? [String(lead.id)] : []}
            onChange={([id]) => id && update({ lead_id: Number(id) })}
            items={options.members.map(member => ({
              value: String(member.id),
              label: member.name,
              keywords: [member.email],
              icon: <MemberAvatar name={member.name} image={member.image} />
            }))}
            trigger={
              lead ? (
                <>
                  <MemberAvatar name={lead.name} image={lead.image} />
                  <span className='truncate'>{lead.name}</span>
                </>
              ) : (
                <span className='text-muted-foreground'>{tm('lead')}</span>
              )
            }
          />
        </SidebarProperty>
        <SidebarProperty icon={<UsersIcon />} label={tm('members')}>
          <MembersPicker
            appearance='field'
            label={tm('members')}
            placeholder={tm('members')}
            disabled={!editable || pending}
            members={options.members}
            value={module.memberIds}
            onChange={ids => update({ member_ids: ids })}
          />
        </SidebarProperty>
        <SidebarProperty icon={<StackIcon />} label={t('workItems')}>
          <span className='px-2 text-muted-foreground'>
            {count(analytics.issues.groups.completed, analytics.issues.total)}
          </span>
        </SidebarProperty>
        {analytics.points && (
          <SidebarProperty icon={<HashIcon />} label={t('points')}>
            <span className='px-2 text-muted-foreground'>
              {count(analytics.points.groups.completed, analytics.points.total)}
            </span>
          </SidebarProperty>
        )}
      </SidebarGroup>

      <SidebarGroup
        label={t('progress')}
        trailing={
          <>
            {analytics.points && <MetricSwitch value={metric} onChange={setMetric} />}
            <span className='text-xs text-muted-foreground'>{`${percent}%`}</span>
          </>
        }
      >
        {stats.total === 0 ? (
          <p className='text-muted-foreground'>{tm('progressEmpty')}</p>
        ) : (
          <div className='flex flex-col gap-5'>
            <div className='flex flex-col gap-3'>
              <div className='flex items-baseline gap-2'>
                <span className='text-xl font-bold'>{`${percent}%`}</span>
                <span className='text-muted-foreground'>
                  {tm(metric === 'points' ? 'progressPointsDone' : 'progressDone', {
                    completed: done,
                    scope: scopeTotal
                  })}
                </span>
              </div>
              <div className='flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full' aria-hidden>
                {SUMMARY_ORDER.filter(group => stats.groups[group] > 0).map(group => (
                  <span
                    key={group}
                    className='h-full'
                    style={{ flexGrow: stats.groups[group], background: PROGRESS_COLORS[group] }}
                  />
                ))}
              </div>
            </div>
            <StateGroupGrid
              groups={stats.groups}
              total={stats.total}
              selected={selection.state_group}
              onToggle={group => toggle('state_group', group)}
            />
            {datesValid ? (
              <BreakdownTabs
                stats={stats}
                tabs={['assignees', 'labels']}
                storageKey={`lancity:module-analytics-tab:${module.id}`}
                selected={selection}
                onToggle={toggle}
              />
            ) : (
              <p className='flex items-center gap-1 text-muted-foreground italic'>
                <WarningCircleIcon className='size-3.5 shrink-0' />
                {startDate && targetDate ? tm('notActive') : tm('invalidDates')}
              </p>
            )}
          </div>
        )}
      </SidebarGroup>

      <ModuleLinks moduleId={module.id} links={links} editable={editable} />
    </PlanningSidebar>
  )
}

/** State group tiles of the module progress: count and share of each group; a tile filters the page. */
function StateGroupGrid({
  groups,
  total,
  selected,
  onToggle
}: {
  groups: Record<StateGroup, number>
  total: number
  selected: string[]
  onToggle: (group: StateGroup) => void
}) {
  const ti = useTranslations('issue')
  return (
    <div className='grid grid-cols-2 gap-x-6 gap-y-1'>
      {SUMMARY_ORDER.map(group => {
        const isSelected = selected.includes(group)
        return (
          <button
            key={group}
            type='button'
            aria-pressed={isSelected}
            onClick={() => onToggle(group)}
            className={cn(
              '-mx-1.5 flex min-w-0 items-center gap-2 rounded-md px-1.5 py-1 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50',
              isSelected && 'bg-muted'
            )}
          >
            <span className='size-2 shrink-0 rounded-sm' style={{ background: PROGRESS_COLORS[group] }} />
            <span className='min-w-0 flex-1 truncate text-muted-foreground'>{ti(`stateGroup.${group}`)}</span>
            <span className='font-medium'>{groups[group]}</span>
            <span className='w-8 shrink-0 text-right text-muted-foreground'>
              {`${total > 0 ? Math.round((groups[group] * 100) / total) : 0}%`}
            </span>
          </button>
        )
      })}
    </div>
  )
}

/** Module links: open in a new tab; members add, edit and delete them. */
function ModuleLinks({ moduleId, links, editable }: { moduleId: number; links: ModuleLinkItem[]; editable: boolean }) {
  const t = useTranslations('planning')
  const tc = useTranslations('common')
  const { slug, project } = useIssueView()
  const { pending, run } = useServerAction()
  const [editing, setEditing] = useState<ModuleLinkItem | 'new' | null>(null)
  const scope = { slug, projectId: project.id }
  return (
    <SidebarGroup
      label={t('links')}
      defaultOpen={links.length > 0}
      trailing={
        <>
          {links.length > 0 && <span className='text-xs text-muted-foreground'>{links.length}</span>}
          {editable && (
            <Button size='icon-xs' variant='ghost' aria-label={t('addLink')} onClick={() => setEditing('new')}>
              <PlusIcon />
            </Button>
          )}
        </>
      }
    >
      {links.length ? (
        <ul className='-mx-2 flex flex-col gap-0.5'>
          {links.map(link => (
            <li key={link.id} className='group flex items-center gap-2 rounded-md px-2 py-1 hover:bg-muted'>
              <LinkIcon className='size-3.5 shrink-0 text-muted-foreground' />
              <a
                href={link.url}
                target='_blank'
                rel='noopener noreferrer'
                className='min-w-0 flex-1 truncate hover:underline'
                title={link.url}
              >
                {link.title || link.url}
              </a>
              <ArrowSquareOutIcon className='size-3.5 shrink-0 text-muted-foreground' aria-hidden />
              {editable && (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        size='icon-xs'
                        variant='ghost'
                        aria-label={t('linkActions', { name: link.title || link.url })}
                      >
                        <DotsThreeIcon />
                      </Button>
                    }
                  />
                  <DropdownMenuContent align='end'>
                    <DropdownMenuItem onClick={() => setEditing(link)}>
                      <PencilSimpleIcon />
                      {tc('edit')}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant='destructive'
                      disabled={pending}
                      onClick={() => run(() => deleteModuleLinkAction(scope, moduleId, link.id))}
                    >
                      <TrashIcon />
                      {tc('delete')}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className='text-muted-foreground'>{t('noLinks')}</p>
      )}
      {editing && (
        <LinkDialog moduleId={moduleId} link={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      )}
    </SidebarGroup>
  )
}

/** Dialog to create or update a module link with a URL and an optional title. */
function LinkDialog({
  moduleId,
  link,
  onClose
}: {
  moduleId: number
  link: ModuleLinkItem | null
  onClose: () => void
}) {
  const t = useTranslations('planning')
  const tc = useTranslations('common')
  const { slug, project } = useIssueView()
  const { pending, run } = useServerAction()
  const [url, setUrl] = useState(link?.url ?? '')
  const [title, setTitle] = useState(link?.title ?? '')
  const scope = { slug, projectId: project.id }
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className='sm:max-w-md'>
        <form
          className='space-y-4'
          onSubmit={event => {
            event.preventDefault()
            const input = { url: url.trim(), title: title.trim() || null }
            run(
              () =>
                link
                  ? updateModuleLinkAction(scope, moduleId, link.id, input)
                  : createModuleLinkAction(scope, moduleId, input),
              onClose
            )
          }}
        >
          <DialogHeader>
            <DialogTitle>{link ? t('editLink') : t('addLink')}</DialogTitle>
          </DialogHeader>
          <div className='space-y-1.5'>
            <Label htmlFor='module-link-url'>{t('linkUrl')}</Label>
            <Input
              id='module-link-url'
              required
              autoFocus
              maxLength={200}
              placeholder='https://'
              value={url}
              onChange={event => setUrl(event.target.value)}
            />
          </div>
          <div className='space-y-1.5'>
            <Label htmlFor='module-link-title'>{t('linkTitle')}</Label>
            <Input
              id='module-link-title'
              maxLength={255}
              value={title}
              onChange={event => setTitle(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type='button' variant='secondary' onClick={onClose}>
              {tc('cancel')}
            </Button>
            <Button type='submit' disabled={pending || !url.trim()}>
              {link ? tc('save') : t('addLink')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
