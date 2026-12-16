'use client'

import { ArrowLeftIcon, FileTextIcon, PlusIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode
} from 'react'
import { Button } from '@/components/ui/button'
import { Link } from '@/components/ui/custom/link'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { createChildPageAction } from '@/server/web/actions/page'
import type { PageListItem } from '@/types/content/schema'

type PageLinks = {
  slug: string
  projectId: number
  /** The page on screen, and the page the user came from to reach it (for the chain of back buttons). */
  currentPageId: number
  currentFrom: number | null
  /** Pages a link may point to: visible to the user, same project, not archived. Sub pages just created included. */
  pages: PageListItem[]
  /** The same list, read at call time (editor callbacks are built once). */
  latest: () => PageListItem[]
  /** Show a page created on this screen before the server sends the new list. */
  addPage: (page: PageListItem) => void
}

const PageLinksContext = createContext<PageLinks | null>(null)

export function PageLinksProvider({
  slug,
  projectId,
  currentPageId,
  currentFrom,
  pages: serverPages,
  children
}: {
  slug: string
  projectId: number
  currentPageId: number
  currentFrom: number | null
  pages: PageListItem[]
  children: ReactNode
}) {
  const [added, setAdded] = useState<PageListItem[]>([])
  const pages = useMemo(
    () => [...serverPages, ...added.filter(page => !serverPages.some(item => item.id === page.id))],
    [serverPages, added]
  )
  const ref = useRef(pages)
  useEffect(() => {
    ref.current = pages
  }, [pages])
  const latest = useCallback(() => ref.current, [])
  const addPage = useCallback((page: PageListItem) => setAdded(list => [...list, page]), [])
  const value = useMemo(
    () => ({ slug, projectId, currentPageId, currentFrom, pages, latest, addPage }),
    [slug, projectId, currentPageId, currentFrom, pages, latest, addPage]
  )
  return <PageLinksContext value={value}>{children}</PageLinksContext>
}

export function usePageLinks() {
  const value = use(PageLinksContext)
  if (!value) throw new Error('usePageLinks must be used inside PageLinksProvider')
  return value
}

/** The scroll container of the page screen (`page-editor.tsx`). */
const CONTAINER_ID = 'page-content-container'
/** Where a link to a page was clicked: the page, its own origin, and the place of the click on screen. */
type PageOrigin = { pageId: number; from: number | null; scrollTop: number; blockId: string | null; offset: number }
const originKey = (targetId: number) => `lancity:page-origin:${targetId}`
const restoreKey = (pageId: number) => `lancity:page-restore:${pageId}`

function readOrigin(key: string): PageOrigin | null {
  try {
    const value = JSON.parse(window.sessionStorage.getItem(key) ?? 'null') as PageOrigin | null
    return value && typeof value.pageId === 'number' ? value : null
  } catch {
    return null
  }
}

/**
 * A link to another page of the project from the page on screen. Clicking it remembers where the click happened
 * (in sessionStorage, per tab) and adds `?from=` so the back button of the target page comes back here.
 */
export function usePageHref() {
  const { slug, projectId, currentPageId, currentFrom } = usePageLinks()
  return useCallback(
    (targetId: number) => ({
      href: `${linkto.projectPage(slug, projectId, targetId)}?from=${currentPageId}`,
      onClick: (event: MouseEvent<HTMLElement>) => {
        const container = document.getElementById(CONTAINER_ID)
        const block = event.currentTarget.closest(`#${CONTAINER_ID} [data-id]`)
        const origin: PageOrigin = {
          pageId: currentPageId,
          from: currentFrom,
          scrollTop: container?.scrollTop ?? 0,
          blockId: block?.getAttribute('data-id') ?? null,
          offset: block && container ? block.getBoundingClientRect().top - container.getBoundingClientRect().top : 0
        }
        window.sessionStorage.setItem(originKey(targetId), JSON.stringify(origin))
      }
    }),
    [slug, projectId, currentPageId, currentFrom]
  )
}

/**
 * The back button of the page screen: to the page the user clicked a link in (`?from=`), scrolled back to that
 * link; otherwise to the parent of a sub page; otherwise to the page list.
 */
