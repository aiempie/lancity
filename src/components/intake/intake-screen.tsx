'use client'

import {
  ArrowLeftIcon,
  CheckIcon,
  ClockIcon,
  CopyIcon,
  PlusIcon,
  TrashIcon,
  TrayIcon,
  XIcon,
  ArrowSquareOutIcon
} from '@phosphor-icons/react'
import { useFormatter, useTranslations } from 'next-intl'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { IntakeTriage } from '@/components/ai/planner/intake-triage'
import { IssueTextEditor } from '@/components/issue/description-editor'
import { PriorityIcon } from '@/components/issue/icons'
import { RelativeTime } from '@/components/issue/issue-detail'
import { LabelsPicker, MembersPicker, OptionPicker, PriorityPicker } from '@/components/issue/pickers'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/custom/confirm-dialog'
import { Link } from '@/components/ui/custom/link'
import { LinkTabs } from '@/components/ui/custom/link-tabs'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Textarea } from '@/components/ui/textarea'
import { MemberAvatar } from '@/components/workspace/logos'
import { getErrorMessage } from '@/data/i18n/config'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { textToHtml } from '@/lib/text/html'
import { cn } from '@/lib/utils'
import { createIntakeIssueAction, deleteIntakeIssueAction, updateIntakeIssueAction } from '@/server/web/actions/intake'
import { EFileAssetType } from '@/types/editor/schema'
import {
  INTAKE_STATUSES,
  type IntakeDetail,
  type IntakeItem,
  type IntakeStatus,
  type IntakeStatusKey,
  type IntakeTab,
  type IssuePriority,
  type LabelOption,
  type MemberOption
} from '@/types/issue/view-schema'

type Project = { id: number; identifier: string }
const statusKey = (status: IntakeStatus) =>
  (Object.keys(INTAKE_STATUSES) as IntakeStatusKey[]).find(key => INTAKE_STATUSES[key] === status) ?? 'pending'
const statusTone: Record<IntakeStatusKey, string> = {
  pending: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
  declined: 'bg-destructive/15 text-destructive',
  snoozed: 'bg-muted text-muted-foreground',
  accepted: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  duplicate: 'bg-muted text-muted-foreground'
}

export function IntakeStatusBadge({ status }: { status: IntakeStatus }) {
  const t = useTranslations('intake')
  const key = statusKey(status)
  return <Badge className={cn('border-0', statusTone[key])}>{t(`status.${key}`)}</Badge>
}

