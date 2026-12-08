'use client'

import { CaretDownIcon, CaretLeftIcon, CaretRightIcon, ClockCounterClockwiseIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { Fragment, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Separator } from '@/components/ui/separator'
import { MemberAvatar } from '@/components/workspace/logos'
import { getErrorMessage } from '@/data/i18n/config'
import type { ViewOptions } from '@/lib/issue/view'
import { cn } from '@/lib/utils'
import { getDescriptionVersionAction } from '@/server/web/actions/issue'
import { EFileAssetType } from '@/types/editor/schema'
import type { DescriptionVersionView, IssueDetailData, MemberOption, UpdateIssueInput } from '@/types/issue/view-schema'
import { IssueTextEditor } from './description-editor'
import { DatePicker, MembersPicker, PriorityPicker, StatePicker } from './pickers'
import { RelativeTime } from './relative-time'

type Scope = { slug: string; projectId: number }

/**
 * Metadata row: state, priority, assignees, start and due date in one row under the title. The dividers
 * hide when the panel is narrower than 52rem and the cells wrap.
 */
export function IssueMetaRow({
  issue,
  options,
  canEdit,
  onChange
}: {
  issue: IssueDetailData['issue']
  options: ViewOptions
  canEdit: boolean
  onChange: (patch: UpdateIssueInput) => void
}) {
  const cells: ReactNode[] = [
    <StatePicker
      key='state'
      appearance='field'
      states={options.states}
      value={issue.stateId}
      disabled={!canEdit}
      onChange={stateId => onChange({ stateId })}
    />,
    <PriorityPicker
      key='priority'
      appearance='field'
      value={issue.priority}
      disabled={!canEdit}
      onChange={priority => onChange({ priority })}
    />,
    <MembersPicker
      key='assignees'
      appearance='field'
      members={options.members}
      value={issue.assigneeIds}
      disabled={!canEdit}
      onChange={assigneeIds => onChange({ assigneeIds })}
    />,
    <DatePicker
      key='start'
      appearance='field'
      kind='start'
      value={issue.startDate}
      max={issue.targetDate}
      disabled={!canEdit}
      onChange={startDate => onChange({ startDate })}
    />,
    <DatePicker
      key='due'
      appearance='field'
      kind='due'
      value={issue.targetDate}
      min={issue.startDate}
      disabled={!canEdit}
      onChange={targetDate => onChange({ targetDate })}
    />
  ]
  return (
    <div className='@container/meta -ml-1'>
      <div className='flex w-full flex-wrap items-center gap-y-1'>
        {cells.map((cell, index) => (
          <Fragment key={index}>
            {index > 0 && (
              <Separator
                orientation='vertical'
                className='mx-0.5 h-6 data-vertical:self-center @max-[52rem]/meta:hidden'
              />
            )}
            <div className='max-w-full min-w-24 flex-1 px-0.5'>{cell}</div>
          </Fragment>
        ))}
      </div>
    </div>
  )
}

/**
 * Collapsible overflow container: a long description is clipped at `maxHeight` behind a fade and a "Show all" toggle.
 * Focusing inside expands it.
 */
export function DescriptionOverflow({ children, maxHeight = 220 }: { children: ReactNode; maxHeight?: number }) {
  const t = useTranslations('issue')
  const content = useRef<HTMLDivElement>(null)
  const id = useId()
  const [height, setHeight] = useState<number | null>(null)
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    const element = content.current
    if (!element) return
    const measure = () => setHeight(element.getBoundingClientRect().height)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const overflowing = height !== null && height > maxHeight
  let style: CSSProperties | undefined
  if (height === null) style = { maxHeight }
  else if (overflowing) style = { height: expanded ? height : maxHeight }

  return (
    <div>
      <div
        id={id}
        className={cn(
          'relative',
          (height === null || (overflowing && !expanded)) && 'overflow-hidden',
          overflowing && 'transition-[height] duration-300 ease-in-out motion-reduce:transition-none'
        )}
        style={style}
        onFocus={() => overflowing && !expanded && setExpanded(true)}
      >
        <div ref={content}>{children}</div>
        {overflowing && !expanded && (
          <div className='pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-linear-to-t from-card to-transparent' />
        )}
      </div>
      {overflowing && (
        <Button
          size='xs'
          variant='ghost'
          className='mt-1 text-primary'
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setExpanded(value => !value)}
        >
          {expanded ? t('detail.showLess') : t('detail.showAll')}
        </Button>
      )}
    </div>
  )
}

/**
 * Description version history: "Last edited by … 5 minutes ago" opens the saved versions of the description; one
 * opens in a dialog with previous/next and Restore.
 */
