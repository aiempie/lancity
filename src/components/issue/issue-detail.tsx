'use client'

import {
  ArchiveIcon,
  ArrowCounterClockwiseIcon,
  ArrowsClockwiseIcon,
  ArrowsOutSimpleIcon,
  CalendarPlusIcon,
  CaretDownIcon,
  CheckCircleIcon,
  ClockClockwiseIcon,
  FunnelSimpleIcon,
  DotsThreeIcon,
  LinkIcon,
  PencilSimpleIcon,
  PlusIcon,
  SortAscendingIcon,
  SortDescendingIcon,
  SquaresFourIcon,
  TagIcon,
  TrashIcon,
  TreeStructureIcon,
  TriangleIcon,
  UserIcon,
  XIcon
} from '@phosphor-icons/react'
import { useFormatter, useTranslations } from 'next-intl'
import { useEffect, useOptimistic, useRef, useState, useTransition, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button, buttonVariants } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Separator } from '@/components/ui/separator'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ConfirmDialog } from '@/components/ui/custom/confirm-dialog'
import { Link } from '@/components/ui/custom/link'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Item, ItemGroup } from '@/components/ui/item'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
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
  getIssueCommentsPageAction,
  getIssuePropertyActivityAction,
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
import { useStoredChoice, useStoredList, useCommentSubmitKey } from '@/hooks/use-stored-choice'
import { HistoryList, TransitionList } from './detail-activity'
import { DescriptionOverflow, DescriptionVersions, IssueMetaRow } from './detail-parts'
import {
  useWidgetRequest,
  WidgetSection,
  WidgetToolbar,
  WorkItemSearchDialog,
  type WidgetRequest,
  type WidgetTarget
} from './detail-widgets'
import { useDetailIssueSearch } from './use-detail-issue-search'
import { RelativeTime } from './relative-time'
import { StateGroupIcon } from './icons'
import {
  AttachmentsSection,
  IssueVotes,
  LinksSection,
  ReactionBar,
  RelationsSection,
  SubscribeButton
} from './issue-extras'
import { EstimatePicker, LabelsPicker, MembersPicker, OptionPicker, StatePicker } from './pickers'
import { IssueSummaryButton } from '@/components/ai/issue-summary'

// Other screens import the relative time from here.
export { RelativeTime }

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
  /** Layout of the peek panel; `full-screen` puts the properties in a side column like the page. */
  peekMode?: 'side-peek' | 'modal' | 'full-screen'
  /** Close and layout buttons of the peek panel, shown at the start of the header. */
  peekControls?: { close: ReactNode; layout: ReactNode }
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

