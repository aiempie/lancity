'use client'

import {
  ArchiveIcon,
  ArrowCounterClockwiseIcon,
  ArrowsOutSimpleIcon,
  DotsThreeIcon,
  LinkIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
  TreeStructureIcon,
  XIcon
} from '@phosphor-icons/react'
import { useFormatter, useNow, useTranslations } from 'next-intl'
import { useEffect, useOptimistic, useRef, useState, useSyncExternalStore, useTransition, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/custom/confirm-dialog'
import { Link } from '@/components/ui/custom/link'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Item, ItemGroup } from '@/components/ui/item'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { MemberAvatar } from '@/components/workspace/logos'
import { getErrorMessage } from '@/data/i18n/config'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { applyIssuePatch, type ViewOptions } from '@/lib/issue/view'
import { cn } from '@/lib/utils'
import {
  addSubIssuesAction,
  archiveIssueAction,
  createCommentAction,
  createIssueAction,
  deleteCommentAction,
  deleteIssueAction,
  restoreIssueAction,
  setCommentReactionAction,
  setIssueReactionAction,
  updateCommentAction,
  updateIssueAction
} from '@/server/web/actions/issue'
import { addCycleIssuesAction, removeCycleIssueAction } from '@/server/web/actions/cycle'
import { addModuleIssuesAction, removeModuleIssueAction } from '@/server/web/actions/module'
import type { ActionResult } from '@/types/common/schema'
import { EFileAssetType } from '@/types/editor/schema'
import type {
  IssueActivityView,
  IssueCommentView,
  IssueDetailData,
  IssueRow,
  UpdateIssueInput
} from '@/types/issue/view-schema'
import { hasEditorContent, hasPendingUploads, IssueTextEditor, type EditorScope } from './description-editor'
import { StateGroupIcon } from './icons'
import { AttachmentsSection, LinksSection, ReactionBar, RelationsSection, SubscribeButton } from './issue-extras'
import {
  DatePicker,
  EstimatePicker,
  LabelsPicker,
  MembersPicker,
  OptionPicker,
  PriorityPicker,
  StatePicker
} from './pickers'

export type IssueDetailProps = {
  slug: string
  project: { id: number; name: string; identifier: string }
  options: ViewOptions
  canEdit: boolean
  /** Project admins may delete anyone's attachment. */
  isAdmin?: boolean
  currentUserId: number
  data: IssueDetailData
  /** Issues of the project, for the parent and "add existing sub-issue" pickers. */
  projectIssues: IssueRow[]
  mode: 'page' | 'peek'
  onClose?: () => void
}

function useRunAction() {
  const te = useTranslations('errors')
  const [pending, startTransition] = useTransition()
  return {
    pending,
    run(action: () => Promise<ActionResult<unknown>>, onSuccess?: () => void) {
      startTransition(async () => {
        const result = await action()
        if (result.ok) onSuccess?.()
        else toast.error(getErrorMessage(te, result.error))
      })
    }
  }
}

