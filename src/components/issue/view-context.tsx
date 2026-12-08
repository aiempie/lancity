'use client'

import { useTranslations } from 'next-intl'
import { createContext, use, useMemo, useOptimistic, useState, useTransition, type ReactNode } from 'react'
import { toast } from 'sonner'
import { getErrorMessage } from '@/data/i18n/config'
import { linkto } from '@/data/linkto'
import { applyIssuePatch, filterIssues, sortIssues, type ViewOptions } from '@/lib/issue/view'
import {
  archiveIssueAction,
  createIssueAction,
  deleteIssueAction,
  saveIssueViewAction,
  updateIssueAction
} from '@/server/web/actions/issue'
import { updateViewAction } from '@/server/web/actions/view'
import type { ActionResult } from '@/types/common/schema'
import type { IssueRow, IssueViewSettings, UpdateIssueInput } from '@/types/issue/view-schema'

/** Marks the history entry `openPeek` adds, so closing the panel can go back to the layout's entry. */
export const PEEK_ENTRY = 'lancityPeek'

export type IssueProject = { id: number; name: string; identifier: string }

type OptimisticChange =
  | { type: 'update'; id: number; patch: UpdateIssueInput }
  | { type: 'create'; issue: IssueRow }
  | { type: 'delete'; id: number }

type IssueViewValue = {
  slug: string
  project: IssueProject
  options: ViewOptions
  canEdit: boolean
  isAdmin: boolean
  /** The cycle page this view belongs to; its issues only, its own display settings. */
  cycleId: number | null
  /** The module page this view belongs to, like `cycleId`. */
  moduleId: number | null
  currentUserId: number
  /** All issues of the project with pending changes applied. */
  issues: IssueRow[]
  /** Issues of the page before filters: the cycle's or module's, or all of the project. */
  scoped: IssueRow[]
  /** Issues after the user's filters, in the chosen order. */
  visible: IssueRow[]
  settings: IssueViewSettings
  updateSettings: (patch: {
    displayFilters?: Partial<IssueViewSettings['displayFilters']>
    displayProperties?: Partial<IssueViewSettings['displayProperties']>
    filters?: Partial<IssueViewSettings['filters']>
  }) => void
  updateIssue: (issue: IssueRow, patch: UpdateIssueInput) => void
  /** Create an issue from the given fields; resolves with the new id, or null when the server refused it. */
  createIssue: (fields: Partial<IssueRow> & { name: string; descriptionHtml?: string }) => Promise<number | null>
  deleteIssue: (issue: IssueRow) => void
  archiveIssue: (issue: IssueRow) => void
  identifierOf: (issue: Pick<IssueRow, 'sequenceId'>) => string
  hrefOf: (issue: Pick<IssueRow, 'sequenceId'>) => string
  /** The layout with the issue open in the peek panel. */
  peekHrefOf: (issue: Pick<IssueRow, 'id'>) => string
  /**
   * Open the issue in the peek panel. Only the URL changes (`history.pushState`, which the router picks up) and the
   * panel loads the issue itself, so the layout is not rendered again by the server. Opening from the layout adds a
   * history entry, so Back closes the panel; switching to another item while it is open replaces that entry.
   */
  openPeek: (issue: Pick<IssueRow, 'id'>) => void
  openCreate: (defaults?: Partial<IssueRow>) => void
  createDefaults: Partial<IssueRow> | null
  closeCreate: () => void
}

const IssueViewContext = createContext<IssueViewValue | null>(null)

export function useIssueView() {
  const value = use(IssueViewContext)
  if (!value) throw new Error('useIssueView must be used inside IssueViewProvider')
  return value
}

function reduce(issues: IssueRow[], change: OptimisticChange) {
  if (change.type === 'create') return [...issues, change.issue]
  if (change.type === 'delete') return issues.filter(issue => issue.id !== change.id)
  return issues.map(issue => (issue.id === change.id ? applyIssuePatch(issue, change.patch) : issue))
}