/** Work item detail, shared by `/:slug/browse/PROJ-12` and the peek view of the issue layouts. */
export function IssueDetail(props: IssueDetailProps) {
  const { slug, project, data, mode, peekMode, peekControls } = props
  const columns = mode === 'page' || peekMode === 'full-screen'
  const t = useTranslations('issue')
  const [issue, patchLocal] = useOptimistic(data.issue, (current, patch: UpdateIssueInput) => ({
    ...current,
    ...applyIssuePatch(current, patch)
  }))
  const [, startTransition] = useTransition()
  const te = useTranslations('errors')
  const tc = useTranslations('common')
  const archived = Boolean(issue.archivedAt)
  const canEdit = props.canEdit && !archived
  const scope = { slug, projectId: project.id }
  const identifier = `${project.identifier}-${issue.sequenceId}`

  // Save status indicator: "Saving…" while the title or description is saved, then "Saved" for a moment.
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle')
  useEffect(() => {
    if (saveStatus !== 'saved') return
    const timer = setTimeout(() => setSaveStatus('idle'), 3000)
    return () => clearTimeout(timer)
  }, [saveStatus])

  function saveName(name: string) {
    setSaveStatus('saving')
    startTransition(async () => {
      patchLocal({ name })
      const result = await updateIssueAction(scope, issue.id, { name })
      if (!result.ok) toast.error(getErrorMessage(te, result.error))
      setSaveStatus(result.ok ? 'saved' : 'idle')
    })
  }

  const parent =
    props.projectIssues.find(item => item.id === issue.parentId) ??
    (data.parentIssue?.id === issue.parentId ? data.parentIssue : null)
  // The widget toolbar asks a section to open its "add" form or search.
  const [request, setRequest] = useState<WidgetRequest | null>(null)
  const ask = (target: WidgetTarget, kind?: string) =>
    setRequest(previous => ({ target, kind, id: (previous?.id ?? 0) + 1 }))
  // A restored version remounts the description editor with that HTML.
  const [description, setDescription] = useState({ html: data.issue.descriptionHtml, revision: 0 })
  function restoreDescription(html: string) {
    setDescription(previous => ({ html, revision: previous.revision + 1 }))
    setSaveStatus('saving')
    startTransition(async () => {
      const result = await updateIssueAction(scope, issue.id, { descriptionHtml: html })
      if (!result.ok) toast.error(getErrorMessage(te, result.error))
      else toast.success(t('detail.versionRestored'))
      setSaveStatus(result.ok ? 'saved' : 'idle')
    })
  }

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
      {/* Work item details: identifier, title, the main properties, description, reactions, versions. */}
      <div className='space-y-4'>
        <p className='flex min-w-0 items-center gap-1.5 px-1 font-mono text-xs font-medium text-muted-foreground'>
          {parent && (
            <>
              <Link
                href={linkto.workItem(slug, `${project.identifier}-${parent.sequenceId}`)}
                title={parent.name}
                className='shrink-0 hover:text-foreground hover:underline'
              >
                {project.identifier}-{parent.sequenceId}
              </Link>
              <span aria-hidden>/</span>
            </>
          )}
          <span>{identifier}</span>
        </p>
        <TitleField value={issue.name} editable={canEdit} onSave={saveName} />
        <IssueMetaRow issue={issue} options={props.options} canEdit={canEdit} onChange={update} />
        <DescriptionField
          {...props}
          canEdit={canEdit}
          issueId={issue.id}
          initialValue={description.html}
          revision={description.revision}
          onStatus={setSaveStatus}
        />
        <div className='flex flex-wrap items-center justify-between gap-2'>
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
          {props.canEdit && (
            <DescriptionVersions
              scope={scope}
              issueId={issue.id}
              versions={data.descriptionVersions}
              members={props.options.members}
              createdBy={issue.createdBy}
              createdAt={issue.createdAt}
              canRestore={canEdit}
              onRestore={restoreDescription}
            />
          )}
        </div>
      </div>
      <WidgetToolbar issueId={issue.id} canEdit={canEdit} onRequest={ask} />
      <SubIssues {...props} canEdit={canEdit} request={request} />
      <RelationsSection
        request={request}
        scope={scope}
        issueId={issue.id}
        relations={data.relations}
        states={props.options.states}
        canEdit={canEdit}
      />
      <LinksSection scope={scope} issueId={issue.id} links={data.links} canEdit={canEdit} request={request} />
      <AttachmentsSection
        scope={scope}
        issueId={issue.id}
        attachments={data.attachments}
        members={props.options.members}
        currentUserId={props.currentUserId}
        canEdit={canEdit}
        isAdmin={Boolean(props.isAdmin)}
      />
      {/* Side peek and modal list the properties after the widgets, before the activity. */}
      {mode === 'peek' && !columns && renderProperties()}
      <Activity key={`${slug}:${project.id}:${data.issue.id}`} {...props} canEdit={canEdit} />
    </div>
  )
  function renderProperties() {
    return (
      <Properties
        {...props}
        issue={issue}
        canEdit={canEdit}
        onChange={update}
        className={mode === 'page' ? 'w-full shrink-0 lg:w-80 lg:border-l lg:pl-6' : 'w-full'}
      />
    )
  }
  const sidebar = renderProperties()

  return (
    <div className='flex min-h-0 flex-1 flex-col'>
      {/* Peek header: close, open in full screen and layout on the left; status and actions on the right. */}
      <div className='flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2'>
        {mode === 'peek' && (
          <div className='flex items-center gap-1'>
            {peekControls?.close}
            <Link
              href={linkto.workItem(slug, identifier)}
              aria-label={t('detail.openFull')}
              title={t('detail.openFull')}
              className={buttonVariants({ size: 'icon-sm', variant: 'ghost' })}
            >
              <ArrowsOutSimpleIcon />
            </Link>
            {peekControls?.layout}
          </div>
        )}
        <div className='ml-auto flex flex-wrap items-center justify-end gap-x-4 gap-y-2'>
          <span aria-live='polite' className='text-xs text-muted-foreground'>
            {saveStatus === 'saving' ? t('detail.saving') : saveStatus === 'saved' ? t('detail.saved') : null}
          </span>
          <div className='flex items-center gap-2'>
            <IssueVotes scope={scope} issueId={issue.id} votes={data.votes} disabled={!props.canEdit} />
            <SubscribeButton scope={scope} issueId={issue.id} subscribed={data.subscribed} />
            <IssueSummaryButton slug={slug} projectId={issue.projectId} issueId={issue.id} />
            <Button
              size='icon-sm'
              variant='secondary'
              aria-label={tc('copyLink')}
              title={tc('copyLink')}
              onClick={() => {
                void navigator.clipboard.writeText(
                  new URL(linkto.workItem(slug, identifier), window.location.origin).href
                )
                toast.success(tc('linkCopied'))
              }}
            >
              <LinkIcon />
            </Button>
            <DetailMenu {...props} issue={issue} identifier={identifier} />
          </div>
        </div>
      </div>
      <div
        className={cn(
          'min-h-0 flex-1',
          mode === 'page'
            ? 'scrollbar-sm flex flex-col gap-8 overflow-y-auto p-4 md:p-8 lg:flex-row lg:items-start'
            : 'scrollbar-sm overflow-y-auto',
          peekMode === 'full-screen' && 'flex overflow-hidden'
        )}
      >
        {mode === 'page' ? (
          <>
            {main}
            <div className='lg:sticky lg:top-0'>{sidebar}</div>
          </>
        ) : columns ? (
          // Full-screen peek: content on the left, a 400px properties column on the right.
          <>
            <div className='scrollbar-sm min-w-0 flex-1 overflow-y-auto p-4 py-5'>{main}</div>
            <div className='scrollbar-sm w-[400px] shrink-0 overflow-y-auto border-l p-4 py-5'>{sidebar}</div>
          </>
        ) : (
          <div className='space-y-6 p-4'>{main}</div>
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
  const [focused, setFocused] = useState(false)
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
    <div className='relative'>
      <Textarea
        aria-label={t('properties.title')}
        readOnly={!editable}
        rows={1}
        maxLength={255}
        value={draft}
        onChange={event => setDraft(event.target.value.replace(/\n/g, ' '))}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false)
          save()
        }}
        onKeyDown={event => {
          if (event.key === 'Enter') {
            event.preventDefault()
            event.currentTarget.blur()
          }
        }}
        className='min-h-0 resize-none rounded-md border-0 bg-transparent px-1 py-0.5 text-2xl font-semibold shadow-none hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:ring-0 md:text-2xl dark:bg-transparent'
      />
      {/* Show the length against the 255 limit while editing. */}
      {focused && editable && (
        <span className='pointer-events-none absolute right-1 bottom-0.5 rounded bg-background px-1 text-[11px] text-muted-foreground tabular-nums'>
          {draft.length}/255
        </span>
      )}
    </div>
  )
}