export function DescriptionVersions({
  scope,
  issueId,
  versions,
  members,
  createdBy,
  createdAt,
  canRestore,
  onRestore
}: {
  scope: Scope
  issueId: number
  versions: DescriptionVersionView[]
  members: MemberOption[]
  createdBy: number | null
  createdAt: string
  canRestore: boolean
  onRestore: (html: string) => void
}) {
  const t = useTranslations('issue')
  const tc = useTranslations('common')
  const te = useTranslations('errors')
  const [active, setActive] = useState<number | null>(null)
  const [html, setHtml] = useState<Record<number, string>>({})
  const nameOf = (id: number | null) => members.find(member => member.id === id)?.name ?? t('detail.formerMember')
  const latest = versions[0]
  const index = versions.findIndex(version => version.id === active)
  const current = index >= 0 ? versions[index] : undefined

  async function open(versionId: number) {
    setActive(versionId)
    if (html[versionId] !== undefined) return
    const result = await getDescriptionVersionAction(scope, issueId, versionId)
    if (result.ok) setHtml(previous => ({ ...previous, [versionId]: result.data.html }))
    else toast.error(getErrorMessage(te, result.error))
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={!versions.length}
          render={<Button size='sm' variant='ghost' className='h-7 gap-1 px-2 font-normal text-muted-foreground' />}
        >
          <ClockCounterClockwiseIcon className='size-3.5' />
          <span className='text-xs'>
            {t('detail.lastEditedBy')} <span className='font-medium'>{nameOf(latest?.ownedById ?? createdBy)}</span>{' '}
            <RelativeTime at={latest?.savedAt ?? createdAt} />
          </span>
          {versions.length > 0 && <CaretDownIcon className='size-3.5' />}
        </DropdownMenuTrigger>
        <DropdownMenuContent align='end' className='w-64'>
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t('detail.previouslyEditedBy')}</DropdownMenuLabel>
            {versions.map(version => (
              <DropdownMenuItem key={version.id} onClick={() => void open(version.id)}>
                <MemberAvatar name={nameOf(version.ownedById)} />
                <span className='min-w-0 flex-1 truncate'>{nameOf(version.ownedById)}</span>
                <span className='shrink-0 text-xs text-muted-foreground'>
                  <RelativeTime at={version.savedAt} />
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={current !== undefined} onOpenChange={open => !open && setActive(null)}>
        <DialogContent className='flex max-h-[85svh] flex-col gap-3 sm:max-w-3xl' data-prevent-outside-click>
          <DialogHeader>
            <DialogTitle>{t('detail.versionHistory')}</DialogTitle>
            {current && (
              <DialogDescription className='flex items-center gap-1.5'>
                {t('detail.editedBy')}
                <MemberAvatar name={nameOf(current.ownedById)} />
                <span className='font-medium text-foreground'>{nameOf(current.ownedById)}</span>
                <span>·</span>
                <RelativeTime at={current.savedAt} />
                <span className='ml-auto flex items-center gap-1'>
                  {/* Newest first: "previous" moves to a newer version. */}
                  <Button
                    size='icon-xs'
                    variant='ghost'
                    aria-label={t('detail.previousVersion')}
                    disabled={index <= 0}
                    onClick={() => void open(versions[index - 1].id)}
                  >
                    <CaretLeftIcon />
                  </Button>
                  <Button
                    size='icon-xs'
                    variant='ghost'
                    aria-label={t('detail.nextVersion')}
                    disabled={index >= versions.length - 1}
                    onClick={() => void open(versions[index + 1].id)}
                  >
                    <CaretRightIcon />
                  </Button>
                </span>
              </DialogDescription>
            )}
          </DialogHeader>
          <div className='min-h-40 overflow-y-auto rounded-lg border bg-card px-3 py-2'>
            {current && html[current.id] !== undefined ? (
              <IssueTextEditor
                key={current.id}
                id={`issue-description-version-${current.id}`}
                variant='rich'
                scope={{
                  workspaceSlug: scope.slug,
                  projectId: scope.projectId,
                  entityType: EFileAssetType.ISSUE_DESCRIPTION,
                  entityId: issueId
                }}
                members={members}
                initialValue={html[current.id]}
                editable={false}
              />
            ) : (
              <p className='text-sm text-muted-foreground'>{t('detail.loadingVersion')}</p>
            )}
          </div>
          <DialogFooter>
            <Button variant='secondary' onClick={() => setActive(null)}>
              {tc('cancel')}
            </Button>
            {canRestore && (
              <Button
                disabled={!current || html[current.id] === undefined}
                onClick={() => {
                  if (!current) return
                  onRestore(html[current.id])
                  setActive(null)
                }}
              >
                {t('detail.restoreVersion')}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