/** Plane's work item detail, shared by `/:slug/browse/PROJ-12` and the peek view of the issue layouts. */
export function IssueDetail(props: IssueDetailProps) {
  const { slug, project, data, mode, onClose } = props
  const t = useTranslations('issue')
  const [issue, patchLocal] = useOptimistic(data.issue, (current, patch: UpdateIssueInput) => ({
    ...current,
    ...applyIssuePatch(current, patch)
  }))
  const [, startTransition] = useTransition()
  const te = useTranslations('errors')
  const archived = Boolean(issue.archivedAt)
  const canEdit = props.canEdit && !archived
  const scope = { slug, projectId: project.id }
  const identifier = `${project.identifier}-${issue.sequenceId}`

  function update(patch: UpdateIssueInput) {
    startTransition(async () => {
      patchLocal(patch)
      const result = await updateIssueAction(scope, issue.id, patch)
      if (!result.ok) toast.error(getErrorMessage(te, result.error))
    })
  }

  const main = (
    <div className='min-w-0 flex-1 space-y-6'>
      {archived && <ArchivedBanner {...props} />}
      <TitleField value={issue.name} editable={canEdit} onSave={name => update({ name })} />
      <DescriptionField {...props} canEdit={canEdit} issueId={issue.id} initialValue={issue.descriptionHtml} />
      <ReactionBar
        reactions={data.reactions}
        currentUserId={props.currentUserId}
        members={props.options.members}
        disabled={!props.canEdit}
        onToggle={async (code, on) => {
          const result = await setIssueReactionAction(scope, issue.id, code, on)
          if (!result.ok) toast.error(getErrorMessage(te, result.error))
          return result.ok
        }}
      />
      <SubIssues {...props} canEdit={canEdit} />
      <RelationsSection
        scope={scope}
        issueId={issue.id}
        relations={data.relations}
        states={props.options.states}
        canEdit={canEdit}
        candidates={props.projectIssues
          .filter(item => item.id > 0)
          .map(item => ({ id: item.id, label: `${project.identifier}-${item.sequenceId} ${item.name}` }))}
      />
      <LinksSection scope={scope} issueId={issue.id} links={data.links} canEdit={canEdit} />
      <AttachmentsSection
        scope={scope}
        issueId={issue.id}
        attachments={data.attachments}
        members={props.options.members}
        currentUserId={props.currentUserId}
        canEdit={canEdit}
        isAdmin={Boolean(props.isAdmin)}
      />
      <Activity {...props} canEdit={canEdit} />
    </div>
  )
  const sidebar = (
    <Properties
      {...props}
      issue={issue}
      canEdit={canEdit}
      onChange={update}
      className={mode === 'page' ? 'w-full shrink-0 lg:w-80' : 'w-full'}
    />
  )

  return (
    <div className='flex min-h-0 flex-1 flex-col'>
      <div className='flex shrink-0 items-center gap-2 border-b px-4 py-2'>
        {mode === 'peek' && <span className='font-mono text-sm text-muted-foreground'>{identifier}</span>}
        <div className='ml-auto flex items-center gap-1'>
          {mode === 'peek' && (
            <Button
              size='icon-sm'
              variant='ghost'
              aria-label={t('detail.openFull')}
              title={t('detail.openFull')}
              nativeButton={false}
              render={<Link href={linkto.workItem(slug, identifier)} />}
            >
              <ArrowsOutSimpleIcon />
            </Button>
          )}
          <SubscribeButton scope={scope} issueId={issue.id} subscribed={data.subscribed} />
          <DetailMenu {...props} issue={issue} identifier={identifier} />
          {mode === 'peek' && (
            <Button size='icon-sm' variant='ghost' aria-label={t('detail.close')} onClick={onClose}>
              <XIcon />
            </Button>
          )}
        </div>
      </div>
      <div
        className={cn(
          'min-h-0 flex-1 overflow-y-auto',
          mode === 'page' && 'flex flex-col gap-8 p-4 md:p-8 lg:flex-row lg:items-start'
        )}
      >
        {mode === 'page' ? (
          <>
            {main}
            <div className='lg:sticky lg:top-0'>{sidebar}</div>
          </>
        ) : (
          <div className='space-y-6 p-4'>
            {sidebar}
            {main}
          </div>
        )}
      </div>
    </div>
  )
}

function ArchivedBanner({ slug, project, data, canEdit }: IssueDetailProps) {
  const t = useTranslations('issue')
  const { pending, run } = useRunAction()
  return (
    <div className='flex items-center gap-3 rounded-lg border bg-muted/50 px-3 py-2 text-sm'>
      <ArchiveIcon className='shrink-0 text-muted-foreground' />
      <span className='flex-1'>{t('detail.archived')}</span>
      {canEdit && (
        <Button
          size='sm'
          variant='secondary'
          disabled={pending}
          onClick={() => run(() => restoreIssueAction({ slug, projectId: project.id }, data.issue.id))}
        >
          <ArrowCounterClockwiseIcon />
          {t('detail.restore')}
        </Button>
      )}
    </div>
  )
}

