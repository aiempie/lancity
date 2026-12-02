'use client'

import {
  ArchiveIcon,
  ArrowSquareOutIcon,
  DotsThreeIcon,
  LinkIcon,
  LinkSimpleIcon,
  PaperclipIcon,
  PlusIcon,
  TreeStructureIcon,
  TrashIcon,
  XCircleIcon
} from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/custom/confirm-dialog'
import { Input } from '@/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { removeCycleIssueAction } from '@/server/web/actions/cycle'
import { removeModuleIssueAction } from '@/server/web/actions/module'
import { cn } from '@/lib/utils'
import type { IssueRow } from '@/types/issue/view-schema'
import { DatePicker, EstimatePicker, LabelsPicker, MembersPicker, PriorityPicker, StatePicker } from './pickers'
import { useIssueView } from './view-context'

/** Property chips of a list row or board card, limited to the properties the user chose to display. */
export function IssueProperties({ issue, className }: { issue: IssueRow; className?: string }) {
  const t = useTranslations('issue')
  const { options, settings, updateIssue, canEdit } = useIssueView()
  const show = settings.displayProperties
  const disabled = !canEdit || issue.id < 0
  return (
    <div className={cn('flex flex-wrap items-center gap-1.5', className)}>
      {show.state && (
        <StatePicker
          states={options.states}
          value={issue.stateId}
          disabled={disabled}
          onChange={stateId => updateIssue(issue, { stateId })}
        />
      )}
      {show.priority && (
        <PriorityPicker
          value={issue.priority}
          disabled={disabled}
          onChange={priority => updateIssue(issue, { priority })}
        />
      )}
      {show.start_date && (
        <DatePicker
          kind='start'
          value={issue.startDate}
          max={issue.targetDate}
          disabled={disabled}
          onChange={startDate => updateIssue(issue, { startDate })}
        />
      )}
      {show.due_date && (
        <DatePicker
          kind='due'
          value={issue.targetDate}
          min={issue.startDate}
          disabled={disabled}
          onChange={targetDate => updateIssue(issue, { targetDate })}
        />
      )}
      {show.assignee && (
        <MembersPicker
          members={options.members}
          value={issue.assigneeIds}
          disabled={disabled}
          onChange={assigneeIds => updateIssue(issue, { assigneeIds })}
        />
      )}
      {show.estimate && options.estimate && (
        <EstimatePicker
          estimate={options.estimate}
          value={issue.estimatePointId}
          disabled={disabled}
          onChange={estimatePointId => updateIssue(issue, { estimatePointId })}
        />
      )}
      {show.labels && (
        <LabelsPicker
          labels={options.labels}
          value={issue.labelIds}
          disabled={disabled}
          onChange={labelIds => updateIssue(issue, { labelIds })}
        />
      )}
      {show.sub_issue_count && issue.subIssuesCount > 0 && (
        <Counter icon={<TreeStructureIcon />} label={t('subIssueCount', { count: issue.subIssuesCount })}>
          {issue.subIssuesCount}
        </Counter>
      )}
      {show.link && issue.linkCount > 0 && (
        <Counter icon={<LinkSimpleIcon />} label={t('linkCount', { count: issue.linkCount })}>
          {issue.linkCount}
        </Counter>
      )}
      {show.attachment_count && issue.attachmentCount > 0 && (
        <Counter icon={<PaperclipIcon />} label={t('attachmentCount', { count: issue.attachmentCount })}>
          {issue.attachmentCount}
        </Counter>
      )}
    </div>
  )
}

function Counter({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <span
      title={label}
      aria-label={label}
      className='inline-flex h-6 items-center gap-1 rounded-md border px-1.5 text-xs text-muted-foreground'
    >
      {icon}
      {children}
    </span>
  )
}

