'use client'

import { AppWindowIcon, ArrowRightIcon, RectangleIcon, SquareHalfIcon } from '@phosphor-icons/react'
import { usePathname, useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { Skeleton } from '@/components/ui/skeleton'
import { getErrorMessage } from '@/data/i18n/config'
import { getIssueDetailAction } from '@/server/web/actions/issue'
import { cn } from '@/lib/utils'
import type { IssueDetailData, IssueRow } from '@/types/issue/view-schema'
import { IssueDetail } from './issue-detail'
import { PEEK_ENTRY, useIssueView } from './view-context'

export type PeekMode = 'side-peek' | 'modal' | 'full-screen'
const PEEK_MODES: PeekMode[] = ['side-peek', 'modal', 'full-screen']
const PEEK_MODE_KEY = 'lancity:peek-mode'
const PEEK_MODE_EVENT = 'lancity:peek-mode'

const MODE_ICONS: Record<PeekMode, ReactNode> = {
  'side-peek': <SquareHalfIcon className='-scale-x-100' />,
  modal: <AppWindowIcon />,
  'full-screen': <RectangleIcon weight='fill' />
}

/** The chosen peek layout, remembered in localStorage across opens. */
function usePeekMode(): [PeekMode, (mode: PeekMode) => void] {
  const mode = useSyncExternalStore(
    listener => {
      window.addEventListener(PEEK_MODE_EVENT, listener)
      window.addEventListener('storage', listener)
      return () => {
        window.removeEventListener(PEEK_MODE_EVENT, listener)
        window.removeEventListener('storage', listener)
      }
    },
    () => {
      const stored = window.localStorage.getItem(PEEK_MODE_KEY)
      return PEEK_MODES.includes(stored as PeekMode) ? (stored as PeekMode) : 'side-peek'
    },
    () => 'side-peek' as const
  )
  const set = useCallback((next: PeekMode) => {
    window.localStorage.setItem(PEEK_MODE_KEY, next)
    window.dispatchEvent(new Event(PEEK_MODE_EVENT))
  }, [])
  return [mode, set]
}

/** True while an editor inside `root` shows a slash, mention or emoji menu. */
function editorDropbarOpen(root: Element | null) {
  if (!root) return false
  return [...root.querySelectorAll('.ProseMirror')].some(node => {
    const editor = (node as HTMLElement & { editor?: { storage?: Record<string, unknown> } }).editor
    const utility = editor?.storage?.utility as { activeDropbarExtensions?: unknown[] } | undefined
    return Boolean(utility?.activeDropbarExtensions?.length)
  })
}

/** A Base UI popup (menu, select, popover, dialog) that is open on top of the page. */
function popupOpen() {
  return Boolean(document.querySelector('[data-base-ui-portal] [data-open]'))
}

/**
 * Outside click handler for the peek panel: a press outside the panel closes it, except on the app sidebar, inside a
 * portaled popup or toast, on an element marked `data-prevent-outside-click`, or on a work item card, row or peek link
 * (they open their own work item).
 */
function useOutsideClose(panel: React.RefObject<HTMLElement | null>, open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return
      const path = event.composedPath().filter((node): node is Element => node instanceof Element)
      if (!panel.current || path.includes(panel.current)) return
      const keep = path.some(element =>
        element.matches(
          '[data-slot=sidebar], [data-base-ui-portal], [data-sonner-toaster], [data-prevent-outside-click], [data-issue-card], [data-issue-row], [data-peek-trigger], a[href*="peekId="], .editor-image-full-screen-modal'
        )
      )
      if (keep || editorDropbarOpen(panel.current)) return
      close()
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [panel, open, close])
}

const peekIdOf = (value: string | null) => (value && /^[1-9]\d{0,15}$/.test(value) ? Number(value) : null)

/**
 * Peek overview: the work item over the layout, opened by `?peekId=`. The layout stays usable beside it.
 * Opening only replaces the URL (see `openPeek`); the panel follows the URL and loads the issue with an action. The
 * page still renders it for a link that already carries `?peekId=`, and after a change revalidates the page.
 */
