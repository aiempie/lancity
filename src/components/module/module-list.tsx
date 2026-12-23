'use client'

import {
  ArchiveIcon,
  CheckIcon,
  ArrowCounterClockwiseIcon,
  DotsThreeIcon,
  PencilSimpleIcon,
  PlusIcon,
  StarIcon,
  TrashIcon
} from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { DatePicker, MembersPicker, OptionPicker, useDayLabel } from '@/components/issue/pickers'
import { useIssueView } from '@/components/issue/view-context'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/custom/confirm-dialog'
import { Link } from '@/components/ui/custom/link'
import { LinkTabs } from '@/components/ui/custom/link-tabs'
import { SelectField } from '@/components/ui/custom/select-field'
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
import { MemberAvatar } from '@/components/workspace/logos'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { cn } from '@/lib/utils'
import { getProjectIssuesAction } from '@/server/web/actions/issue'
import {
  addModuleIssuesAction,
  createModuleAction,
  deleteModuleAction,
  setModuleArchivedAction,
  setModuleFavoriteAction,
  updateModuleAction
} from '@/server/web/actions/module'
import {
  MODULE_STATUSES,
  type IssueRow,
  type MemberOption,
  type ModuleStatus,
  type ModuleView
} from '@/types/issue/view-schema'

type Scope = { slug: string; projectId: number }

/**
 * Module progress ring: completed work items over the scope, cancelled ones left out (rounded down). A
 * finished ring shows a check; a module marked completed before reaching 100% shows "!".
 */
function Progress({ module }: { module: ModuleView }) {
  const t = useTranslations('module')
  const scope = Math.max(module.totalIssues - module.cancelledIssues, 0)
  const done = Math.min(module.completedIssues, scope)
  const percent = scope > 0 ? Math.floor((done * 100) / scope) : 0
  const radius = 13
  const length = 2 * Math.PI * radius
  return (
    <span
      role='img'
      aria-label={t('progress', { done, total: scope })}
      title={t('progress', { done, total: scope })}
      className='relative inline-flex size-[30px] shrink-0 items-center justify-center'
    >
      <svg viewBox='0 0 30 30' className='absolute inset-0 -rotate-90' aria-hidden>
        <circle cx='15' cy='15' r={radius} fill='none' strokeWidth='3' className='stroke-muted' />
        <circle
          cx='15'
          cy='15'
          r={radius}
          fill='none'
          strokeWidth='3'
          strokeLinecap='round'
          strokeDasharray={length}
          strokeDashoffset={length * (1 - percent / 100)}
          className='stroke-primary'
        />
      </svg>
      {percent === 100 ? (
        <CheckIcon className='size-3 text-primary' />
      ) : module.status === 'completed' ? (
        <span className='text-xs text-primary'>!</span>
      ) : (
        <span className='text-[9px] text-muted-foreground'>{`${percent}%`}</span>
      )}
    </span>
  )
}

