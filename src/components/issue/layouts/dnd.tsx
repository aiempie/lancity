'use client'

import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine'
import { draggable, dropTargetForElements, monitorForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter'
import { autoScrollForElements } from '@atlaskit/pragmatic-drag-and-drop-auto-scroll/element'
import { attachClosestEdge, extractClosestEdge, type Edge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge'
import { useTranslations } from 'next-intl'
import { useEffect, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from 'react'
import { toast } from 'sonner'
import { Link } from '@/components/ui/custom/link'
import { canDragBetweenGroups, dropPatch } from '@/lib/issue/view'
import type { IssueGroupBy, IssueRow } from '@/types/issue/view-schema'
import { useIssueView } from '../view-context'

// Drag and drop for the list and board layouts using pragmatic-drag-and-drop. A card or row carries its
// issue and the group (and swimlane) it is shown in; a zone is a group, or a group inside a swimlane.

type Place = { groupKey: string; subGroupKey?: string }
type IssueData = { type: 'issue-item'; issueId: number } & Place
type ZoneData = { type: 'issue-zone' } & Place
const isIssue = (data: Record<string | symbol, unknown>): data is IssueData => data.type === 'issue-item'
const isZone = (data: Record<string | symbol, unknown>): data is ZoneData => data.type === 'issue-zone'

/**
 * Listen for drops anywhere in the layout and turn them into issue updates. `issuesAt` returns the issues of a
 * group (and swimlane) in display order, for the manual sort order.
 */
export function useIssueDropMonitor(
  container: RefObject<HTMLElement | null>,
  groupBy: IssueGroupBy | null,
  subGroupBy: IssueGroupBy | null,
  issuesAt: (place: Place) => IssueRow[]
) {
  const t = useTranslations('issue')
  const { issues, settings, updateIssue, canEdit } = useIssueView()
  const latest = useRef({
    issues,
    groupBy,
    subGroupBy,
    issuesAt,
    manual: settings.displayFilters.order_by === 'sort_order'
  })
  useEffect(() => {
    latest.current = {
      issues,
      groupBy,
      subGroupBy,
      issuesAt,
      manual: settings.displayFilters.order_by === 'sort_order'
    }
  })

  useEffect(() => {
    if (!container.current || !canEdit) return
    return combine(
      autoScrollForElements({ element: container.current }),
      monitorForElements({
        canMonitor: ({ source }) => isIssue(source.data),
        onDrop({ source, location }) {
          const { issues, groupBy, subGroupBy, issuesAt, manual } = latest.current
          if (!isIssue(source.data)) return
          const issue = issues.find(item => item.id === (source.data as IssueData).issueId)
          const targets = location.current.dropTargets
          const onIssue = targets.find(target => isIssue(target.data))
          const zone = targets.find(target => isZone(target.data))
          const place = (onIssue?.data ?? zone?.data) as Place | undefined
          if (!issue || !place) return
          const target = { groupKey: place.groupKey, subGroupKey: place.subGroupKey }
          const result = dropPatch({
            issue,
            from: { groupKey: source.data.groupKey, subGroupKey: source.data.subGroupKey },
            to: {
              ...target,
              onIssue: onIssue
                ? {
                    id: (onIssue.data as IssueData).issueId,
                    edge: extractClosestEdge(onIssue.data) as 'top' | 'bottom' | null
                  }
                : undefined
            },
            groupBy,
            subGroupBy,
            manual,
            targetIssues: issuesAt(target)
          })
          if ('refused' in result) {
            toast.info(result.refused === 'grouping' ? t('cannotMoveGroup') : t('manualOrderHint'))
            return
          }
          updateIssue(issue, result.patch)
        }
      })
    )
  }, [canEdit, container, t, updateIssue])
}

/** A group (or a group inside a swimlane) that accepts issues. Returns whether an issue is being dragged over it. */
export function useIssueDropZone(
  element: RefObject<HTMLElement | null>,
  place: Place,
  groupBy: IssueGroupBy | null,
  subGroupBy: IssueGroupBy | null
) {
  const { canEdit } = useIssueView()
  const [over, setOver] = useState(false)
  const { groupKey, subGroupKey } = place
  useEffect(() => {
    if (!element.current || !canEdit) return
    return dropTargetForElements({
      element: element.current,
      getData: () => ({ type: 'issue-zone', groupKey, subGroupKey }),
      canDrop: ({ source }) => {
        if (!isIssue(source.data)) return false
        const from = source.data as IssueData
        // Within its own group an issue can always move; across groups only when the grouping can change.
        const groupOk = from.groupKey === groupKey || canDragBetweenGroups(groupBy)
        const laneOk = from.subGroupKey === subGroupKey || canDragBetweenGroups(subGroupBy)
        return groupOk && laneOk
      },
      onDragEnter: () => setOver(true),
      onDragLeave: () => setOver(false),
      onDrop: () => setOver(false)
    })
  }, [canEdit, element, groupBy, groupKey, subGroupBy, subGroupKey])
  return over
}

/** A draggable list row or board card. Returns its drag state and the edge an issue would be dropped at. */
export function useDraggableIssue(element: RefObject<HTMLElement | null>, issue: IssueRow, place: Place) {
  const { canEdit } = useIssueView()
  const [dragging, setDragging] = useState(false)
  const [edge, setEdge] = useState<Edge | null>(null)
  const { groupKey, subGroupKey } = place
  const pending = issue.id < 0
  useEffect(() => {
    if (!element.current || !canEdit || pending) return
    const node = element.current
    const data = { type: 'issue-item', issueId: issue.id, groupKey, subGroupKey }
    return combine(
      draggable({
        element: node,
        getInitialData: () => data,
        onDragStart: () => setDragging(true),
        onDrop: () => setDragging(false)
      }),
      dropTargetForElements({
        element: node,
        canDrop: ({ source }) => isIssue(source.data) && (source.data as IssueData).issueId !== issue.id,
        getData: ({ input }) => attachClosestEdge(data, { input, element: node, allowedEdges: ['top', 'bottom'] }),
        onDrag: ({ self }) => setEdge(extractClosestEdge(self.data)),
        onDragLeave: () => setEdge(null),
        onDrop: () => setEdge(null)
      })
    )
  }, [canEdit, element, groupKey, issue.id, pending, subGroupKey])
  return { dragging, edge, draggable: canEdit && !pending }
}

/** Controls inside a card that handle their own clicks (property pickers, the actions menu, inputs). */
const OWN_CLICK = 'button, input, textarea, select, label, [role=menuitem], [role=option], [contenteditable=true]'

/** A plain left click, which the peek takes over; modified or middle clicks keep the browser's behaviour. */
const plainClick = (event: MouseEvent<HTMLElement>) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey

/**
 * A click anywhere on a card or row opens the issue in the peek panel. The browser fires no click after
 * a native drag, so dragging never opens it. Clicks on controls inside the card, clicks that bubble from a portal
 * (a picker's popover), and clicks that end a text selection are left alone. Ctrl/Cmd or middle click opens a tab.
 */
export function usePeekOnClick(issue: IssueRow) {
  const { peekHrefOf, openPeek } = useIssueView()
  return (event: MouseEvent<HTMLElement>) => {
    const target = event.target as Element
    if (issue.id < 0 || !event.currentTarget.contains(target) || target.closest(OWN_CLICK)) return
    const link = target.closest('a')
    if (link && !link.href.includes('peekId=')) return
    if (window.getSelection()?.toString()) return
    if (plainClick(event)) {
      event.preventDefault()
      openPeek(issue)
    } else if (!link && (event.metaKey || event.ctrlKey || event.button === 1)) {
      window.open(peekHrefOf(issue), '_blank', 'noopener')
    }
  }
}

/** The title link of an issue in a layout: a real link to the peek URL, opened in place on a plain click. */
export function PeekLink({ issue, className, children }: { issue: IssueRow; className?: string; children: ReactNode }) {
  const { peekHrefOf, openPeek } = useIssueView()
  return (
    <Link
      href={peekHrefOf(issue)}
      scroll={false}
      draggable={false}
      className={className}
      onClick={event => {
        if (!plainClick(event)) return
        event.preventDefault()
        openPeek(issue)
      }}
    >
      {children}
    </Link>
  )
}
