'use client'

import {
  ArchiveIcon,
  ArrowCounterClockwiseIcon,
  CaretRightIcon,
  DotsThreeIcon,
  PencilSimpleIcon,
  PlusIcon,
  StarIcon,
  TrashIcon
} from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useState, type ReactNode } from 'react'
import { ActiveCycleCards, type ActiveCycleData } from '@/components/cycle/active-cycle'
import { DatePicker, useDayLabel } from '@/components/issue/pickers'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { ConfirmDialog } from '@/components/ui/custom/confirm-dialog'
import { Link } from '@/components/ui/custom/link'
import { LinkTabs } from '@/components/ui/custom/link-tabs'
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
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Item, ItemGroup } from '@/components/ui/item'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { cn } from '@/lib/utils'
import {
  createCycleAction,
  deleteCycleAction,
  setCycleArchivedAction,
  setCycleFavoriteAction,
  updateCycleAction
} from '@/server/web/actions/cycle'
import type { CycleStatus, CycleView } from '@/types/issue/view-schema'

type Scope = { slug: string; projectId: number }

const STATUS_TONE: Record<CycleStatus, string> = {
  CURRENT: 'bg-primary/15 text-primary',
  UPCOMING: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  COMPLETED: 'bg-muted text-muted-foreground',
  DRAFT: 'bg-muted text-muted-foreground'
}

/** Sort upcoming cycles by start date, then drafts by name. */
function upcomingOrder(cycles: CycleView[]) {
  const rank = (cycle: CycleView) => (cycle.status === 'UPCOMING' ? 0 : 1)
  return [...cycles].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.status === 'UPCOMING'
        ? (a.startDate ?? '').localeCompare(b.startDate ?? '')
        : a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
  )
}

/**
 * Cycle list: the active cycle with its progress cards, then the upcoming cycles (drafts included) and the
 * completed ones, each in a collapsible section; or the archived cycles.
 */
