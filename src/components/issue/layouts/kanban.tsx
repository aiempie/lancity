'use client'

import { CaretRightIcon, PlusIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useCallback, useRef, useState } from 'react'
import { Link } from '@/components/ui/custom/link'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { groupDefaults, groupIssues, issueGroupKeys, type IssueGroup } from '@/lib/issue/view'
import { cn } from '@/lib/utils'
import type { IssueGroupBy, IssueRow } from '@/types/issue/view-schema'
import { useGroupTitle } from '../group-title'
import { IssueMenu, IssueProperties, QuickAdd } from '../issue-parts'
import { useIssueView } from '../view-context'
import { useDraggableIssue, useIssueDropMonitor, useIssueDropZone } from './dnd'

/** Plane's board. With `sub_group_by` the columns repeat in one swimlane per sub-group value. */
export function KanbanLayout() {
  const { visible, settings, options } = useIssueView()
  // A board needs columns; ungrouped falls back to states, as in Plane.
  const groupBy = settings.displayFilters.group_by ?? 'state'
  const subGroupBy =
    settings.displayFilters.sub_group_by && settings.displayFilters.sub_group_by !== groupBy
      ? settings.displayFilters.sub_group_by
      : null
  const showEmpty = settings.displayFilters.show_empty_groups
  const columns = groupIssues(visible, groupBy, options, showEmpty)
  const lanes = subGroupBy ? groupIssues(visible, subGroupBy, options, showEmpty) : null
  const board = useRef<HTMLDivElement>(null)

  const issuesAt = useCallback(
    ({ groupKey, subGroupKey }: { groupKey: string; subGroupKey?: string }) =>
      visible.filter(
        issue =>
          issueGroupKeys(issue, groupBy, options).includes(groupKey) &&
          (subGroupKey === undefined || issueGroupKeys(issue, subGroupBy, options).includes(subGroupKey))
      ),
    [visible, groupBy, subGroupBy, options]
  )
  useIssueDropMonitor(board, groupBy, subGroupBy, issuesAt)

  if (!lanes)
    return (
      <div ref={board} className='flex min-h-0 flex-1 gap-3 overflow-auto p-3'>
        {columns.map(group => (
          <Column key={group.key} group={group} groupBy={groupBy} subGroupBy={null} />
        ))}
      </div>
    )

  return (
    <div ref={board} className='min-h-0 flex-1 overflow-auto p-3'>
      <div className='sticky top-0 z-10 mb-2 flex gap-3 bg-background pl-6'>
        {columns.map(group => (
          <ColumnHeader key={group.key} groupKey={group.key} groupBy={groupBy} count={group.issues.length} />
        ))}
      </div>
      {lanes.map(lane => (
        <Swimlane
          key={lane.key}
          lane={lane}
          columnKeys={columns.map(column => column.key)}
          groupBy={groupBy}
          subGroupBy={subGroupBy!}
        />
      ))}
    </div>
  )
}

function Swimlane({
  lane,
  columnKeys,
  groupBy,
  subGroupBy
}: {
  lane: IssueGroup
  columnKeys: string[]
  groupBy: IssueGroupBy
  subGroupBy: IssueGroupBy
}) {
  const { options } = useIssueView()
  const { title, icon } = useGroupTitle(subGroupBy, options)(lane.key)
  const [open, setOpen] = useState(true)
  return (
    <Collapsible render={<section aria-label={title} className='mb-3' />} open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger className='sticky left-0 mb-1.5 flex items-center gap-2 rounded-sm text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50'>
        <CaretRightIcon className={cn('size-3 transition-transform', open && 'rotate-90')} />
        <span className='flex size-4 items-center justify-center [&_svg]:size-3.5'>{icon}</span>
        {title}
        <span className='text-xs text-muted-foreground'>{lane.issues.length}</span>
      </CollapsibleTrigger>
      <CollapsibleContent className='flex gap-3 pl-6'>
        {columnKeys.map(key => (
          <Column
            key={key}
            group={{
              key,
              issues: lane.issues.filter(issue => issueGroupKeys(issue, groupBy, options).includes(key))
            }}
            groupBy={groupBy}
            subGroupBy={subGroupBy}
            laneKey={lane.key}
            compactHeader
          />
        ))}
      </CollapsibleContent>
    </Collapsible>
  )
}