export function IssueViewProvider({
  slug,
  project,
  options,
  issues: serverIssues,
  settings: initialSettings,
  canEdit,
  isAdmin = false,
  cycleId = null,
  moduleId = null,
  savedView = null,
  basePath,
  currentUserId,
  children
}: {
  slug: string
  project: IssueProject
  options: ViewOptions
  issues: IssueRow[]
  settings: IssueViewSettings
  canEdit: boolean
  isAdmin?: boolean
  cycleId?: number | null
  moduleId?: number | null
  /** The saved view this page shows; settings are written to it when `canSave`. */
  savedView?: { id: number; canSave: boolean } | null
  /** Page the peek panel opens on; the project's issue layouts by default. */
  basePath?: string
  currentUserId: number
  children: ReactNode
}) {
  const te = useTranslations('errors')
  const [issues, change] = useOptimistic(serverIssues, reduce)
  const [settings, setSettings] = useState(initialSettings)
  const [createDefaults, setCreateDefaults] = useState<Partial<IssueRow> | null>(null)
  const [, startTransition] = useTransition()
  const scope = { slug, projectId: project.id }
  const container =
    cycleId !== null ? { kind: 'cycle', id: cycleId } : moduleId !== null ? { kind: 'module', id: moduleId } : null

  const fail = (result: ActionResult<unknown>) => {
    if (!result.ok) toast.error(getErrorMessage(te, result.error))
    return result.ok
  }

  const scoped = useMemo(
    () =>
      issues.filter(
        issue =>
          (cycleId === null || issue.cycleId === cycleId) && (moduleId === null || issue.moduleIds.includes(moduleId))
      ),
    [issues, cycleId, moduleId]
  )
  const visible = useMemo(
    () =>
      sortIssues(
        filterIssues(scoped, settings.filters, settings.displayFilters.sub_issue, options.states),
        settings.displayFilters.order_by
      ),
    [scoped, settings, options.states]
  )

  const value: IssueViewValue = {
    slug,
    project,
    options,
    canEdit,
    isAdmin,
    cycleId,
    moduleId,
    currentUserId,
    issues,
    scoped,
    visible,
    settings,
    updateSettings(patch) {
      const next = {
        displayFilters: { ...settings.displayFilters, ...patch.displayFilters },
        displayProperties: { ...settings.displayProperties, ...patch.displayProperties },
        filters: { ...settings.filters, ...patch.filters }
      }
      setSettings(next)
      startTransition(async () => {
        // A saved view stores its own settings (owner only); others change them for this visit only.
        if (savedView) {
          if (savedView.canSave)
            fail(
              await updateViewAction(scope, savedView.id, {
                filters: next.filters,
                display_filters: next.displayFilters,
                display_properties: next.displayProperties
              })
            )
          return
        }
        fail(
          await saveIssueViewAction(
            scope,
            {
              ...(patch.displayFilters && { displayFilters: next.displayFilters }),
              ...(patch.displayProperties && { displayProperties: next.displayProperties }),
              ...(patch.filters && { filters: next.filters })
            },
            container
          )
        )
      })
    },
    updateIssue(issue, patch) {
      startTransition(async () => {
        change({ type: 'update', id: issue.id, patch })
        fail(await updateIssueAction(scope, issue.id, patch))
      })
    },
    createIssue(fields) {
      return new Promise(resolve => {
        startTransition(async () => {
          const now = new Date().toISOString()
          change({
            type: 'create',
            issue: {
              id: -Date.now(),
              sequenceId: 0,
              stateId: fields.stateId ?? options.states.find(state => state.default)?.id ?? null,
              priority: 'none',
              assigneeIds: [],
              labelIds: [],
              startDate: null,
              targetDate: null,
              parentId: null,
              sortOrder: Math.max(65535, ...issues.map(issue => issue.sortOrder)) + 10000,
              createdBy: currentUserId,
              createdAt: now,
              updatedAt: now,
              completedAt: null,
              subIssuesCount: 0,
              estimatePointId: null,
              cycleId,
              moduleIds: moduleId === null ? [] : [moduleId],
              linkCount: 0,
              attachmentCount: 0,
              ...fields
            }
          })
          const result = await createIssueAction(
            scope,
            {
              name: fields.name,
              ...(fields.descriptionHtml && { descriptionHtml: fields.descriptionHtml }),
              ...(fields.stateId && { stateId: fields.stateId }),
              ...(fields.priority && { priority: fields.priority }),
              ...(fields.assigneeIds?.length && { assigneeIds: fields.assigneeIds }),
              ...(fields.labelIds?.length && { labelIds: fields.labelIds }),
              ...(fields.startDate && { startDate: fields.startDate }),
              ...(fields.targetDate && { targetDate: fields.targetDate }),
              ...(fields.parentId && { parentId: fields.parentId }),
              ...(fields.estimatePointId && { estimatePointId: fields.estimatePointId })
            },
            container
          )
          resolve(fail(result) && result.ok ? result.data.id : null)
        })
      })
    },
    deleteIssue(issue) {
      startTransition(async () => {
        change({ type: 'delete', id: issue.id })
        fail(await deleteIssueAction(scope, issue.id))
      })
    },
    archiveIssue(issue) {
      startTransition(async () => {
        change({ type: 'delete', id: issue.id })
        fail(await archiveIssueAction(scope, issue.id))
      })
    },
    identifierOf: issue => `${project.identifier}-${issue.sequenceId}`,
    hrefOf: issue => linkto.workItem(slug, `${project.identifier}-${issue.sequenceId}`),
    peekHrefOf: issue => `${basePath ?? linkto.projectIssues(slug, project.id)}?peekId=${issue.id}`,
    openPeek: issue => {
      const href = `${basePath ?? linkto.projectIssues(slug, project.id)}?peekId=${issue.id}`
      if (new URLSearchParams(window.location.search).has('peekId'))
        window.history.replaceState({ [PEEK_ENTRY]: Boolean(window.history.state?.[PEEK_ENTRY]) }, '', href)
      // Only our marker: copying the router's own keys would make it treat the entry as its own and miss the change.
      else window.history.pushState({ [PEEK_ENTRY]: true }, '', href)
    },
    openCreate: defaults => setCreateDefaults(defaults ?? {}),
    createDefaults,
    closeCreate: () => setCreateDefaults(null)
  }

  return <IssueViewContext value={value}>{children}</IssueViewContext>
}