function DetailMenu({
  slug,
  project,
  options,
  canEdit,
  mode,
  onClose,
  issue,
  identifier
}: IssueDetailProps & { issue: IssueDetailData['issue']; identifier: string }) {
  const t = useTranslations('issue')
  const tc = useTranslations('common')
  const router = useRouter()
  const { pending, run } = useRunAction()
  const [confirming, setConfirming] = useState(false)
  const scope = { slug, projectId: project.id }
  const group = options.states.find(state => state.id === issue.stateId)?.group
  const leave = () => (mode === 'peek' ? onClose?.() : router.push(linkto.projectIssues(slug, project.id)))
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button size='icon-sm' variant='ghost' aria-label={t('actionsFor', { id: identifier })}>
              <DotsThreeIcon />
            </Button>
          }
        />
        <DropdownMenuContent align='end'>
          <DropdownMenuItem
            onClick={() => {
              void navigator.clipboard.writeText(
                new URL(linkto.workItem(slug, identifier), window.location.origin).href
              )
              toast.success(tc('linkCopied'))
            }}
          >
            <LinkIcon />
            {tc('copyLink')}
          </DropdownMenuItem>
          {canEdit && !issue.archivedAt && (
            <>
              <DropdownMenuItem
                disabled={group !== 'completed' && group !== 'cancelled'}
                title={group !== 'completed' && group !== 'cancelled' ? t('archiveHint') : undefined}
                onClick={() => run(() => archiveIssueAction(scope, issue.id))}
              >
                <ArchiveIcon />
                {t('archive')}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant='destructive' onClick={() => setConfirming(true)}>
                <TrashIcon />
                {tc('delete')}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t('deleteTitle', { id: identifier })}
        description={t('deleteDescription')}
        confirmLabel={tc('delete')}
        pending={pending}
        onConfirm={() => run(() => deleteIssueAction(scope, issue.id), leave)}
      />
    </>
  )
}

/** The title, edited in place and saved when the field loses focus or on Enter. */
function TitleField({ value, editable, onSave }: { value: string; editable: boolean; onSave: (name: string) => void }) {
  const t = useTranslations('issue')
  const [draft, setDraft] = useState(value)
  const [previous, setPrevious] = useState(value)
  if (previous !== value) {
    setPrevious(value)
    setDraft(value)
  }
  const save = () => {
    const name = draft.trim()
    if (!name) return setDraft(value)
    if (name !== value) onSave(name)
  }
  return (
    <Textarea
      aria-label={t('properties.title')}
      readOnly={!editable}
      rows={1}
      maxLength={255}
      value={draft}
      onChange={event => setDraft(event.target.value.replace(/\n/g, ' '))}
      onBlur={save}
      onKeyDown={event => {
        if (event.key === 'Enter') {
          event.preventDefault()
          event.currentTarget.blur()
        }
      }}
      className='min-h-0 resize-none rounded-md border-0 bg-transparent px-1 py-0.5 text-2xl font-semibold shadow-none hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:ring-0 md:text-2xl dark:bg-transparent'
    />
  )
}

/** Plane saves the description shortly after the user stops typing. */
function DescriptionField({
  slug,
  project,
  options,
  canEdit,
  issueId,
  initialValue
}: IssueDetailProps & { issueId: number; initialValue: string }) {
  const t = useTranslations('issue')
  const te = useTranslations('errors')
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved'>('idle')
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const latest = useRef<string | null>(null)

  const flush = async () => {
    clearTimeout(timer.current)
    const html = latest.current
    if (html === null) return
    latest.current = null
    setStatus('saving')
    const result = await updateIssueAction({ slug, projectId: project.id }, issueId, {
      descriptionHtml: html || '<p></p>'
    })
    if (!result.ok) toast.error(getErrorMessage(te, result.error))
    setStatus(result.ok ? 'saved' : 'idle')
  }
  const flushRef = useRef(flush)
  useEffect(() => {
    flushRef.current = flush
  })
  // Save pending edits when the issue is closed or the page is left.
  useEffect(() => () => void flushRef.current(), [])

  return (
    <section aria-label={t('detail.description')} className='space-y-1'>
      <IssueTextEditor
        key={issueId}
        id={`issue-description-${issueId}`}
        variant='rich'
        scope={{
          workspaceSlug: slug,
          projectId: project.id,
          entityType: EFileAssetType.ISSUE_DESCRIPTION,
          entityId: issueId
        }}
        members={options.members}
        initialValue={initialValue}
        editable={canEdit}
        placeholder={t('descriptionPlaceholder')}
        onChange={html => {
          latest.current = html
          clearTimeout(timer.current)
          timer.current = setTimeout(() => void flushRef.current(), 1000)
        }}
        className='rounded-md px-1'
      />
      <p aria-live='polite' className='h-4 px-1 text-xs text-muted-foreground'>
        {status === 'saving' ? t('detail.saving') : status === 'saved' ? t('detail.saved') : ''}
      </p>
    </section>
  )
}