export function CycleList({
  scope,
  cycles,
  archived,
  canEdit,
  active
}: {
  scope: Scope
  cycles: CycleView[]
  archived: boolean
  canEdit: boolean
  /** Cards of the cycle running today, when there is one. */
  active?: ActiveCycleData | null
}) {
  const t = useTranslations('cycle')
  const [editing, setEditing] = useState<CycleView | 'new' | null>(null)
  const current = cycles.find(cycle => cycle.status === 'CURRENT')
  const upcoming = upcomingOrder(cycles.filter(cycle => cycle.status === 'UPCOMING' || cycle.status === 'DRAFT'))
  const completed = cycles.filter(cycle => cycle.status === 'COMPLETED')

  return (
    <div className='flex flex-col gap-4 p-4 md:p-6'>
      <div className='flex items-center gap-2 border-b'>
        <LinkTabs
          label={t('tabs')}
          items={[false, true].map(value => ({
            key: String(value),
            href: linkto.projectCycles(scope.slug, scope.projectId, value),
            label: value ? t('archived') : t('all'),
            active: value === archived
          }))}
        />
        {canEdit && !archived && (
          <Button size='sm' className='mb-1 ml-auto' onClick={() => setEditing('new')}>
            <PlusIcon />
            {t('create')}
          </Button>
        )}
      </div>
      {cycles.length === 0 ? (
        <p className='rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground'>
          {archived ? t('noArchived') : t('empty')}
        </p>
      ) : archived ? (
        <CycleRows scope={scope} cycles={cycles} canEdit={canEdit} onEdit={setEditing} />
      ) : (
        <>
          <CycleSection title={t('section.active')} defaultOpen>
            {current ? (
              <div className='space-y-3'>
                <CycleRows scope={scope} cycles={[current]} canEdit={canEdit} onEdit={setEditing} />
                {active && <ActiveCycleCards scope={scope} data={active} canEdit={canEdit} />}
              </div>
            ) : (
              <div className='rounded-lg border border-dashed p-6 text-center'>
                <p className='text-sm font-medium'>{t('noActiveTitle')}</p>
                <p className='mx-auto mt-1 max-w-md text-xs text-muted-foreground'>{t('noActiveDescription')}</p>
              </div>
            )}
          </CycleSection>
          <CycleSection title={t('section.upcoming')} count={upcoming.length} defaultOpen>
            {upcoming.length > 0 && <CycleRows scope={scope} cycles={upcoming} canEdit={canEdit} onEdit={setEditing} />}
          </CycleSection>
          <CycleSection title={t('section.completed')} count={completed.length}>
            {completed.length > 0 && (
              <CycleRows scope={scope} cycles={completed} canEdit={canEdit} onEdit={setEditing} />
            )}
          </CycleSection>
        </>
      )}
      {editing && (
        <CycleDialog scope={scope} cycle={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      )}
    </div>
  )
}

/** A folding group of the cycle list. */
function CycleSection({
  title,
  count,
  defaultOpen = false,
  children
}: {
  title: string
  count?: number
  defaultOpen?: boolean
  children: ReactNode
}) {
  return (
    <Collapsible defaultOpen={defaultOpen} render={<section aria-label={title} />} className='space-y-2'>
      <CollapsibleTrigger className='group flex w-full items-center gap-1.5 rounded text-left text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring/50'>
        <CaretRightIcon className='size-3.5 text-muted-foreground transition-transform group-data-[panel-open]:rotate-90' />
        {title}
        {count !== undefined && <span className='font-normal text-muted-foreground'>{count}</span>}
      </CollapsibleTrigger>
      <CollapsibleContent>{children}</CollapsibleContent>
    </Collapsible>
  )
}

function CycleRows({
  scope,
  cycles,
  canEdit,
  onEdit
}: {
  scope: Scope
  cycles: CycleView[]
  canEdit: boolean
  onEdit: (cycle: CycleView) => void
}) {
  return (
    <ItemGroup render={<ul />} className='gap-0 rounded-lg border'>
      {cycles.map(cycle => (
        <CycleRow key={cycle.id} scope={scope} cycle={cycle} canEdit={canEdit} onEdit={() => onEdit(cycle)} />
      ))}
    </ItemGroup>
  )
}

function CycleRow({
  scope,
  cycle,
  canEdit,
  onEdit
}: {
  scope: Scope
  cycle: CycleView
  canEdit: boolean
  onEdit: () => void
}) {
  const t = useTranslations('cycle')
  const tc = useTranslations('common')
  const day = useDayLabel()
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [deleting, setDeleting] = useState(false)
  const done = cycle.completedIssues + cycle.cancelledIssues
  const percent = cycle.totalIssues ? Math.round((done / cycle.totalIssues) * 100) : 0
  const archived = Boolean(cycle.archivedAt)

  return (
    <Item render={<li />} variant='row' className='gap-3'>
      {/* Below `xs` the name and dates take the first line and the progress and actions wrap under them. */}
      <div className='min-w-0 flex-1 max-xs:basis-full'>
        <Link
          href={linkto.projectCycle(scope.slug, scope.projectId, cycle.id)}
          className='block truncate font-medium hover:underline'
        >
          {cycle.name}
        </Link>
        <p className='text-xs text-muted-foreground'>
          {cycle.startDate && cycle.endDate
            ? `${day(cycle.startDate, true)} – ${day(cycle.endDate, true)}`
            : t('noDates')}
        </p>
      </div>
      <div
        className='flex w-40 items-center gap-2 max-xs:flex-1'
        title={t('progress', { done, total: cycle.totalIssues })}
      >
        <div className='h-1.5 flex-1 overflow-hidden rounded-full bg-muted'>
          <div className='h-full rounded-full bg-primary' style={{ width: `${percent}%` }} />
        </div>
        <span className='w-9 text-right text-xs text-muted-foreground'>{percent}%</span>
      </div>
      <Badge variant='secondary' className={cn('rounded-md px-1.5', STATUS_TONE[cycle.status])}>
        {t(`status.${cycle.status}`)}
      </Badge>
      {canEdit && !archived && (
        <Button
          size='icon-sm'
          variant='ghost'
          aria-label={cycle.isFavorite ? t('unfavorite') : t('favorite')}
          aria-pressed={cycle.isFavorite}
          disabled={pending}
          onClick={() => run(() => setCycleFavoriteAction(scope, cycle.id, !cycle.isFavorite))}
        >
          <StarIcon
            weight={cycle.isFavorite ? 'fill' : 'regular'}
            className={cn(cycle.isFavorite && 'text-amber-500')}
          />
        </Button>
      )}
      {canEdit && (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button size='icon-sm' variant='ghost' aria-label={t('actionsFor', { name: cycle.name })}>
                <DotsThreeIcon />
              </Button>
            }
          />
          <DropdownMenuContent align='end'>
            {!archived && (
              <DropdownMenuItem onClick={onEdit}>
                <PencilSimpleIcon />
                {tc('edit')}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              disabled={!archived && cycle.status !== 'COMPLETED'}
              title={!archived && cycle.status !== 'COMPLETED' ? t('archiveHint') : undefined}
              onClick={() =>
                run(
                  () => setCycleArchivedAction(scope, cycle.id, !archived),
                  () => archived && router.push(linkto.projectCycles(scope.slug, scope.projectId))
                )
              }
            >
              {archived ? <ArrowCounterClockwiseIcon /> : <ArchiveIcon />}
              {archived ? t('restore') : t('archive')}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant='destructive' onClick={() => setDeleting(true)}>
              <TrashIcon />
              {tc('delete')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={t('deleteTitle', { name: cycle.name })}
        description={t('deleteDescription')}
        confirmLabel={tc('delete')}
        pending={pending}
        onConfirm={() =>
          run(
            () => deleteCycleAction(scope, cycle.id),
            () => setDeleting(false)
          )
        }
      />
    </Item>
  )
}

/** Create or edit a cycle; requires both dates or neither. */
export function CycleDialog({ scope, cycle, onClose }: { scope: Scope; cycle: CycleView | null; onClose: () => void }) {
  const t = useTranslations('cycle')
  const tc = useTranslations('common')
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [name, setName] = useState(cycle?.name ?? '')
  const [description, setDescription] = useState(cycle?.description ?? '')
  const [startDate, setStartDate] = useState<string | null>(cycle?.startDate ?? null)
  const [endDate, setEndDate] = useState<string | null>(cycle?.endDate ?? null)
  const datesOk = Boolean(startDate) === Boolean(endDate) && (!startDate || !endDate || startDate <= endDate)

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className='sm:max-w-lg'>
        <form
          className='space-y-4'
          onSubmit={event => {
            event.preventDefault()
            const input = { name: name.trim(), description, start_date: startDate, end_date: endDate }
            if (cycle) run(() => updateCycleAction(scope, cycle.id, input), onClose)
            else
              run(
                () => createCycleAction(scope, input),
                id => {
                  onClose()
                  router.push(linkto.projectCycle(scope.slug, scope.projectId, id))
                }
              )
          }}
        >
          <DialogHeader>
            <DialogTitle>{cycle ? t('editTitle') : t('create')}</DialogTitle>
          </DialogHeader>
          <div className='space-y-1.5'>
            <Label htmlFor='cycle-name'>{tc('name')}</Label>
            <Input
              id='cycle-name'
              required
              autoFocus
              maxLength={255}
              value={name}
              onChange={event => setName(event.target.value)}
            />
          </div>
          <div className='space-y-1.5'>
            <Label htmlFor='cycle-description'>{tc('description')}</Label>
            <Textarea
              id='cycle-description'
              value={description}
              onChange={event => setDescription(event.target.value)}
            />
          </div>
          <div className='flex flex-wrap gap-2'>
            <DatePicker kind='start' appearance='chip' value={startDate} max={endDate} onChange={setStartDate} />
            <DatePicker
              kind='due'
              appearance='chip'
              label={t('endDate')}
              value={endDate}
              min={startDate}
              onChange={setEndDate}
            />
          </div>
          {!datesOk && <p className='text-xs text-destructive'>{t('datesHint')}</p>}
          <DialogFooter>
            <Button type='button' variant='secondary' onClick={onClose}>
              {tc('cancel')}
            </Button>
            <Button type='submit' disabled={pending || !name.trim() || !datesOk}>
              {cycle ? tc('save') : t('create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
