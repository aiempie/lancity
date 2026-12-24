'use client'

import { CaretRightIcon, PlusIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useCallback, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { ALL_GROUP, groupDefaults, groupIssues, issueGroupKeys, type IssueGroup } from '@/lib/issue/view'
import { cn } from '@/lib/utils'
import type { IssueGroupBy, IssueRow } from '@/types/issue/view-schema'
import { useGroupTitle } from '../group-title'
import { IssueMenu, IssueProperties, QuickAdd } from '../issue-parts'
import { useIssueView } from '../view-context'
import { useDraggableIssue, useIssueDropMonitor, useIssueDropZone, usePeekOnClick, PeekLink } from './dnd'
import { EmptyIssues } from './empty'

export function ListLayout() {
  const t = useTranslations('issue')
  const { visible, settings, options, canEdit, openCreate } = useIssueView()
  const groupBy = settings.displayFilters.group_by
  const groups = groupIssues(visible, groupBy, options, settings.displayFilters.show_empty_groups)
  const title = useGroupTitle(groupBy, options)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const container = useRef<HTMLDivElement>(null)
  const issuesAt = useCallback(
    ({ groupKey }: { groupKey: string }) =>
      groupKey === ALL_GROUP
        ? visible
        : visible.filter(issue => issueGroupKeys(issue, groupBy, options).includes(groupKey)),
    [visible, groupBy, options]
  )
  useIssueDropMonitor(container, groupBy, null, issuesAt)

  if (!visible.length && !groupBy) return <EmptyIssues />

  return (
    <div ref={container} className='scrollbar-sm min-h-0 flex-1 overflow-auto'>
      {groups.map(group => {
        const { title: name, icon } = title(group.key)
        const isCollapsed = collapsed.has(group.key)
        const defaults = groupDefaults(groupBy, group.key)
        return (
          <Collapsible
            key={group.key}
            render={<section aria-label={name} />}
            open={!isCollapsed}
            onOpenChange={open =>
              setCollapsed(previous => {
                const next = new Set(previous)
                if (open) next.delete(group.key)
                else next.add(group.key)
                return next
              })
            }
          >
            {groupBy && (
              <header className='sticky top-0 z-10 flex items-center gap-2 border-b bg-muted/60 px-3 py-1.5 backdrop-blur'>
                <CollapsibleTrigger className='flex min-w-0 items-center gap-2 rounded-sm text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50'>
                  <CaretRightIcon className={cn('size-3 transition-transform', !isCollapsed && 'rotate-90')} />
                  <span className='flex size-4 items-center justify-center [&_svg]:size-3.5'>{icon}</span>
                  <span className='truncate'>{name}</span>
                  <span className='text-xs text-muted-foreground'>{group.issues.length}</span>
                </CollapsibleTrigger>
                {canEdit && (
                  <Button
                    variant='ghost'
                    size='icon-xs'
                    aria-label={t('addTo', { group: name })}
                    title={t('addTo', { group: name })}
                    onClick={() => openCreate(defaults)}
                    className='ml-auto text-muted-foreground hover:bg-background'
                  >
                    <PlusIcon className='size-3.5' />
                  </Button>
                )}
              </header>
            )}
            <CollapsibleContent>
              <GroupRows group={group} groupBy={groupBy} />
              <QuickAdd defaults={defaults} className='border-b' />
            </CollapsibleContent>
          </Collapsible>
        )
      })}
    </div>
  )
}

/** Rows of one group; the group is also a drop zone, so an issue can be dropped below its last row. */
function GroupRows({ group, groupBy }: { group: IssueGroup; groupBy: IssueGroupBy | null }) {
  const zone = useRef<HTMLUListElement>(null)
  const over = useIssueDropZone(zone, { groupKey: group.key }, groupBy, null)
  return (
    <ul ref={zone} data-zone={group.key} className={cn('min-h-2 transition-colors', over && 'bg-primary/5')}>
      {group.issues.map(issue => (
        <li key={`${group.key}-${issue.id}`}>
          <ListRow issue={issue} groupKey={group.key} />
        </li>
      ))}
    </ul>
  )
}

function ListRow({ issue, groupKey }: { issue: IssueRow; groupKey: string }) {
  const { settings, identifierOf } = useIssueView()
  const element = useRef<HTMLDivElement>(null)
  const { dragging, edge, draggable } = useDraggableIssue(element, issue, { groupKey })
  const openPeek = usePeekOnClick(issue)
  const pending = issue.id < 0
  return (
    <div
      ref={element}
      data-issue-row={issue.id}
      onClick={openPeek}
      onAuxClick={openPeek}
      className={cn(
        'group relative flex min-h-11 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 border-b px-3 py-1.5 hover:bg-muted/40',
        draggable && 'active:cursor-grabbing',
        dragging && 'opacity-40',
        pending && 'opacity-60'
      )}
    >
      {edge && (
        <span
          aria-hidden
          className={cn('absolute inset-x-0 z-10 h-0.5 bg-primary', edge === 'top' ? '-top-px' : '-bottom-px')}
        />
      )}
      <div className='flex min-w-0 flex-1 items-center gap-3'>
        {settings.displayProperties.key && (
          <span className='w-16 shrink-0 font-mono text-xs text-muted-foreground'>
            {pending ? '…' : identifierOf(issue)}
          </span>
        )}
        {pending ? (
          <span className='truncate text-sm'>{issue.name}</span>
        ) : (
          <PeekLink issue={issue} className='truncate text-sm hover:underline'>
            {issue.name}
          </PeekLink>
        )}
      </div>
      <IssueProperties issue={issue} className='justify-end' />
      <IssueMenu issue={issue} className='opacity-0 group-focus-within:opacity-100 group-hover:opacity-100' />
    </div>
  )
}