function Properties({
  issue,
  options,
  canEdit,
  onChange,
  projectIssues,
  project,
  slug,
  className
}: IssueDetailProps & {
  issue: IssueDetailData['issue']
  onChange: (patch: UpdateIssueInput) => void
  className?: string
}) {
  const t = useTranslations('issue')
  const format = useFormatter()
  const { run } = useRunAction()
  const scope = { slug, projectId: project.id }
  const creator = options.members.find(member => member.id === issue.createdBy)
  const parent = projectIssues.find(item => item.id === issue.parentId)
  // A parent can't be the issue itself or one of its descendants.
  const descendants = new Set<number>([issue.id])
  for (let grew = true; grew;) {
    grew = false
    for (const item of projectIssues)
      if (item.parentId && descendants.has(item.parentId) && !descendants.has(item.id)) {
        descendants.add(item.id)
        grew = true
      }
  }
  const row = (label: string, control: ReactNode) => (
    <div className='grid grid-cols-[7.5rem_1fr] items-center gap-2'>
      <span className='text-sm text-muted-foreground'>{label}</span>
      <div className='min-w-0'>{control}</div>
    </div>
  )
  return (
    <section aria-label={t('detail.properties')} className={cn('space-y-1 rounded-lg border p-3', className)}>
      {row(
        t('properties.state'),
        <StatePicker
          appearance='field'
          states={options.states}
          value={issue.stateId}
          disabled={!canEdit}
          onChange={stateId => onChange({ stateId })}
        />
      )}
      {row(
        t('properties.assignees'),
        <MembersPicker
          appearance='field'
          members={options.members}
          value={issue.assigneeIds}
          disabled={!canEdit}
          onChange={assigneeIds => onChange({ assigneeIds })}
        />
      )}
      {row(
        t('properties.priority'),
        <PriorityPicker
          appearance='field'
          value={issue.priority}
          disabled={!canEdit}
          onChange={priority => onChange({ priority })}
        />
      )}
      {options.estimate &&
        row(
          t('properties.estimate'),
          <EstimatePicker
            appearance='field'
            estimate={options.estimate}
            value={issue.estimatePointId}
            disabled={!canEdit}
            onChange={estimatePointId => onChange({ estimatePointId })}
          />
        )}
      {row(
        t('properties.labels'),
        <LabelsPicker
          appearance='field'
          labels={options.labels}
          value={issue.labelIds}
          disabled={!canEdit}
          onChange={labelIds => onChange({ labelIds })}
        />
      )}
      {row(
        t('properties.startDate'),
        <DatePicker
          appearance='field'
          kind='start'
          value={issue.startDate}
          max={issue.targetDate}
          disabled={!canEdit}
          onChange={startDate => onChange({ startDate })}
        />
      )}
      {row(
        t('properties.dueDate'),
        <DatePicker
          appearance='field'
          kind='due'
          value={issue.targetDate}
          min={issue.startDate}
          disabled={!canEdit}
          onChange={targetDate => onChange({ targetDate })}
        />
      )}
      {options.cycles &&
        row(
          t('cycle'),
          <OptionPicker
            appearance='field'
            disabled={!canEdit}
            label={t('cycle')}
            searchPlaceholder={t('detail.searchWorkItems')}
            selected={issue.cycleId ? [String(issue.cycleId)] : ['none']}
            onChange={([next]) =>
              run(() =>
                next === 'none'
                  ? removeCycleIssueAction(scope, issue.cycleId, issue.id)
                  : addCycleIssuesAction(scope, Number(next), [issue.id])
              )
            }
            items={[
              { value: 'none', label: t('noCycle') },
              ...options.cycles
                .filter(cycle => cycle.status !== 'COMPLETED' || cycle.id === issue.cycleId)
                .map(cycle => ({ value: String(cycle.id), label: cycle.name }))
            ]}
            trigger={
              <span className={cn('truncate', !issue.cycleId && 'text-muted-foreground')}>
                {options.cycles.find(cycle => cycle.id === issue.cycleId)?.name ?? t('noCycle')}
              </span>
            }
          />
        )}
      {options.modules &&
        row(
          t('modules'),
          <OptionPicker
            multiple
            appearance='field'
            disabled={!canEdit}
            label={t('modules')}
            searchPlaceholder={t('detail.searchWorkItems')}
            selected={issue.moduleIds.map(String)}
            onChange={next => {
              const ids = next.map(Number)
              const added = ids.find(id => !issue.moduleIds.includes(id))
              const removed = issue.moduleIds.find(id => !ids.includes(id))
              if (added) run(() => addModuleIssuesAction(scope, added, [issue.id]))
              if (removed) run(() => removeModuleIssueAction(scope, removed, issue.id))
            }}
            items={options.modules.map(item => ({ value: String(item.id), label: item.name }))}
            trigger={
              <span className={cn('truncate', !issue.moduleIds.length && 'text-muted-foreground')}>
                {issue.moduleIds.length
                  ? issue.moduleIds.map(id => options.modules?.find(item => item.id === id)?.name ?? '').join(', ')
                  : t('noModule')}
              </span>
            }
          />
        )}
      {row(
        t('properties.parent'),
        <OptionPicker
          appearance='field'
          disabled={!canEdit}
          label={t('properties.parent')}
          searchPlaceholder={t('detail.searchWorkItems')}
          selected={issue.parentId ? [String(issue.parentId)] : []}
          onChange={([next]) => onChange({ parentId: next === 'none' ? null : Number(next) })}
          items={[
            ...(issue.parentId ? [{ value: 'none', label: t('detail.removeParent') }] : []),
            ...projectIssues
              .filter(item => !descendants.has(item.id) && item.id > 0)
              .map(item => ({
                value: String(item.id),
                label: `${project.identifier}-${item.sequenceId} ${item.name}`
              }))
          ]}
          trigger={
            parent ? (
              <span className='truncate'>
                <span className='font-mono text-xs text-muted-foreground'>
                  {project.identifier}-{parent.sequenceId}
                </span>{' '}
                {parent.name}
              </span>
            ) : (
              <span className='text-muted-foreground'>{t('detail.addParent')}</span>
            )
          }
        />
      )}
      {row(
        t('properties.createdBy'),
        <span className='flex items-center gap-1.5 px-2 text-sm'>
          {creator && <MemberAvatar name={creator.name} image={creator.image} />}
          <span className='truncate'>{creator?.name ?? t('unknownMember')}</span>
        </span>
      )}
      {row(
        t('properties.createdOn'),
        <span className='px-2 text-sm'>{format.dateTime(new Date(issue.createdAt), { dateStyle: 'medium' })}</span>
      )}
    </section>
  )
}