export function PageBackButton({
  slug,
  projectId,
  pageId,
  from,
  parent
}: {
  slug: string
  projectId: number
  pageId: number
  /** The page of `?from=`, when the user may see it. */
  from: Pick<PageListItem, 'id' | 'name'> | null
  parent: Pick<PageListItem, 'id' | 'name'> | null
}) {
  const t = useTranslations('page')
  const router = useRouter()
  const target = from ?? parent
  const label = target ? t('backTo', { name: target.name || t('untitled') }) : t('backToList')
  return (
    <Button
      size='icon-sm'
      variant='ghost'
      aria-label={label}
      title={label}
      onClick={() => {
        if (from) {
          const origin = readOrigin(originKey(pageId))
          const valid = origin?.pageId === from.id ? origin : null
          if (valid) window.sessionStorage.setItem(restoreKey(from.id), JSON.stringify(valid))
          const query = valid?.from ? `?from=${valid.from}` : ''
          router.push(`${linkto.projectPage(slug, projectId, from.id)}${query}`)
        } else if (parent) router.push(linkto.projectPage(slug, projectId, parent.id))
        else router.push(linkto.projectPages(slug, projectId))
      }}
    >
      <ArrowLeftIcon />
    </Button>
  )
}

/**
 * After the back button, put the link the user clicked back where it was on screen. The editor renders its content
 * after the document syncs, so this waits for the clicked block (or enough height) for up to 5 seconds.
 */
export function useRestorePageScroll(pageId: number) {
  useEffect(() => {
    const origin = readOrigin(restoreKey(pageId))
    if (!origin) return
    window.sessionStorage.removeItem(restoreKey(pageId))
    const started = Date.now()
    const align = () => {
      const container = document.getElementById(CONTAINER_ID)
      if (!container) return false
      const block = origin.blockId ? container.querySelector(`[data-id="${CSS.escape(origin.blockId)}"]`) : null
      const hasContent = Boolean(container.querySelector('.document-editor .ProseMirror'))
      if (block) {
        container.scrollTop += block.getBoundingClientRect().top - container.getBoundingClientRect().top - origin.offset
        return true
      }
      if (hasContent && container.scrollHeight - container.clientHeight >= origin.scrollTop) {
        container.scrollTop = origin.scrollTop
        return true
      }
      return false
    }
    let settle: ReturnType<typeof setTimeout> | undefined
    const timer = setInterval(() => {
      if (align() || Date.now() - started > 5000) {
        clearInterval(timer)
        // Embeds above the link may still grow once their data shows; align once more.
        settle = setTimeout(align, 400)
      }
    }, 100)
    return () => {
      clearInterval(timer)
      clearTimeout(settle)
    }
  }, [pageId])
}

/** Pages whose name matches the query, the current page left out (a page does not link to itself), 20 at most. */
export function matchPages(pages: PageListItem[], currentId: number, query: string, untitled: string) {
  const needle = query.trim().toLowerCase()
  return pages
    .filter(page => page.id !== currentId && (page.name || untitled).toLowerCase().includes(needle))
    .slice(0, 20)
}

/** A page mention: the page's current name, opening the page; a neutral label when the user cannot see it. */
export function PageMentionChip({ id }: { id: string }) {
  const t = useTranslations('page')
  const { pages } = usePageLinks()
  const linkTo = usePageHref()
  const page = pages.find(item => String(item.id) === id)
  if (!page) return <span className='rounded-sm bg-muted px-1 text-muted-foreground'>{t('pageMissingShort')}</span>
  return (
    <Link
      {...linkTo(page.id)}
      className='inline-flex items-baseline gap-1 rounded-sm px-0.5 font-medium underline decoration-muted-foreground/40 underline-offset-2 hover:bg-muted'
    >
      <FileTextIcon className='size-3.5 shrink-0 self-center text-muted-foreground' />
      {page.name || t('untitled')}
    </Link>
  )
}