/** Module list (or the archived modules), with status, lead, dates and progress. */
export function ModuleList({
  scope,
  modules,
  members,
  archived,
  canEdit
}: {
  scope: Scope
  modules: ModuleView[]
  members: MemberOption[]
  archived: boolean
  canEdit: boolean
}) {
  const t = useTranslations('module')
  const [editing, setEditing] = useState<ModuleView | 'new' | null>(null)
  return (
    <div className='flex flex-col gap-4 p-4 md:p-6'>
      <div className='flex items-center gap-2 border-b'>
        <LinkTabs
          label={t('tabs')}
          items={[false, true].map(value => ({
            key: String(value),
            href: linkto.projectModules(scope.slug, scope.projectId, value),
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
      {modules.length === 0 ? (
        <p className='rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground'>
          {archived ? t('noArchived') : t('empty')}
        </p>
      ) : (
        <ItemGroup render={<ul />} className='gap-0 rounded-lg border'>
          {modules.map(module => (
            <ModuleRow
              key={module.id}
              scope={scope}
              module={module}
              members={members}
              canEdit={canEdit}
              onEdit={() => setEditing(module)}
            />
          ))}
        </ItemGroup>
      )}
      {editing && (
        <ModuleDialog
          scope={scope}
          module={editing === 'new' ? null : editing}
          members={members}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

function ModuleRow({
  scope,
  module,
  members,
  canEdit,
  onEdit
}: {
  scope: Scope
  module: ModuleView
  members: MemberOption[]
  canEdit: boolean
  onEdit: () => void
}) {
  const t = useTranslations('module')
  const tc = useTranslations('common')
  const day = useDayLabel()
  const { pending, run } = useServerAction()
  const [deleting, setDeleting] = useState(false)
  const lead = members.find(member => member.id === module.leadId)
  const archived = Boolean(module.archivedAt)
  const closed = module.status === 'completed' || module.status === 'cancelled'
  return (
    <Item render={<li />} variant='row' className='gap-3'>
      <Progress module={module} />
      <div className='min-w-0 flex-1'>
        <Link
          href={linkto.projectModule(scope.slug, scope.projectId, module.id)}
          className='block truncate font-medium hover:underline'
        >
          {module.name}
        </Link>
        <p className='text-xs text-muted-foreground'>
          {module.startDate || module.targetDate
            ? `${module.startDate ? day(module.startDate, true) : '…'} – ${module.targetDate ? day(module.targetDate, true) : '…'}`
            : t('noDates')}
        </p>
      </div>

      <Badge variant='secondary' className='rounded-md px-1.5'>
        {t(`status.${module.status}`)}
      </Badge>
      {lead && <MemberAvatar name={lead.name} image={lead.image} />}
      {canEdit && !archived && (
        <Button
          size='icon-sm'
          variant='ghost'
          aria-label={module.isFavorite ? t('unfavorite') : t('favorite')}
          aria-pressed={module.isFavorite}
          disabled={pending}
          onClick={() => run(() => setModuleFavoriteAction(scope, module.id, !module.isFavorite))}
        >
          <StarIcon
            weight={module.isFavorite ? 'fill' : 'regular'}
            className={cn(module.isFavorite && 'text-amber-500')}
          />
        </Button>
      )}
      {canEdit && (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button size='icon-sm' variant='ghost' aria-label={t('actionsFor', { name: module.name })}>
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
              disabled={!archived && !closed}
              title={!archived && !closed ? t('archiveHint') : undefined}
              onClick={() => run(() => setModuleArchivedAction(scope, module.id, !archived))}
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
        title={t('deleteTitle', { name: module.name })}
        description={t('deleteDescription')}
        confirmLabel={tc('delete')}
        pending={pending}
        onConfirm={() =>
          run(
            () => deleteModuleAction(scope, module.id),
            () => setDeleting(false)
          )
        }
      />
    </Item>
  )
}

export function ModuleDialog({
  scope,
  module,
  members,
  onClose
}: {
  scope: Scope
  module: ModuleView | null
  members: MemberOption[]
  onClose: () => void
}) {
  const t = useTranslations('module')
  const tc = useTranslations('common')
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [name, setName] = useState(module?.name ?? '')
  const [description, setDescription] = useState(module?.description ?? '')
  const [status, setStatus] = useState<ModuleStatus>(module?.status ?? 'backlog')
  const [startDate, setStartDate] = useState<string | null>(module?.startDate ?? null)
  const [targetDate, setTargetDate] = useState<string | null>(module?.targetDate ?? null)
  const [lead, setLead] = useState<number[]>(module?.leadId ? [module.leadId] : [])
  const [memberIds, setMemberIds] = useState<number[]>(module?.memberIds ?? [])
  const datesOk = !startDate || !targetDate || startDate <= targetDate

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className='sm:max-w-lg'>
        <form
          className='space-y-4'
          onSubmit={event => {
            event.preventDefault()
            const input = {
              name: name.trim(),
              description,
              status,
              start_date: startDate,
              target_date: targetDate,
              lead_id: lead.at(-1) ?? null,
              member_ids: memberIds
            }
            if (module) run(() => updateModuleAction(scope, module.id, input), onClose)
            else
              run(
                () => createModuleAction(scope, input),
                id => {
                  onClose()
                  router.push(linkto.projectModule(scope.slug, scope.projectId, id))
                }
              )
          }}
        >
          <DialogHeader>
            <DialogTitle>{module ? t('editTitle') : t('create')}</DialogTitle>
          </DialogHeader>
          <div className='space-y-1.5'>
            <Label htmlFor='module-name'>{tc('name')}</Label>
            <Input
              id='module-name'
              required
              autoFocus
              maxLength={255}
              value={name}
              onChange={e => setName(e.target.value)}
            />
          </div>
          <div className='space-y-1.5'>
            <Label htmlFor='module-description'>{tc('description')}</Label>
            <Textarea id='module-description' value={description} onChange={e => setDescription(e.target.value)} />
          </div>
          <div className='grid gap-3 sm:grid-cols-2'>
            <div className='space-y-1.5'>
              <Label htmlFor='module-status'>{t('statusLabel')}</Label>
              <SelectField
                id='module-status'
                value={status}
                onValueChange={value => setStatus(value as ModuleStatus)}
                items={MODULE_STATUSES.map(value => ({ value, label: t(`status.${value}`) }))}
              />
            </div>
            <div className='flex flex-wrap items-end gap-2'>
              <DatePicker kind='start' value={startDate} max={targetDate} onChange={setStartDate} />
              <DatePicker
                kind='due'
                label={t('targetDate')}
                value={targetDate}
                min={startDate}
                onChange={setTargetDate}
              />
            </div>
          </div>
          <div className='flex flex-wrap gap-2'>
            <MembersPicker
              appearance='field'
              label={t('lead')}
              placeholder={t('lead')}
              members={members}
              value={lead}
              onChange={ids => setLead(ids.slice(-1))}
            />
            <MembersPicker
              appearance='field'
              label={t('members')}
              placeholder={t('members')}
              members={members}
              value={memberIds}
              onChange={setMemberIds}
            />
          </div>
          {!datesOk && <p className='text-xs text-destructive'>{t('datesHint')}</p>}
          <DialogFooter>
            <Button type='button' variant='secondary' onClick={onClose}>
              {tc('cancel')}
            </Button>
            <Button type='submit' disabled={pending || !name.trim() || !datesOk}>
              {module ? tc('save') : t('create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Header of a module page: status, dates, progress, "Add existing work item" and edit. */
export function ModuleSummary({ module }: { module: ModuleView }) {
  const t = useTranslations('module')
  const tc = useTranslations('common')
  const day = useDayLabel()
  const { slug, project, issues, canEdit, identifierOf, options } = useIssueView()
  const { run } = useServerAction()
  const [editing, setEditing] = useState(false)
  const scope = { slug, projectId: project.id }
  const [projectIssues, setProjectIssues] = useState<{ projectId: number; rows: IssueRow[] } | null>(null)
  const inModule = new Set(issues.map(issue => issue.id))
  const candidates = (projectIssues?.projectId === project.id ? projectIssues.rows : []).filter(
    issue => issue.id > 0 && !issue.moduleIds.includes(module.id) && !inModule.has(issue.id)
  )
  return (
    <div className='flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-2 text-sm'>
      <Badge variant='secondary' className='rounded-md px-1.5'>
        {t(`status.${module.status}`)}
      </Badge>
      <span className='text-muted-foreground'>
        {module.startDate || module.targetDate
          ? `${module.startDate ? day(module.startDate, true) : '…'} – ${module.targetDate ? day(module.targetDate, true) : '…'}`
          : t('noDates')}
      </span>
      <Progress module={module} />
      {canEdit && (
        <div className='ml-auto flex items-center gap-2'>
          <OptionPicker
            appearance='chip'
            label={t('addExisting')}
            searchPlaceholder={t('searchWorkItems')}
            selected={[]}
            onOpenChange={open => {
              if (!open) return
              setProjectIssues(null)
              run(
                () => getProjectIssuesAction(scope),
                rows => setProjectIssues({ projectId: project.id, rows })
              )
            }}
            onChange={([id]) => run(() => addModuleIssuesAction(scope, module.id, [Number(id)]))}
            items={candidates.map(issue => ({
              value: String(issue.id),
              label: `${identifierOf(issue)} ${issue.name}`
            }))}
            trigger={
              <>
                <PlusIcon className='size-3' />
                {t('addExisting')}
              </>
            }
          />
          <Button size='sm' variant='secondary' onClick={() => setEditing(true)}>
            <PencilSimpleIcon />
            {tc('edit')}
          </Button>
        </div>
      )}
      {editing && (
        <ModuleDialog scope={scope} module={module} members={options.members} onClose={() => setEditing(false)} />
      )}
    </div>
  )
}