function SubIssues({ slug, project, options, canEdit, data, projectIssues }: IssueDetailProps) {
  const t = useTranslations('issue')
  const { pending, run } = useRunAction()
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const scope = { slug, projectId: project.id }
  const parentId = data.issue.id
  const done = data.subIssues.filter(item => {
    const group = options.states.find(state => state.id === item.stateId)?.group
    return group === 'completed' || group === 'cancelled'
  }).length
  // Existing issues that can become children: not this issue, not its ancestors, not already a child.
  const ancestors = new Set<number>()
  for (let id = data.issue.parentId; id && !ancestors.has(id);) {
    ancestors.add(id)
    id = projectIssues.find(item => item.id === id)?.parentId ?? null
  }
  const candidates = projectIssues.filter(
    item => item.id > 0 && item.id !== parentId && item.parentId !== parentId && !ancestors.has(item.id)
  )

  return (
    <section aria-labelledby={`sub-issues-${parentId}`} className='space-y-2'>
      <div className='flex items-center gap-2'>
        <h2 id={`sub-issues-${parentId}`} className='flex items-center gap-1.5 text-sm font-semibold whitespace-nowrap'>
          <TreeStructureIcon />
          {t('properties.subIssues')}
        </h2>
        {data.subIssues.length > 0 && (
          <span className='text-xs text-muted-foreground'>
            {t('detail.subIssueProgress', { done, total: data.subIssues.length })}
          </span>
        )}
        {canEdit && (
          <div className='ml-auto flex items-center gap-1'>
            <Button size='sm' variant='ghost' onClick={() => setAdding(true)}>
              <PlusIcon />
              {t('detail.newSubIssue')}
            </Button>
            <OptionPicker
              appearance='chip'
              label={t('detail.addExisting')}
              searchPlaceholder={t('detail.searchWorkItems')}
              selected={[]}
              onChange={([id]) => run(() => addSubIssuesAction(scope, parentId, [Number(id)]))}
              items={candidates.map(item => ({
                value: String(item.id),
                label: `${project.identifier}-${item.sequenceId} ${item.name}`
              }))}
              trigger={<span>{t('detail.addExisting')}</span>}
            />
          </div>
        )}
      </div>
      <ItemGroup render={<ul />} className='gap-0 rounded-lg border empty:hidden'>
        {data.subIssues.map(item => (
          <Item render={<li />} variant='row' key={item.id} className='group gap-2 py-1.5 flex-nowrap'>
            <span className='w-16 shrink-0 font-mono text-xs text-muted-foreground'>
              {project.identifier}-{item.sequenceId}
            </span>
            <Link
              href={linkto.workItem(slug, `${project.identifier}-${item.sequenceId}`)}
              className='min-w-0 flex-1 truncate text-sm hover:underline'
            >
              {item.name}
            </Link>
            <StatePicker
              states={options.states}
              value={item.stateId}
              disabled={!canEdit}
              onChange={stateId => run(() => updateIssueAction(scope, item.id, { stateId }))}
            />
            <MembersPicker
              members={options.members}
              value={item.assigneeIds}
              disabled={!canEdit}
              onChange={assigneeIds => run(() => updateIssueAction(scope, item.id, { assigneeIds }))}
            />
            {canEdit && (
              <Button
                size='icon-xs'
                variant='ghost'
                aria-label={t('detail.removeSubIssue', { id: `${project.identifier}-${item.sequenceId}` })}
                title={t('detail.removeSubIssue', { id: `${project.identifier}-${item.sequenceId}` })}
                className='opacity-0 group-focus-within:opacity-100 group-hover:opacity-100'
                onClick={() => run(() => updateIssueAction(scope, item.id, { parentId: null }))}
              >
                <XIcon />
              </Button>
            )}
          </Item>
        ))}
      </ItemGroup>
      {adding && (
        <form
          className='flex items-center gap-2 rounded-lg border px-3 py-1.5'
          onSubmit={event => {
            event.preventDefault()
            const title = name.trim()
            if (!title) return
            run(
              () => createIssueAction(scope, { name: title, parentId }),
              () => setName('')
            )
          }}
        >
          <Input
            autoFocus
            aria-label={t('detail.newSubIssue')}
            placeholder={t('quickAddPlaceholder')}
            maxLength={255}
            value={name}
            disabled={pending}
            onChange={event => setName(event.target.value)}
            onKeyDown={event => event.key === 'Escape' && setAdding(false)}
            onBlur={() => !name.trim() && setAdding(false)}
            className='h-auto min-w-0 flex-1 rounded-none border-0 bg-transparent p-0 text-sm shadow-none focus-visible:ring-0 md:text-sm dark:bg-transparent'
          />
        </form>
      )}
    </section>
  )
}