function ColumnHeader({
  groupKey,
  groupBy,
  count,
  laneDefaults
}: {
  groupKey: string
  groupBy: IssueGroupBy
  count: number
  laneDefaults?: Partial<IssueRow>
}) {
  const t = useTranslations('issue')
  const { options, canEdit, openCreate } = useIssueView()
  const { title, icon } = useGroupTitle(groupBy, options)(groupKey)
  return (
    <header className='flex w-72 shrink-0 items-center gap-2 px-2.5 py-2 text-sm font-medium'>
      <span className='flex size-4 items-center justify-center [&_svg]:size-3.5'>{icon}</span>
      <span className='truncate'>{title}</span>
      <span className='text-xs text-muted-foreground'>{count}</span>
      {canEdit && (
        <Button
          variant='ghost'
          size='icon-xs'
          aria-label={t('addTo', { group: title })}
          title={t('addTo', { group: title })}
          onClick={() => openCreate({ ...laneDefaults, ...groupDefaults(groupBy, groupKey) })}
          className='ml-auto text-muted-foreground hover:bg-background'
        >
          <PlusIcon className='size-3.5' />
        </Button>
      )}
    </header>
  )
}

function Column({
  group,
  groupBy,
  subGroupBy,
  laneKey,
  compactHeader = false
}: {
  group: IssueGroup
  groupBy: IssueGroupBy
  subGroupBy: IssueGroupBy | null
  laneKey?: string
  compactHeader?: boolean
}) {
  const { options } = useIssueView()
  const { title } = useGroupTitle(groupBy, options)(group.key)
  const list = useRef<HTMLDivElement>(null)
  const over = useIssueDropZone(list, { groupKey: group.key, subGroupKey: laneKey }, groupBy, subGroupBy)
  const laneDefaults = laneKey !== undefined && subGroupBy ? groupDefaults(subGroupBy, laneKey) : {}
  const defaults = { ...laneDefaults, ...groupDefaults(groupBy, group.key) }

  return (
    <section aria-label={title} className='flex w-72 shrink-0 flex-col rounded-lg bg-muted/50'>
      {!compactHeader && <ColumnHeader groupKey={group.key} groupBy={groupBy} count={group.issues.length} />}
      <div
        ref={list}
        data-zone={laneKey === undefined ? group.key : `${laneKey}/${group.key}`}
        className={cn(
          'flex min-h-24 flex-1 flex-col gap-2 overflow-y-auto rounded-md p-2 transition-colors',
          !compactHeader && 'pt-0',
          over && 'bg-primary/10 ring-1 ring-primary/40'
        )}
      >
        {group.issues.map(issue => (
          <Card key={`${group.key}-${issue.id}`} issue={issue} groupKey={group.key} laneKey={laneKey} />
        ))}
        <QuickAdd defaults={defaults} compact className='rounded-md' />
      </div>
    </section>
  )
}

function Card({ issue, groupKey, laneKey }: { issue: IssueRow; groupKey: string; laneKey?: string }) {
  const { settings, identifierOf, peekHrefOf } = useIssueView()
  const element = useRef<HTMLDivElement>(null)
  const { dragging, edge, draggable } = useDraggableIssue(element, issue, { groupKey, subGroupKey: laneKey })
  const pending = issue.id < 0

  return (
    <div
      ref={element}
      data-issue-card={issue.id}
      className={cn(
        'group relative space-y-2 rounded-md border bg-card p-2.5 shadow-xs',
        draggable && 'cursor-grab active:cursor-grabbing',
        dragging && 'opacity-40',
        pending && 'opacity-60'
      )}
    >
      {edge && (
        <span
          aria-hidden
          className={cn('absolute inset-x-0 h-0.5 rounded bg-primary', edge === 'top' ? '-top-1.5' : '-bottom-1.5')}
        />
      )}
      <div className='flex items-start gap-2'>
        <div className='min-w-0 flex-1'>
          {settings.displayProperties.key && (
            <p className='font-mono text-xs text-muted-foreground'>{pending ? '…' : identifierOf(issue)}</p>
          )}
          {pending ? (
            <p className='text-sm break-words'>{issue.name}</p>
          ) : (
            <Link
              href={peekHrefOf(issue)}
              scroll={false}
              draggable={false}
              className='text-sm break-words hover:underline'
            >
              {issue.name}
            </Link>
          )}
        </div>
        <IssueMenu issue={issue} className='opacity-0 group-focus-within:opacity-100 group-hover:opacity-100' />
      </div>
      <IssueProperties issue={issue} />
    </div>
  )
}