const DESCRIPTION_SAVE_DELAY_MS = 5_000
const DESCRIPTION_MAX_WAIT_MS = 30_000

/** Save after a pause, or periodically while the editor is continuously changing. */
function DescriptionField({
  slug,
  project,
  options,
  canEdit,
  issueId,
  initialValue,
  revision,
  onStatus
}: IssueDetailProps & {
  issueId: number
  initialValue: string
  revision: number
  onStatus: (status: 'idle' | 'saving' | 'saved') => void
}) {
  const t = useTranslations('issue')
  const te = useTranslations('errors')
  const setStatus = onStatus
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const latest = useRef<string | null>(null)
  const savedHtml = useRef(initialValue)
  const firstEditAt = useRef<number | null>(null)
  const editorRevision = useRef(revision)
  const saving = useRef(false)
  const saveQueued = useRef(false)

  const flush = async () => {
    clearTimeout(timer.current)
    const html = latest.current
    if (!canEdit || html === null || hasPendingUploads(html)) return
    if (saving.current) {
      saveQueued.current = true
      return
    }
    latest.current = null
    firstEditAt.current = null
    if (html === savedHtml.current) return

    saving.current = true
    setStatus('saving')
    let error: string | undefined
    try {
      const result = await updateIssueAction({ slug, projectId: project.id }, issueId, { descriptionHtml: html })
      if (!result.ok) error = result.error
    } catch {
      error = 'actionFailed'
    } finally {
      saving.current = false
    }
    if (revision === editorRevision.current) {
      if (error) {
        latest.current ??= html
        toast.error(getErrorMessage(te, error))
      } else {
        savedHtml.current = html
      }
      setStatus(error ? 'idle' : 'saved')
    }
    if (saveQueued.current) {
      saveQueued.current = false
      void flushRef.current()
    }
  }
  const flushRef = useRef(flush)
  useEffect(() => {
    flushRef.current = flush
  })
  // Save pending edits when the issue is closed or the page is left.
  useEffect(() => () => void flushRef.current(), [])
  // A restored version replaces the text: drop edits that were still waiting to be saved.
  useEffect(() => {
    clearTimeout(timer.current)
    latest.current = null
    savedHtml.current = initialValue
    firstEditAt.current = null
    editorRevision.current = revision
    saveQueued.current = false
  }, [initialValue, revision])

  return (
    // The editor sits on a card so it reads as its own area rather than borderless. The editor keeps a
    // left gutter inside the card for the block drag handle, which the side menu puts 24px left of each block.
    <section
      aria-label={t('detail.description')}
      className='rounded-lg border bg-card py-2 pr-3 pl-1 shadow-xs transition-colors focus-within:border-ring/60'
      onKeyDownCapture={event => {
        if (
          !canEdit ||
          !(event.ctrlKey || event.metaKey) ||
          event.shiftKey ||
          event.altKey ||
          event.nativeEvent.isComposing ||
          event.key.toLowerCase() !== 's'
        )
          return
        event.preventDefault()
        void flushRef.current()
      }}
    >
      <DescriptionOverflow>
        <IssueTextEditor
          key={`${issueId}-${revision}`}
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
          onChange={(html, idsOnly) => {
            // Opening a description stored elsewhere (API, import) only adds block ids. Since the issue API has no
            // `skip_activity` flag, leave that normalization for the next real edit.
            if (!canEdit || idsOnly) return
            latest.current = html || '<p></p>'
            const now = Date.now()
            firstEditAt.current ??= now
            const delay = Math.min(DESCRIPTION_SAVE_DELAY_MS, firstEditAt.current + DESCRIPTION_MAX_WAIT_MS - now)
            clearTimeout(timer.current)
            timer.current = setTimeout(() => void flushRef.current(), Math.max(0, delay))
          }}
          className='rounded-md pr-1 pl-6'
        />
      </DescriptionOverflow>
    </section>
  )
}