type TimelineEntry =
  | { kind: 'comment'; at: string; comment: IssueCommentView }
  | { kind: 'activity'; at: string; entry: IssueActivityView }

function Activity(props: IssueDetailProps) {
  const { data, canEdit } = props
  const t = useTranslations('issue')
  const [filter, setFilter] = useState<'all' | 'comments' | 'updates'>('all')
  const timeline: TimelineEntry[] = [
    ...(filter === 'updates'
      ? []
      : data.comments.map(comment => ({ kind: 'comment' as const, at: comment.createdAt, comment }))),
    ...(filter === 'comments'
      ? []
      : data.activity.map(entry => ({ kind: 'activity' as const, at: entry.createdAt, entry })))
  ].sort((a, b) => a.at.localeCompare(b.at))
  return (
    <section aria-labelledby={`activity-${data.issue.id}`} className='space-y-3'>
      <div className='flex items-center gap-2'>
        <h2 id={`activity-${data.issue.id}`} className='text-sm font-semibold'>
          {t('detail.activity')}
        </h2>
        <ToggleGroup
          aria-label={t('detail.activityFilter')}
          variant='outline'
          size='xs'
          spacing={0}
          className='ml-auto'
          value={[filter]}
          onValueChange={([next]) => next && setFilter(next)}
        >
          {(['all', 'comments', 'updates'] as const).map(value => (
            <ToggleGroupItem key={value} value={value}>
              {t(`detail.filter.${value}`)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <ol className='space-y-3'>
        {timeline.map(item =>
          item.kind === 'comment' ? (
            <li key={`c-${item.comment.id}`}>
              <CommentItem {...props} comment={item.comment} />
            </li>
          ) : (
            <li key={`a-${item.entry.id}`}>
              <ActivityItem {...props} entry={item.entry} />
            </li>
          )
        )}
      </ol>
      {canEdit && <CommentComposer {...props} />}
    </section>
  )
}

const noSubscribe = () => () => {}

/** "5 minutes ago". The server and the first client render show the date instead, so hydration matches. */
export function RelativeTime({ at }: { at: string }) {
  const format = useFormatter()
  const now = useNow({ updateInterval: 60_000 })
  const hydrated = useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false
  )
  const date = new Date(at)
  const full = format.dateTime(date, { dateStyle: 'medium', timeStyle: 'short' })
  return (
    <time dateTime={at} title={full}>
      {hydrated ? format.relativeTime(date, now) : full}
    </time>
  )
}

function ActivityItem({ entry, options }: IssueDetailProps & { entry: IssueActivityView }) {
  const message = useActivityMessage()(entry, options)
  return (
    <div className='flex items-start gap-2 text-sm text-muted-foreground'>
      <MemberAvatar name={entry.actor?.name ?? '?'} image={entry.actor?.image} className='mt-0.5' />
      <p className='min-w-0 flex-1'>
        {message}{' '}
        <span className='text-xs'>
          · <RelativeTime at={entry.createdAt} />
        </span>
      </p>
    </div>
  )
}

/** Sentence for a history entry, from the field and values the activity job stores (Plane `issue_activity`). */
function useActivityMessage() {
  const t = useTranslations('issue.activity')
  const tp = useTranslations('issue.priority')
  const ti = useTranslations('issue')
  const label = useStoredDayLabel()
  return (entry: IssueActivityView, options: ViewOptions): ReactNode => {
    const value = entry.newValue ?? ''
    const old = entry.oldValue ?? ''
    const base = {
      actor: entry.actor?.name ?? ti('unknownMember'),
      b: (chunks: ReactNode) => <span className='font-medium text-foreground'>{chunks}</span>
    }
    if (entry.verb === 'created' && !entry.field) return t.rich('created', base)
    switch (entry.field) {
      case 'state': {
        const state = options.states.find(item => item.name === value)
        return t.rich('state', {
          ...base,
          value,
          icon: () => (state ? <StateGroupIcon group={state.group} color={state.color} className='inline' /> : null)
        })
      }
      case 'priority':
        return t.rich('priority', { ...base, value: isPriority(value) ? tp(value) : value })
      case 'assignees':
        return value ? t.rich('assigneeAdded', { ...base, value }) : t.rich('assigneeRemoved', { ...base, value: old })
      case 'labels':
        return value ? t.rich('labelAdded', { ...base, value }) : t.rich('labelRemoved', { ...base, value: old })
      case 'name':
        return t.rich('name', { ...base, value })
      case 'description':
        return t.rich('description', base)
      case 'start_date':
        return value ? t.rich('startDate', { ...base, value: label(value) }) : t.rich('startDateRemoved', base)
      case 'target_date':
        return value ? t.rich('dueDate', { ...base, value: label(value) }) : t.rich('dueDateRemoved', base)
      case 'parent':
        return value ? t.rich('parent', { ...base, value }) : t.rich('parentRemoved', base)
      case 'archived_at':
        return value ? t.rich('archived', base) : t.rich('restored', base)
      default:
        return t.rich('updated', { ...base, field: entry.field ?? '' })
    }
  }
}

const isPriority = (value: string): value is 'urgent' | 'high' | 'medium' | 'low' | 'none' =>
  ['urgent', 'high', 'medium', 'low', 'none'].includes(value)

/** Day label of a stored date value; the activity job stores `YYYY-MM-DD` or a timestamp. */
function useStoredDayLabel() {
  const format = useFormatter()
  return (value: string) => {
    const day = value.slice(0, 10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return value
    return format.dateTime(new Date(`${day}T00:00:00Z`), { timeZone: 'UTC', dateStyle: 'medium' })
  }
}

function CommentItem({
  slug,
  project,
  options,
  data,
  currentUserId,
  canEdit,
  comment
}: IssueDetailProps & { comment: IssueCommentView }) {
  const t = useTranslations('issue')
  const tc = useTranslations('common')
  const te = useTranslations('errors')
  const { pending, run } = useRunAction()
  const [editing, setEditing] = useState(false)
  const [html, setHtml] = useState(comment.html)
  const [deleting, setDeleting] = useState(false)
  const own = comment.actor?.id === currentUserId
  const scope = { slug, projectId: project.id }
  const editorScope: EditorScope = {
    workspaceSlug: slug,
    projectId: project.id,
    entityType: EFileAssetType.COMMENT_DESCRIPTION,
    entityId: comment.id
  }
  return (
    <article className='group rounded-lg border bg-card'>
      <header className='flex items-center gap-2 border-b px-3 py-1.5 text-sm'>
        <MemberAvatar name={comment.actor?.name ?? '?'} image={comment.actor?.image} />
        <span className='font-medium'>{comment.actor?.name ?? t('unknownMember')}</span>
        <span className='text-xs text-muted-foreground'>
          <RelativeTime at={comment.createdAt} />
          {comment.editedAt && ` · ${t('detail.edited')}`}
        </span>
        {own && canEdit && !editing && (
          <div className='ml-auto flex gap-1 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100'>
            <Button size='icon-xs' variant='secondary' aria-label={tc('edit')} onClick={() => setEditing(true)}>
              <PencilSimpleIcon />
            </Button>
            <Button size='icon-xs' variant='destructive' aria-label={tc('delete')} onClick={() => setDeleting(true)}>
              <TrashIcon />
            </Button>
          </div>
        )}
      </header>
      <div className='px-3 py-2'>
        <IssueTextEditor
          key={editing ? 'edit' : 'view'}
          id={`comment-${comment.id}-${editing ? 'edit' : 'view'}`}
          variant='lite'
          scope={editorScope}
          members={options.members}
          initialValue={comment.html}
          editable={editing}
          onChange={setHtml}
          className='min-h-0'
        />
        {!editing && (
          <div className='mt-1.5'>
            <ReactionBar
              reactions={comment.reactions}
              currentUserId={currentUserId}
              members={options.members}
              disabled={!canEdit}
              onToggle={async (code, on) => {
                const result = await setCommentReactionAction(scope, comment.id, code, on)
                if (!result.ok) toast.error(getErrorMessage(te, result.error))
                return result.ok
              }}
            />
          </div>
        )}
        {editing && (
          <div className='mt-2 flex justify-end gap-2'>
            <Button size='sm' variant='secondary' onClick={() => setEditing(false)}>
              {tc('cancel')}
            </Button>
            <Button
              size='sm'
              disabled={pending || !hasEditorContent(html) || hasPendingUploads(html)}
              onClick={() =>
                run(
                  () => updateCommentAction(scope, data.issue.id, comment.id, html),
                  () => setEditing(false)
                )
              }
            >
              {tc('save')}
            </Button>
          </div>
        )}
      </div>
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={t('detail.deleteComment')}
        confirmLabel={tc('delete')}
        pending={pending}
        onConfirm={() =>
          run(
            () => deleteCommentAction(scope, data.issue.id, comment.id),
            () => setDeleting(false)
          )
        }
      />
    </article>
  )
}

function CommentComposer({ slug, project, options, data }: IssueDetailProps) {
  const t = useTranslations('issue')
  const { pending, run } = useRunAction()
  const [html, setHtml] = useState('')
  // A new key empties the editor after the comment is sent.
  const [round, setRound] = useState(0)
  const send = () => {
    if (pending || !hasEditorContent(html) || hasPendingUploads(html)) return
    run(
      () => createCommentAction({ slug, projectId: project.id }, data.issue.id, html),
      () => {
        setHtml('')
        setRound(value => value + 1)
      }
    )
  }
  return (
    <div className='rounded-lg border bg-card p-2'>
      <IssueTextEditor
        key={round}
        id={`comment-new-${data.issue.id}-${round}`}
        variant='lite'
        scope={{ workspaceSlug: slug, projectId: project.id, entityType: EFileAssetType.COMMENT_DESCRIPTION }}
        members={options.members}
        initialValue=''
        editable
        placeholder={t('detail.commentPlaceholder')}
        onChange={setHtml}
        onSubmit={send}
        className='min-h-12'
      />
      <div className='flex justify-end'>
        <Button size='sm' disabled={pending || !hasEditorContent(html) || hasPendingUploads(html)} onClick={send}>
          {t('detail.comment')}
        </Button>
      </div>
    </div>
  )
}