/** Intake screen: submitted work items on the left, the selected one with triage actions on the right. */
export function IntakeScreen({
  slug,
  project,
  tab,
  items,
  detail,
  members,
  labels,
  projectIssues,
  currentUserId,
  isAdmin
}: {
  slug: string
  project: Project
  tab: IntakeTab
  items: IntakeItem[]
  detail: IntakeDetail | null
  members: MemberOption[]
  labels: LabelOption[]
  /** Work items an intake item can be marked as a duplicate of. */
  projectIssues: { id: number; sequenceId: number; name: string }[]
  currentUserId: number
  isAdmin: boolean
}) {
  const t = useTranslations('intake')
  const tc = useTranslations('common')
  const format = useFormatter()
  const [creating, setCreating] = useState(false)
  const href = (nextTab: IntakeTab, issueId?: number) => linkto.projectIntake(slug, project.id, nextTab, issueId)
  return (
    <div className='flex min-h-0 flex-1'>
      {/* Below `md` the list and the open item take turns on the full width, like a phone mail app. */}
      <aside
        aria-label={t('list')}
        className={cn('flex w-full shrink-0 flex-col md:max-w-sm md:border-r', detail && 'max-md:hidden')}
      >
        <div className='flex items-center gap-1 border-b px-3 py-2'>
          <LinkTabs
            variant='default'
            label={t('list')}
            items={(['open', 'closed'] as const).map(key => ({
              key,
              href: href(key),
              label: t(`tab.${key}`),
              active: key === tab
            }))}
          />
          <Button size='sm' className='ml-auto' onClick={() => setCreating(true)}>
            <PlusIcon />
            {t('add')}
          </Button>
        </div>
        {items.length === 0 ? (
          <p className='p-6 text-center text-sm text-muted-foreground'>{t(`empty.${tab}`)}</p>
        ) : (
          <ul className='min-h-0 flex-1 divide-y overflow-auto'>
            {items.map(item => (
              <li key={item.issueId}>
                <Link
                  href={href(tab, item.issueId)}
                  aria-current={item.issueId === detail?.issueId ? 'true' : undefined}
                  className={cn(
                    'flex flex-col gap-1 px-3 py-2.5 hover:bg-muted/60',
                    item.issueId === detail?.issueId && 'bg-muted'
                  )}
                >
                  <span className='flex items-center gap-2 text-xs text-muted-foreground'>
                    <span className='font-mono'>
                      {project.identifier}-{item.sequenceId}
                    </span>
                    <span className='ml-auto'>
                      <RelativeTime at={item.createdAt} />
                    </span>
                  </span>
                  <span className='truncate text-sm font-medium'>{item.name}</span>
                  <span className='flex items-center gap-2'>
                    <PriorityIcon priority={item.priority} />
                    <IntakeStatusBadge status={item.status} />
                    {item.status === INTAKE_STATUSES.snoozed && item.snoozedTill && (
                      <span className='text-xs text-muted-foreground'>
                        {format.dateTime(new Date(item.snoozedTill), { dateStyle: 'medium' })}
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </aside>
      <section aria-label={t('detail')} className={cn('min-w-0 flex-1 overflow-auto', !detail && 'max-md:hidden')}>
        {detail && (
          <div className='border-b px-3 py-2 md:hidden'>
            <Link href={href(tab)} className={buttonVariants({ size: 'sm', variant: 'secondary' })}>
              <ArrowLeftIcon />
              {tc('back')}
            </Link>
          </div>
        )}
        {detail ? (
          <IntakeDetailPane
            key={detail.issueId}
            slug={slug}
            project={project}
            tab={tab}
            detail={detail}
            members={members}
            labels={labels}
            projectIssues={projectIssues}
            canTriage={isAdmin}
            canEdit={isAdmin || detail.createdById === currentUserId}
          />
        ) : (
          <div className='flex h-full flex-col items-center justify-center gap-2 p-10 text-sm text-muted-foreground'>
            <TrayIcon className='size-8' />
            {t('selectHint')}
          </div>
        )}
      </section>
      {creating && <CreateIntakeDialog slug={slug} project={project} onClose={() => setCreating(false)} />}
    </div>
  )
}

/** `YYYY-MM-DD` of today plus `days`, in the browser's time zone. */
function dayFromNow(days: number) {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function IntakeDetailPane({
  slug,
  project,
  tab,
  detail,
  members,
  labels,
  projectIssues,
  canTriage,
  canEdit
}: {
  slug: string
  project: Project
  tab: IntakeTab
  detail: IntakeDetail
  members: MemberOption[]
  labels: LabelOption[]
  projectIssues: { id: number; sequenceId: number; name: string }[]
  canTriage: boolean
  canEdit: boolean
}) {
  const t = useTranslations('intake')
  const format = useFormatter()
  const router = useRouter()
  const { pending, run } = useServerAction()
  const scope = { slug, projectId: project.id }
  const [deleting, setDeleting] = useState(false)
  const [snoozeDay, setSnoozeDay] = useState(dayFromNow(7))
  const [name, setName] = useState(detail.name)
  const [fields, setFields] = useState({
    priority: detail.priority,
    labelIds: detail.labelIds,
    assigneeIds: detail.assigneeIds
  })
  const identifier = `${project.identifier}-${detail.sequenceId}`
  const open = detail.status === INTAKE_STATUSES.pending || detail.status === INTAKE_STATUSES.snoozed
  const creator = members.find(member => member.id === detail.createdById)

  /** Change the status and follow the item to the tab it lands in. */
  const triage = (input: Record<string, unknown>, nextTab: IntakeTab = 'closed') =>
    run(
      () => updateIntakeIssueAction(scope, detail.issueId, input),
      () => {
        if (nextTab !== tab) router.push(linkto.projectIntake(slug, project.id, nextTab, detail.issueId))
      }
    )
  const editIssue = (patch: Record<string, unknown>) =>
    run(() => updateIntakeIssueAction(scope, detail.issueId, { issue: patch }))

  return (
    <div className='mx-auto flex max-w-3xl flex-col gap-4 p-4 md:p-6'>
      <div className='flex flex-wrap items-center gap-2'>
        <span className='font-mono text-sm text-muted-foreground'>{identifier}</span>
        <IntakeStatusBadge status={detail.status} />
        <div className='ml-auto flex flex-wrap items-center gap-2'>
          {canTriage && open && (
            <>
              <Button size='sm' disabled={pending} onClick={() => triage({ status: INTAKE_STATUSES.accepted })}>
                <CheckIcon />
                {t('accept')}
              </Button>
              <Button
                size='sm'
                variant='destructive'
                disabled={pending}
                onClick={() => triage({ status: INTAKE_STATUSES.declined })}
              >
                <XIcon />
                {t('decline')}
              </Button>
              {detail.status === INTAKE_STATUSES.snoozed ? (
                <Button
                  size='sm'
                  variant='secondary'
                  disabled={pending}
                  onClick={() => triage({ status: INTAKE_STATUSES.pending, snoozed_till: null }, 'open')}
                >
                  <ClockIcon />
                  {t('unsnooze')}
                </Button>
              ) : (
                <Popover>
                  <PopoverTrigger
                    render={
                      <Button size='sm' variant='secondary' disabled={pending}>
                        <ClockIcon />
                        {t('snooze')}
                      </Button>
                    }
                  />
                  <PopoverContent align='end' className='w-64 space-y-2'>
                    <div className='grid grid-cols-2 gap-1'>
                      {([1, 7, 14, 30] as const).map(days => (
                        <Button
                          key={days}
                          size='sm'
                          variant='ghost'
                          onClick={() => triage({ status: INTAKE_STATUSES.snoozed, snoozed_till: dayFromNow(days) })}
                        >
                          {t('snoozeFor', { days })}
                        </Button>
                      ))}
                    </div>
                    <div className='flex items-end gap-2'>
                      <div className='flex-1 space-y-1'>
                        <Label htmlFor='intake-snooze'>{t('snoozeUntil')}</Label>
                        <Input
                          id='intake-snooze'
                          type='date'
                          min={dayFromNow(1)}
                          value={snoozeDay}
                          onChange={e => setSnoozeDay(e.target.value)}
                        />
                      </div>
                      <Button
                        size='sm'
                        disabled={!snoozeDay}
                        onClick={() => triage({ status: INTAKE_STATUSES.snoozed, snoozed_till: snoozeDay })}
                      >
                        {t('snooze')}
                      </Button>
                    </div>
                  </PopoverContent>
                </Popover>
              )}
              <OptionPicker
                appearance='chip'
                label={t('markDuplicate')}
                searchPlaceholder={t('searchIssue')}
                selected={[]}
                items={projectIssues.map(issue => ({
                  value: String(issue.id),
                  label: `${project.identifier}-${issue.sequenceId} ${issue.name}`
                }))}
                onChange={([value]) =>
                  value && triage({ status: INTAKE_STATUSES.duplicate, duplicate_to: Number(value) })
                }
                trigger={
                  <>
                    <CopyIcon />
                    {t('markDuplicate')}
                  </>
                }
              />
            </>
          )}
          {detail.status === INTAKE_STATUSES.accepted && (
            <Button
              size='sm'
              variant='secondary'
              nativeButton={false}
              render={<Link href={linkto.workItem(slug, identifier)} />}
            >
              <ArrowSquareOutIcon />
              {t('openWorkItem')}
            </Button>
          )}
          {canEdit && (
            <Button
              size='icon-sm'
              variant='destructive'
              aria-label={t('delete')}
              disabled={pending}
              onClick={() => setDeleting(true)}
            >
              <TrashIcon />
            </Button>
          )}
        </div>
      </div>
      {detail.status === INTAKE_STATUSES.snoozed && detail.snoozedTill && (
        <p className='rounded-md bg-muted px-3 py-2 text-sm'>
          {t('snoozedTill', { date: format.dateTime(new Date(detail.snoozedTill), { dateStyle: 'medium' }) })}
        </p>
      )}
      {detail.status === INTAKE_STATUSES.duplicate && detail.duplicateTo && (
        <p className='rounded-md bg-muted px-3 py-2 text-sm'>
          {t('duplicateOf')}{' '}
          <Link
            className='font-medium hover:underline'
            href={linkto.workItem(slug, `${project.identifier}-${detail.duplicateTo.sequenceId}`)}
          >
            {project.identifier}-{detail.duplicateTo.sequenceId} {detail.duplicateTo.name}
          </Link>
        </p>
      )}
      <Input
        aria-label={t('name')}
        value={name}
        readOnly={!canEdit}
        maxLength={255}
        onChange={e => setName(e.target.value)}
        onBlur={() => {
          const next = name.trim()
          if (!next) setName(detail.name)
          else if (next !== detail.name) editIssue({ name: next })
        }}
        className='h-auto border-transparent px-1 text-xl font-semibold shadow-none hover:border-input'
      />
      <IntakeDescription slug={slug} projectId={project.id} detail={detail} members={members} editable={canEdit} />
      {canEdit && open && (
        <IntakeTriage
          key={detail.issueId}
          slug={slug}
          projectId={project.id}
          projectIdentifier={project.identifier}
          issueId={detail.issueId}
          members={members}
          labels={labels}
          canTriage={canTriage}
          onApply={next => {
            setFields(next)
            editIssue({ priority: next.priority, label_ids: next.labelIds, assignee_ids: next.assigneeIds })
          }}
          onDuplicate={duplicateTo => triage({ status: INTAKE_STATUSES.duplicate, duplicate_to: duplicateTo })}
        />
      )}
      <dl className='grid grid-cols-[8rem_1fr] items-center gap-x-3 gap-y-1.5 rounded-lg border p-3 text-sm'>
        <dt className='text-muted-foreground'>{t('priority')}</dt>
        <dd>
          <PriorityPicker
            appearance='field'
            disabled={!canEdit}
            showLabel
            value={fields.priority}
            onChange={(priority: IssuePriority) => {
              setFields(now => ({ ...now, priority }))
              editIssue({ priority })
            }}
          />
        </dd>
        <dt className='text-muted-foreground'>{t('assignees')}</dt>
        <dd>
          <MembersPicker
            appearance='field'
            disabled={!canEdit}
            members={members}
            value={fields.assigneeIds}
            onChange={assigneeIds => {
              setFields(now => ({ ...now, assigneeIds }))
              editIssue({ assignee_ids: assigneeIds })
            }}
          />
        </dd>
        <dt className='text-muted-foreground'>{t('labels')}</dt>
        <dd>
          <LabelsPicker
            appearance='field'
            disabled={!canEdit}
            labels={labels}
            value={fields.labelIds}
            onChange={labelIds => {
              setFields(now => ({ ...now, labelIds }))
              editIssue({ label_ids: labelIds })
            }}
          />
        </dd>
        <dt className='text-muted-foreground'>{t('createdBy')}</dt>
        <dd className='flex items-center gap-1.5 px-2'>
          {creator && <MemberAvatar name={creator.name} image={creator.image} />}
          {creator?.name}
          <span className='text-muted-foreground'>
            · {format.dateTime(new Date(detail.createdAt), { dateStyle: 'medium', timeStyle: 'short' })}
          </span>
        </dd>
        {detail.source && (
          <>
            <dt className='text-muted-foreground'>{t('source')}</dt>
            <dd className='px-2'>{detail.source === 'IN_APP' ? t('sourceApp') : detail.source}</dd>
          </>
        )}
      </dl>
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={t('deleteTitle', { name: detail.name })}
        description={t('deleteDescription')}
        confirmLabel={t('delete')}
        pending={pending}
        onConfirm={() =>
          run(
            () => deleteIntakeIssueAction(scope, detail.issueId),
            () => {
              setDeleting(false)
              router.push(linkto.projectIntake(slug, project.id, tab))
            }
          )
        }
      />
    </div>
  )
}

/** Description of the submitted work item, saved a second after the last change. */
function IntakeDescription({
  slug,
  projectId,
  detail,
  members,
  editable
}: {
  slug: string
  projectId: number
  detail: IntakeDetail
  members: MemberOption[]
  editable: boolean
}) {
  const t = useTranslations('intake')
  const te = useTranslations('errors')
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const latest = useRef<string | null>(null)
  const flush = async () => {
    clearTimeout(timer.current)
    const html = latest.current
    if (html === null) return
    latest.current = null
    const result = await updateIntakeIssueAction({ slug, projectId }, detail.issueId, {
      issue: { description_html: html || '<p></p>' }
    })
    if (!result.ok) toast.error(getErrorMessage(te, result.error))
  }
  const flushRef = useRef(flush)
  useEffect(() => {
    flushRef.current = flush
  })
  useEffect(() => () => void flushRef.current(), [])
  return (
    <IssueTextEditor
      id={`intake-description-${detail.issueId}`}
      variant='rich'
      scope={{ workspaceSlug: slug, projectId, entityType: EFileAssetType.ISSUE_DESCRIPTION, entityId: detail.issueId }}
      members={members}
      initialValue={detail.descriptionHtml}
      editable={editable}
      placeholder={t('descriptionPlaceholder')}
      onChange={(html, idsOnly) => {
        // Only block ids added to stored HTML: not an edit, so nothing to save (see the issue description).
        if (idsOnly) return
        latest.current = html
        clearTimeout(timer.current)
        timer.current = setTimeout(() => void flushRef.current(), 1000)
      }}
      className='min-h-24 rounded-md px-1'
    />
  )
}

function CreateIntakeDialog({ slug, project, onClose }: { slug: string; project: Project; onClose: () => void }) {
  const t = useTranslations('intake')
  const tc = useTranslations('common')
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [priority, setPriority] = useState<IssuePriority>('none')
  return (
    <Dialog open onOpenChange={value => !value && onClose()}>
      <DialogContent className='sm:max-w-lg'>
        <form
          className='space-y-4'
          onSubmit={event => {
            event.preventDefault()
            run(
              () =>
                createIntakeIssueAction(
                  { slug, projectId: project.id },
                  {
                    issue: {
                      name: name.trim(),
                      priority,
                      ...(description.trim() && { description_html: textToHtml(description) })
                    }
                  }
                ),
              issueId => {
                onClose()
                router.push(linkto.projectIntake(slug, project.id, 'open', issueId))
              }
            )
          }}
        >
          <DialogHeader>
            <DialogTitle>{t('add')}</DialogTitle>
          </DialogHeader>
          <div className='space-y-1.5'>
            <Label htmlFor='intake-name'>{t('name')}</Label>
            <Input
              id='intake-name'
              required
              autoFocus
              maxLength={255}
              value={name}
              onChange={e => setName(e.target.value)}
            />
          </div>
          <div className='space-y-1.5'>
            <Label htmlFor='intake-description'>{tc('description')}</Label>
            <Textarea
              id='intake-description'
              rows={5}
              value={description}
              onChange={e => setDescription(e.target.value)}
            />
          </div>
          <div className='flex items-center gap-2'>
            <span className='text-sm text-muted-foreground'>{t('priority')}</span>
            <PriorityPicker appearance='chip' showLabel value={priority} onChange={setPriority} />
          </div>
          <DialogFooter>
            <Button type='button' variant='secondary' onClick={onClose}>
              {tc('cancel')}
            </Button>
            <Button type='submit' disabled={pending || !name.trim()}>
              {t('submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