/** The "Page" block: the linked page's icon and current name, opening the page. */
export function PageEmbedBlock({ id }: { id: string }) {
  const t = useTranslations('page')
  const { pages } = usePageLinks()
  const linkTo = usePageHref()
  const page = pages.find(item => String(item.id) === id)
  if (!page)
    return <div className='my-2 rounded-md border px-3 py-2 text-sm text-muted-foreground'>{t('pageMissing')}</div>
  return (
    <Link
      {...linkTo(page.id)}
      className='page-embed my-2 flex items-center gap-2 rounded-md border bg-card px-3 py-2 text-sm hover:bg-muted/50'
    >
      <FileTextIcon className='size-4 shrink-0 text-muted-foreground' />
      <span className='truncate font-medium'>{page.name || t('untitled')}</span>
    </Link>
  )
}

/**
 * Create a sub page of `parent` (same access as the parent, owned by the user) and add it to the links of this
 * screen. Resolves with the new page, or null when the server refused it (the error shows in a toast).
 */
export function useCreateChildPage(parent: Pick<PageListItem, 'id' | 'access'>, userId: number) {
  const { slug, projectId, addPage } = usePageLinks()
  const { pending, run } = useServerAction()
  const create = useCallback(
    () =>
      new Promise<PageListItem | null>(resolve =>
        run(
          () => createChildPageAction({ slug, projectId, pageId: parent.id }, { name: '' }),
          id => {
            const now = new Date().toISOString()
            const page: PageListItem = {
              id,
              name: '',
              access: parent.access,
              ownedById: userId,
              parentId: parent.id,
              isLocked: false,
              isFavorite: false,
              archivedAt: null,
              createdAt: now,
              updatedAt: now
            }
            addPage(page)
            resolve(page)
          },
          () => resolve(null)
        )
      ),
    [run, slug, projectId, parent.id, parent.access, userId, addPage]
  )
  return { pending, create }
}

/** Sub pages of the page, under its content, with "New sub page" for those who may edit it. */
export function SubPages({
  parent,
  userId,
  canCreate
}: {
  parent: Pick<PageListItem, 'id' | 'access'>
  userId: number
  canCreate: boolean
}) {
  const t = useTranslations('page')
  const router = useRouter()
  const { slug, projectId, pages } = usePageLinks()
  const { pending, create } = useCreateChildPage(parent, userId)
  const children = pages.filter(page => page.parentId === parent.id)
  if (!children.length && !canCreate) return null
  return (
    <section aria-label={t('subPages')} className='mx-auto mt-10 w-full max-w-[760px] px-5'>
      <div className='mb-2 flex items-center justify-between gap-2 border-t pt-4'>
        <h2 className='text-xs font-semibold text-muted-foreground'>
          {t('subPagesCount', { count: children.length })}
        </h2>
        {canCreate && (
          <Button
            size='xs'
            variant='ghost'
            disabled={pending}
            onClick={() =>
              void create().then(
                page => page && router.push(linkto.projectPage(slug, projectId, page.id, { edit: true }))
              )
            }
          >
            <PlusIcon />
            {t('createSubPage')}
          </Button>
        )}
      </div>
      {children.length > 0 && <PageRows pages={children} />}
    </section>
  )
}

/** Notion-like backlinks under the page: the pages of the project that mention this one or show it in a block. */
export function PageBacklinks({ pages }: { pages: PageListItem[] }) {
  const t = useTranslations('page')
  return (
    <section aria-label={t('backlinks')} className='mx-auto mt-10 w-full max-w-[760px] px-5'>
      <h2 className='mb-2 border-t pt-4 text-xs font-semibold text-muted-foreground'>
        {t('backlinksCount', { count: pages.length })}
      </h2>
      {pages.length ? (
        <PageRows pages={pages} />
      ) : (
        <p className='px-2 text-xs text-muted-foreground'>{t('backlinksEmpty')}</p>
      )}
    </section>
  )
}

function PageRows({ pages }: { pages: PageListItem[] }) {
  const t = useTranslations('page')
  const linkTo = usePageHref()
  return (
    <ul className='flex flex-col gap-0.5'>
      {pages.map(page => (
        <li key={page.id}>
          <Link {...linkTo(page.id)} className='flex items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-muted'>
            <FileTextIcon className='size-4 shrink-0 text-muted-foreground' />
            <span className='truncate'>{page.name || t('untitled')}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