/** Collapsible sidebar property group: a small heading that folds its properties. */
function PropertyGroup({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(true)
  return (
    <Collapsible open={open} onOpenChange={setOpen} className='flex flex-col gap-3'>
      <CollapsibleTrigger className='flex w-fit items-center gap-1 rounded-sm py-1 text-xs font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50'>
        {label}
        <CaretDownIcon weight='fill' className={cn('size-2.5 transition-transform', !open && '-rotate-90')} />
      </CollapsibleTrigger>
      <CollapsibleContent className='flex flex-col gap-2'>{children}</CollapsibleContent>
    </Collapsible>
  )
}

function Properties({
  issue,
  options,
  canEdit,
  onChange,
  projectIssues,
  data,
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
  const parent =
    projectIssues.find(item => item.id === issue.parentId) ??
    (data.parentIssue?.id === issue.parentId ? data.parentIssue : null)
  const [parentOpen, setParentOpen] = useState(false)
  const parentSearch = useDetailIssueSearch(slug, project.id, issue.id, 'parent', parentOpen)
  const stamp = (at: string) => format.dateTime(new Date(at), { dateStyle: 'medium', timeStyle: 'short' })
  // Sidebar property row: icon and label in a 30% column, the control beside it.
  const row = (icon: ReactNode, label: string, control: ReactNode) => (
    <div className='grid grid-cols-[30%_1fr] items-center gap-2'>
      <span className='flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground [&_svg]:size-4 [&_svg]:shrink-0'>
        {icon}
        <span className='line-clamp-2'>{label}</span>
      </span>
      <div className='min-w-0'>{control}</div>
    </div>
  )
  // Sidebar sections: Details and Project structure groups, then who created and when.
  const audit = [
    {
      key: 'createdBy',
      icon: <UserIcon />,
      text: `${t('properties.createdBy')} ${creator?.name ?? t('unknownMember')}`
    },
    { key: 'createdOn', icon: <CalendarPlusIcon />, text: `${t('properties.createdOn')} ${stamp(issue.createdAt)}` },
    { key: 'updatedOn', icon: <ClockClockwiseIcon />, text: `${t('properties.updatedOn')} ${stamp(issue.updatedAt)}` },
    ...(issue.completedAt
      ? [
          {
            key: 'completedOn',
            icon: <CheckCircleIcon />,
            text: `${t('detail.completedOn')} ${stamp(issue.completedAt)}`
          }
        ]
      : [])
  ]
  return (
    <section aria-label={t('detail.properties')} className={cn('flex flex-col gap-5', className)}>
      <div className='flex items-center justify-between gap-2'>
        <h2 className='text-sm font-semibold'>{t('detail.properties')}</h2>
        <span className='truncate text-xs text-muted-foreground'>
          {t('detail.updated')} <RelativeTime at={issue.updatedAt} />
        </span>
      </div>
      <PropertyGroup label={t('detail.details')}>
        {row(
          <TreeStructureIcon />,
          t('properties.parent'),
          <OptionPicker
            appearance='input'
            disabled={!canEdit}
            label={t('properties.parent')}
            searchPlaceholder={t('detail.searchWorkItems')}
            selected={issue.parentId ? [String(issue.parentId)] : []}
            onOpenChange={open => {
              setParentOpen(open)
              if (!open) parentSearch.setSearch('')
            }}
            onSearchChange={parentSearch.setSearch}
            onChange={([next]) => onChange({ parentId: next === 'none' ? null : Number(next) })}
            items={[
              ...(issue.parentId ? [{ value: 'none', label: t('detail.removeParent') }] : []),
              ...parentSearch.items.map(item => ({ value: String(item.id), label: item.label }))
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
          <TagIcon />,
          t('properties.labels'),
          <LabelsPicker
            appearance='input'
            labels={options.labels}
            value={issue.labelIds}
            disabled={!canEdit}
            onChange={labelIds => onChange({ labelIds })}
          />
        )}
        {options.estimate &&
          row(
            <TriangleIcon />,
            t('properties.estimate'),
            <EstimatePicker
              appearance='input'
              estimate={options.estimate}
              value={issue.estimatePointId}
              disabled={!canEdit}
              onChange={estimatePointId => onChange({ estimatePointId })}
            />
          )}
      </PropertyGroup>
      {(options.cycles || options.modules) && (
        <>
          <Separator />
          <PropertyGroup label={t('detail.projectStructure')}>
            {options.cycles &&
              row(
                <ArrowsClockwiseIcon />,
                t('cycle'),
                <OptionPicker
                  appearance='input'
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
                <SquaresFourIcon />,
                t('modules'),
                <OptionPicker
                  multiple
                  appearance='input'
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
                        ? issue.moduleIds
                            .map(id => options.modules?.find(item => item.id === id)?.name ?? '')
                            .join(', ')
                        : t('noModule')}
                    </span>
                  }
                />
              )}
          </PropertyGroup>
        </>
      )}
      <ul className='flex flex-col gap-1'>
        {audit.map(entry => (
          <li
            key={entry.key}
            className='flex items-center gap-2 py-1 text-xs text-muted-foreground [&_svg]:size-3.5 [&_svg]:shrink-0'
          >
            {entry.icon}
            <span>{entry.text}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function SubIssues({
  slug,
  project,
  options,
  canEdit,
  data,
  request
}: IssueDetailProps & { request: WidgetRequest | null }) {
  const t = useTranslations('issue')
  const { pending, run } = useRunAction()
  const [adding, setAdding] = useState(false)
  const [searching, setSearching] = useState(false)
  const [name, setName] = useState('')
  const scope = { slug, projectId: project.id }
  const parentId = data.issue.id
  useWidgetRequest(request, 'sub-new', () => setAdding(true))
  useWidgetRequest(request, 'sub-existing', () => setSearching(true))
  const done = data.subIssues.filter(item => {
    const group = options.states.find(state => state.id === item.stateId)?.group
    return group === 'completed' || group === 'cancelled'
  }).length
  const childSearch = useDetailIssueSearch(slug, project.id, parentId, 'child', searching)

  const dialog = (
    <WorkItemSearchDialog
      open={searching}
      onOpenChange={open => {
        setSearching(open)
        if (!open) childSearch.setSearch('')
      }}
      title={t('detail.addExisting')}
      items={childSearch.items.map(item => ({ value: String(item.id), label: item.label }))}
      onSearchChange={childSearch.setSearch}
      onSelect={id => run(() => addSubIssuesAction(scope, parentId, [Number(id)]))}
    />
  )
  if (!data.subIssues.length && !adding) return dialog

  return (
    <WidgetSection
      label={t('properties.subIssues')}
      icon={<TreeStructureIcon />}
      meta={data.subIssues.length > 0 && t('detail.subIssueProgress', { done, total: data.subIssues.length })}
      action={
        canEdit && (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  size='icon-xs'
                  variant='ghost'
                  aria-label={t('detail.newSubIssue')}
                  title={t('detail.newSubIssue')}
                />
              }
            >
              <PlusIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end'>
              <DropdownMenuItem onClick={() => setAdding(true)}>
                <PlusIcon />
                {t('detail.createNew')}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setSearching(true)}>
                <TreeStructureIcon />
                {t('detail.addExisting')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )
      }
    >
      {dialog}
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
    </WidgetSection>
  )
}

type TimelineEntry =
  | { kind: 'comment'; at: string; comment: IssueCommentView }
  | { kind: 'activity'; at: string; entry: IssueActivityView }

const ACTIVITY_TABS = ['all', 'activity', 'comments', 'transition', 'history'] as const
type ActivityTab = (typeof ACTIVITY_TABS)[number]
const ACTIVITY_TYPES = ['updates', 'state', 'assignees', 'comments'] as const
type ActivityType = (typeof ACTIVITY_TYPES)[number]
/** The kinds of entries each activity feed tab can show. */
const TAB_TYPES: Record<'all' | 'activity' | 'comments', readonly ActivityType[]> = {
  all: ACTIVITY_TYPES,
  activity: ['updates', 'state', 'assignees'],
  comments: ['comments']
}
const typeOf = (entry: IssueActivityView): ActivityType =>
  entry.field === 'state' ? 'state' : entry.field === 'assignees' ? 'assignees' : 'updates'

/**
 * Activity feed: tabs over the feed, a type filter and a sort order, kept in localStorage. Opens on
 * Comments and includes Transition and History tabs.
 */
function Activity(props: IssueDetailProps) {
  const { data, canEdit, options, project, slug } = props
  const t = useTranslations('issue')
  const [tab, setTab] = useStoredChoice<ActivityTab>('lancity:activity-tab', 'comments', ACTIVITY_TABS)
  const [sort, setSort] = useStoredChoice('lancity:activity-sort', 'desc', ['asc', 'desc'] as const)
  const [hiddenTypes, setHiddenTypes] = useStoredList('lancity:activity-hidden', ACTIVITY_TYPES)
  const [older, setOlder] = useState<IssueCommentView[]>([])
  const previousComments = useRef(data.comments)
  useEffect(() => {
    const previous = previousComments.current
    previousComments.current = data.comments
    // A newly created comment can push an already displayed comment out of the newest page.
    if (!data.comments.some(comment => !previous.some(item => item.id === comment.id))) return
    const cutoff = data.comments.at(-1)
    if (!cutoff || !data.commentsHaveMore) return
    const displaced = previous.filter(
      item =>
        !data.comments.some(current => current.id === item.id) &&
        (item.createdAt < cutoff.createdAt || (item.createdAt === cutoff.createdAt && item.id < cutoff.id))
    )
    if (displaced.length)
      setOlder(items => [...items, ...displaced.filter(item => !items.some(current => current.id === item.id))])
  }, [data.comments, data.commentsHaveMore])
  const [loadedHasMore, setLoadedHasMore] = useState<boolean | null>(null)
  const hasMore = loadedHasMore ?? data.commentsHaveMore
  const [loadingMore, setLoadingMore] = useState(false)
  const [activity, setActivity] = useState<IssueActivityView[] | null>(null)
  const te = useTranslations('errors')
  useEffect(() => {
    if (tab !== 'all' && tab !== 'activity' && tab !== 'transition') return
    let active = true
    void getIssuePropertyActivityAction({ slug, projectId: project.id }, data.issue.id)
      .then(result => {
        if (!active) return
        if (result.ok) setActivity(result.data)
        else toast.error(getErrorMessage(te, result.error))
      })
      .catch(() => {
        if (active) setActivity(null)
      })
    return () => {
      active = false
    }
  }, [tab, slug, project.id, data.issue.id, data.issue.updatedAt, te])
  const comments = [...data.comments, ...older.filter(item => !data.comments.some(current => current.id === item.id))]
  async function loadMore() {
    const last = comments.reduce<IssueCommentView | undefined>(
      (oldest, item) =>
        !oldest || item.createdAt < oldest.createdAt || (item.createdAt === oldest.createdAt && item.id < oldest.id)
          ? item
          : oldest,
      undefined
    )
    if (!last || loadingMore) return
    setLoadingMore(true)
    try {
      const result = await getIssueCommentsPageAction({ slug, projectId: project.id }, data.issue.id, {
        id: last.id,
        createdAt: last.createdAt
      })
      if (result.ok) {
        setOlder(previous => [
          ...previous,
          ...result.data.comments.filter(item => !previous.some(existing => existing.id === item.id))
        ])
        setLoadedHasMore(result.data.hasMore)
      } else toast.error(getErrorMessage(te, result.error))
    } catch {
      toast.error(getErrorMessage(te, 'unknown'))
    } finally {
      setLoadingMore(false)
    }
  }
  const hidden = new Set(hiddenTypes)
  const newestFirst = sort === 'desc'
  const feed = tab === 'all' || tab === 'activity' || tab === 'comments'
  const tabTypes = feed ? TAB_TYPES[tab] : []
  const chosen = tabTypes.filter(type => !hidden.has(type))
  const shown = new Set(chosen.length ? chosen : tabTypes)

  function toggle(type: ActivityType) {
    const next = new Set(shown)
    if (next.has(type)) next.delete(type)
    else next.add(type)
    if (!next.size) return // Keep at least one type on.
    setHiddenTypes(ACTIVITY_TYPES.filter(item => (tabTypes.includes(item) ? !next.has(item) : hidden.has(item))))
  }

  const timeline: TimelineEntry[] = [
    ...(shown.has('comments')
      ? comments.map(comment => ({ kind: 'comment' as const, at: comment.createdAt, comment }))
      : []),
    ...(activity ?? [])
      .filter(entry => shown.has(typeOf(entry)))
      .map(entry => ({ kind: 'activity' as const, at: entry.createdAt, entry }))
  ].sort((a, b) => (newestFirst ? b.at.localeCompare(a.at) : a.at.localeCompare(b.at)))
  const composer = canEdit && (tab === 'all' || tab === 'comments') && <CommentComposer {...props} />

  return (
    <section aria-label={t('detail.activity')} className='space-y-4'>
      <Tabs value={tab} onValueChange={value => setTab(value as ActivityTab)}>
        <div className='flex items-end gap-2 border-b'>
          {/* Scrolls sideways on phones; a wrapped second row would spill over the content below. */}
          <TabsList
            variant='line'
            aria-label={t('detail.activity')}
            className='scrollbar-sm -mb-px min-w-0 justify-start overflow-x-auto overflow-y-hidden'
          >
            {ACTIVITY_TABS.map(value => (
              <TabsTrigger
                key={value}
                value={value}
                className='flex-none px-2 group-data-horizontal/tabs:after:bottom-[-4px]'
              >
                {t(`detail.tabs.${value}`)}
              </TabsTrigger>
            ))}
          </TabsList>
          <div className='ml-auto flex items-center gap-1 pb-1'>
            {tabTypes.length > 1 && (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      size='icon-sm'
                      variant='ghost'
                      aria-label={t('detail.activityTypes')}
                      title={t('detail.activityTypes')}
                      className={cn(shown.size < tabTypes.length && 'bg-primary/10 text-primary')}
                    />
                  }
                >
                  <FunnelSimpleIcon />
                </DropdownMenuTrigger>
                <DropdownMenuContent align='end' className='w-52'>
                  {tabTypes.map(type => (
                    <DropdownMenuCheckboxItem key={type} checked={shown.has(type)} onCheckedChange={() => toggle(type)}>
                      {t(`detail.activityType.${type}`)}
                    </DropdownMenuCheckboxItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            <Button
              size='icon-sm'
              variant='ghost'
              aria-label={newestFirst ? t('detail.sortNewest') : t('detail.sortOldest')}
              title={newestFirst ? t('detail.sortNewest') : t('detail.sortOldest')}
              onClick={() => setSort(newestFirst ? 'asc' : 'desc')}
            >
              {newestFirst ? <SortDescendingIcon /> : <SortAscendingIcon />}
            </Button>
          </div>
        </div>
        <TabsContent value={tab} className='space-y-3 pt-4'>
          {feed && newestFirst && composer}
          {feed && (
            <ol className='space-y-3'>
              {timeline.map(item =>
                item.kind === 'comment' ? (
                  <li key={`c-${item.comment.id}`}>
                    <CommentItem
                      {...props}
                      comment={item.comment}
                      onOlderChange={change => {
                        setOlder(previous =>
                          previous.flatMap(comment =>
                            comment.id === item.comment.id ? (change ? [{ ...comment, ...change }] : []) : [comment]
                          )
                        )
                      }}
                    />
                  </li>
                ) : (
                  <li key={`a-${item.entry.id}`}>
                    <ActivityItem {...props} entry={item.entry} />
                  </li>
                )
              )}
            </ol>
          )}
          {feed && shown.has('comments') && hasMore && (
            <Button variant='secondary' disabled={loadingMore} onClick={() => void loadMore()}>
              {loadingMore ? t('detail.loadingComments') : t('detail.loadOlderComments')}
            </Button>
          )}
          {feed && !newestFirst && composer}
          {tab === 'transition' && (
            <TransitionList
              activity={activity ?? []}
              options={options}
              createdAt={data.issue.createdAt}
              newestFirst={newestFirst}
            />
          )}
          {tab === 'history' && (
            <HistoryList
              scope={{ slug, projectId: project.id }}
              issueId={data.issue.id}
              options={options}
              projectIssues={props.projectIssues}
              identifier={`${project.identifier}-${data.issue.sequenceId}`}
              newestFirst={newestFirst}
            />
          )}
        </TabsContent>
      </Tabs>
    </section>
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

/** Sentence for a history entry, from the field and values stored in the activity log. */
export function useActivityMessage() {
  const t = useTranslations('issue.activity')
  const tp = useTranslations('issue.priority')
  const ti = useTranslations('issue')
  const label = useStoredDayLabel()
  return (entry: IssueActivityView, options: Pick<ViewOptions, 'states'>): ReactNode => {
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
  comment,
  onOlderChange
}: IssueDetailProps & {
  comment: IssueCommentView
  onOlderChange: (change: Partial<IssueCommentView> | null) => void
}) {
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
                else
                  onOlderChange({
                    reactions: on
                      ? [...comment.reactions, { code, actorId: currentUserId }]
                      : comment.reactions.filter(
                          reaction => reaction.code !== code || reaction.actorId !== currentUserId
                        )
                  })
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
                  () => {
                    onOlderChange({ html, editedAt: new Date().toISOString() })
                    setEditing(false)
                  }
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
            () => {
              onOlderChange(null)
              setDeleting(false)
            }
          )
        }
      />
    </article>
  )
}

function CommentComposer({ slug, project, options, data }: IssueDetailProps) {
  const [submitWith] = useCommentSubmitKey()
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
        // The editor keeps the keymap it was created with: remount when the shortcut setting changes.
        key={`${round}-${submitWith}`}
        id={`comment-new-${data.issue.id}-${round}`}
        variant='lite'
        scope={{ workspaceSlug: slug, projectId: project.id, entityType: EFileAssetType.COMMENT_DESCRIPTION }}
        members={options.members}
        initialValue=''
        editable
        placeholder={t('detail.commentPlaceholder')}
        onChange={setHtml}
        submitWith={submitWith}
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