export function IssuePeek({ data, projectIssues }: { data: IssueDetailData | null; projectIssues?: IssueRow[] }) {
  const t = useTranslations('issue')
  const te = useTranslations('errors')
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { slug, project, options, canEdit, isAdmin, currentUserId, issues, cycleId, moduleId } = useIssueView()
  const [mode, setMode] = usePeekMode()
  const panel = useRef<HTMLDivElement>(null)
  const issueId = peekIdOf(searchParams.get('peekId'))
  const [loaded, setLoaded] = useState<{
    id: number
    projectId: number
    slug: string
    data: IssueDetailData | null
    projectIssues?: IssueRow[]
    error?: string
  } | null>(null)
  // The page's copy is the freshest (it is rendered again after every change); the loaded one fills the gap until then.
  const fromPage = data !== null && data.issue.id === issueId
  const matchesLoaded = loaded?.id === issueId && loaded.projectId === project.id && loaded.slug === slug
  const current = fromPage ? data : matchesLoaded ? loaded.data : null
  const failed = !fromPage && matchesLoaded ? loaded.error : undefined

  useEffect(() => {
    if (issueId === null || fromPage) return
    let live = true
    void getIssueDetailAction({ slug, projectId: project.id }, issueId).then(result => {
      if (live)
        setLoaded({
          id: issueId,
          projectId: project.id,
          slug,
          data: result.ok ? result.data.detail : null,
          error: result.ok ? undefined : result.error
        })
    })
    return () => {
      live = false
    }
    // `issues` changes after every change on the page, which is when a loaded copy may be out of date.
  }, [issueId, fromPage, slug, project.id, issues, cycleId, moduleId])

  const close = useCallback(() => {
    // Opened from the layout: step back to its entry, so Forward reopens the item. Opened from a link: drop the param.
    if ((window.history.state as Record<string, unknown> | null)?.[PEEK_ENTRY]) window.history.back()
    else window.history.replaceState(null, '', pathname)
    // Give focus back to the work item that opened the panel.
    if (issueId)
      document.querySelector<HTMLElement>(`[data-issue-card="${issueId}"] a, [data-issue-row="${issueId}"] a`)?.focus()
  }, [pathname, issueId])

  useOutsideClose(panel, issueId !== null, close)

  useEffect(() => {
    if (issueId === null) return
    panel.current?.focus({ preventScroll: true })
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if (popupOpen() || editorDropbarOpen(panel.current) || document.activeElement?.tagName === 'INPUT') return
      if (document.querySelector('.editor-image-full-screen-modal')) return
      close()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [issueId, close])

  if (issueId === null) return null

  const controls = {
    close: (
      <Tooltip>
        <TooltipTrigger
          render={
            <Button size='icon-sm' variant='ghost' aria-label={t('detail.closePeek')} onClick={close}>
              <ArrowRightIcon />
            </Button>
          }
        />
        <TooltipContent>{t('detail.closePeek')}</TooltipContent>
      </Tooltip>
    ),
    layout: (
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              size='icon-sm'
              variant='ghost'
              aria-label={`${t('detail.peekLayout')}, ${t(`detail.peekMode.${mode}`)}`}
              title={t('detail.peekLayout')}
            >
              {MODE_ICONS[mode]}
            </Button>
          }
        />
        <DropdownMenuContent align='start' className='w-48'>
          <DropdownMenuRadioGroup value={mode} onValueChange={value => setMode(value as PeekMode)}>
            {PEEK_MODES.map(value => (
              <DropdownMenuRadioItem key={value} value={value}>
                {MODE_ICONS[value]}
                {t(`detail.peekMode.${value}`)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    )
  }

  return (
    <>
      {/* Only the modal layout dims the page; a press on it closes the panel like any outside press. */}
      {mode === 'modal' && <div aria-hidden className='absolute inset-0 z-25 animate-in bg-black/40 fade-in-0' />}
      <div
        ref={panel}
        role='dialog'
        aria-label={current?.issue.name ?? t('detail.title')}
        tabIndex={-1}
        data-issue-peek={mode}
        className={cn(
          'absolute z-25 flex flex-col overflow-hidden bg-background shadow-[0_4px_8px_0_rgb(0_0_0/0.12),0_6px_12px_0_rgb(16_24_40/0.12),0_1px_16px_0_rgb(16_24_40/0.12)] outline-none',
          mode === 'side-peek' &&
            'inset-y-0 right-0 w-full animate-in border-l duration-200 slide-in-from-right-8 md:w-1/2',
          mode === 'modal' && 'top-[8.33%] left-[8.33%] size-5/6 animate-in rounded-lg border zoom-in-95 fade-in-0',
          mode === 'full-screen' && 'inset-0 m-4 animate-in rounded-lg border fade-in-0'
        )}
      >
        {current ? (
          <IssueDetail
            key={current.issue.id}
            mode='peek'
            peekMode={mode}
            peekControls={controls}
            slug={slug}
            project={project}
            options={options}
            canEdit={canEdit}
            isAdmin={isAdmin}
            currentUserId={currentUserId}
            data={current}
            projectIssues={fromPage ? (projectIssues ?? issues) : (loaded?.projectIssues ?? issues)}
            onClose={close}
          />
        ) : (
          // Loading and error state for the peek overview, keeping the same header buttons.
          <div className='flex min-h-0 flex-1 flex-col'>
            <div className='flex shrink-0 items-center gap-1 border-b px-4 py-2'>
              {controls.close}
              {controls.layout}
            </div>
            {failed ? (
              <p role='alert' className='p-6 text-sm text-muted-foreground'>
                {getErrorMessage(te, failed)}
              </p>
            ) : (
              <div aria-busy className='space-y-4 p-4'>
                <Skeleton className='h-4 w-20' />
                <Skeleton className='h-8 w-2/3' />
                <Skeleton className='h-8 w-full' />
                <Skeleton className='h-28 w-full' />
              </div>
            )}
          </div>
        )}
      </div>
    </>
  )
}