/** "…" menu of an issue: open, copy link, archive (completed or cancelled only, like Plane) and delete. */
export function IssueMenu({ issue, className }: { issue: IssueRow; className?: string }) {
  const t = useTranslations('issue')
  const tc = useTranslations('common')
  const router = useRouter()
  const { options, hrefOf, identifierOf, deleteIssue, archiveIssue, canEdit, cycleId, moduleId, slug, project } =
    useIssueView()
  const { run } = useServerAction()
  const [confirming, setConfirming] = useState(false)
  const group = options.states.find(state => state.id === issue.stateId)?.group
  if (issue.id < 0) return null

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              size='icon-xs'
              variant='ghost'
              aria-label={t('actionsFor', { id: identifierOf(issue) })}
              className={className}
              onClick={event => event.stopPropagation()}
            >
              <DotsThreeIcon />
            </Button>
          }
        />
        <DropdownMenuContent align='end' onClick={event => event.stopPropagation()}>
          <DropdownMenuItem onClick={() => router.push(hrefOf(issue))}>
            <ArrowSquareOutIcon />
            {t('open')}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              void navigator.clipboard.writeText(new URL(hrefOf(issue), window.location.origin).toString())
              toast.success(tc('linkCopied'))
            }}
          >
            <LinkIcon />
            {tc('copyLink')}
          </DropdownMenuItem>
          {canEdit && (
            <>
              <DropdownMenuItem
                disabled={group !== 'completed' && group !== 'cancelled'}
                title={group !== 'completed' && group !== 'cancelled' ? t('archiveHint') : undefined}
                onClick={() => archiveIssue(issue)}
              >
                <ArchiveIcon />
                {t('archive')}
              </DropdownMenuItem>
              {cycleId !== null && issue.cycleId === cycleId && (
                <DropdownMenuItem
                  onClick={() => run(() => removeCycleIssueAction({ slug, projectId: project.id }, cycleId, issue.id))}
                >
                  <XCircleIcon />
                  {t('removeFromCycle')}
                </DropdownMenuItem>
              )}
              {moduleId !== null && issue.moduleIds.includes(moduleId) && (
                <DropdownMenuItem
                  onClick={() =>
                    run(() => removeModuleIssueAction({ slug, projectId: project.id }, moduleId, issue.id))
                  }
                >
                  <XCircleIcon />
                  {t('removeFromModule')}
                </DropdownMenuItem>
              )}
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
        title={t('deleteTitle', { id: identifierOf(issue) })}
        description={t('deleteDescription')}
        confirmLabel={tc('delete')}
        onConfirm={() => {
          setConfirming(false)
          deleteIssue(issue)
        }}
      />
    </>
  )
}

/**
 * Plane's inline "New work item": type a title and press Enter to create it with the values of the group it sits
 * in. The input stays open for the next one; Escape closes it.
 */
export function QuickAdd({
  defaults,
  className,
  compact = false
}: {
  defaults: Partial<IssueRow>
  className?: string
  compact?: boolean
}) {
  const t = useTranslations('issue')
  const { createIssue, canEdit, project } = useIssueView()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const input = useRef<HTMLInputElement>(null)
  if (!canEdit) return null

  if (!open)
    return (
      <Button
        variant='ghost'
        onClick={() => setOpen(true)}
        className={cn(
          'h-auto w-full justify-start rounded-none border-0 px-3 py-1.5 font-normal text-muted-foreground',
          compact && 'px-1.5 py-1 text-xs',
          className,
          // Button sets a transparent border; callers pass dividers such as `border-b`.
          'border-border'
        )}
      >
        <PlusIcon className='size-3.5' />
        {compact ? t('add') : t('newWorkItem')}
      </Button>
    )

  return (
    <form
      className={cn('flex items-center gap-2 border-y bg-background px-3 py-1.5', compact && 'px-1.5', className)}
      onSubmit={event => {
        event.preventDefault()
        const title = name.trim()
        if (!title) return
        setName('')
        void createIssue({ ...defaults, name: title })
        input.current?.focus()
      }}
    >
      {!compact && <span className='font-mono text-xs text-muted-foreground'>{project.identifier}</span>}
      <Input
        ref={input}
        autoFocus
        aria-label={t('newWorkItem')}
        placeholder={t('quickAddPlaceholder')}
        maxLength={255}
        value={name}
        onChange={event => setName(event.target.value)}
        onKeyDown={event => event.key === 'Escape' && setOpen(false)}
        onBlur={() => !name.trim() && setOpen(false)}
        className='h-auto min-w-0 flex-1 rounded-none border-0 bg-transparent p-0 text-sm shadow-none focus-visible:ring-0 md:text-sm dark:bg-transparent'
      />
      {!compact && <span className='hidden text-xs text-muted-foreground sm:inline'>{t('quickAddHint')}</span>}
    </form>
  )
}
