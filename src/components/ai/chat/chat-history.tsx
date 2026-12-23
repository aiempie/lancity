'use client'

import {
  ArchiveIcon,
  CaretLeftIcon,
  CaretRightIcon,
  CheckSquareIcon,
  ClockCounterClockwiseIcon,
  DotsThreeIcon,
  GitBranchIcon,
  MagnifyingGlassIcon,
  PencilSimpleIcon,
  PlusIcon,
  PushPinIcon,
  SidebarSimpleIcon,
  TrashIcon
} from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { usePathname } from 'next/navigation'
import { createContext, use, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Link } from '@/components/ui/custom/link'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Label } from '@/components/ui/label'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { cn } from '@/lib/utils'
import { useOpenChat } from '@/components/ai/chat/open-chat'
import {
  bulkAiChatsAction,
  countAiChatSharesAction,
  deleteAiChatAction,
  listAiChatsAction,
  updateAiChatAction
} from '@/server/web/actions/ai'
import { AI_CHAT_HISTORY_COOKIE, type AiChatListItem, type AiChatListPage } from '@/types/ai/schema'

export type AiChatProject = { id: number; name: string; identifier: string }

/** `page` is the newest chats; older ones load on demand. */
type HistoryProps = { slug: string; page: AiChatListPage; projects: AiChatProject[] }

const newestFirst = (a: AiChatListItem, b: AiChatListItem) =>
  b.lastMessageAt.localeCompare(a.lastMessageAt) || b.id - a.id

/** The chats after `chats` in the same list: older ones, more search results, or the archive. */
function useMoreChats(slug: string, query: string, archived = false) {
  const [state, setState] = useState<{ chats: AiChatListItem[]; hasMore: boolean | null; loading: boolean }>({
    chats: [],
    hasMore: null,
    loading: false
  })
  const load = (last: AiChatListItem | undefined) => {
    setState(current => ({ ...current, loading: true }))
    void listAiChatsAction({
      workspaceSlug: slug,
      query,
      archived,
      ...(last && { before: { lastMessageAt: last.lastMessageAt, id: last.id } })
    }).then(result =>
      setState(current =>
        result.ok
          ? {
              chats: [...(last ? current.chats : []), ...result.data.chats],
              hasMore: result.data.hasMore,
              loading: false
            }
          : { ...current, loading: false }
      )
    )
  }
  return { ...state, load }
}

/** What a chat in the list can do; `selected` is set while choosing several chats. */
type ItemActions = {
  onRename: (chat: AiChatListItem) => void
  onDelete: (chat: AiChatListItem) => void
  onUpdate: (chat: AiChatListItem, change: { pinned?: boolean; archived?: boolean }) => void
  selected?: Set<number>
  onSelect: (chat: AiChatListItem) => void
}

/** Whether the chat history shows beside the chat on wide screens. */
const HistoryShown = createContext<{ open: boolean; setOpen: (open: boolean) => void }>({
  open: true,
  setOpen: () => undefined
})
const DeletedChats = createContext<{ ids: Set<number>; remove: (ids: number[]) => void }>({
  ids: new Set(),
  remove: () => undefined
})

/**
 * Keeps whether the chat history shows, in a cookie like the sidebar's, so the page renders it as it was left and
 * only a toggle animates it.
 */
export function AiChatHistoryProvider({ defaultOpen, children }: { defaultOpen: boolean; children: ReactNode }) {
  const [open, setOpenState] = useState(defaultOpen)
  const [ids, setIds] = useState<Set<number>>(new Set())
  const remove = (deleted: number[]) => setIds(current => new Set([...current, ...deleted]))
  const setOpen = (next: boolean) => {
    setOpenState(next)
    document.cookie = `${AI_CHAT_HISTORY_COOKIE}=${next}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`
  }
  return (
    <HistoryShown value={{ open, setOpen }}>
      <DeletedChats value={{ ids, remove }}>{children}</DeletedChats>
    </HistoryShown>
  )
}

/** Wide screens: hide or show the chat history beside the chat, like the sidebar toggle. */
export function AiChatHistoryToggle() {
  const t = useTranslations('ai.chat')
  const { open, setOpen } = use(HistoryShown)
  const label = open ? t('hideHistory') : t('showHistory')
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label={label}
            aria-expanded={open}
            className='-ml-1.5 max-md:hidden'
            onClick={() => setOpen(!open)}
          />
        }
      >
        <SidebarSimpleIcon weight={open ? 'regular' : 'fill'} />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

/**
 * The member's chats beside the open chat (wide screens), sliding in and out like the sidebar (same width transition).
 * On phones, `AiChatHistoryButton` opens the same list.
 */
export function AiChatHistory(props: HistoryProps) {
  const t = useTranslations('ai.chat')
  const { open } = use(HistoryShown)
  return (
    <div
      // Hidden, it stays out of the tab order and away from screen readers.
      inert={!open}
      className={cn(
        'shrink-0 overflow-hidden transition-[width] duration-200 ease-linear max-md:hidden',
        open ? 'w-64' : 'w-0'
      )}
    >
      {/* A fixed width, so the list does not reflow while it slides. */}
      <nav
        aria-label={t('history')}
        className='scrollbar-sm flex h-full w-64 flex-col gap-4 overflow-y-auto border-r p-2'
      >
        <HistoryList {...props} />
      </nav>
    </div>
  )
}

/** Phones: a button that opens the chat history in a sheet from the left; picking a chat closes it. */
export function AiChatHistoryButton(props: HistoryProps) {
  const t = useTranslations('ai.chat')
  const pathname = usePathname()
  // Open for the page it was opened on, so going to another chat closes it.
  const [openOn, setOpenOn] = useState<string | null>(null)
  return (
    <Sheet open={openOn === pathname} onOpenChange={open => setOpenOn(open ? pathname : null)}>
      <SheetTrigger render={<Button variant='secondary' size='sm' className='md:hidden' />}>
        <ClockCounterClockwiseIcon />
        {t('history')}
      </SheetTrigger>
      <SheetContent side='left' className='w-72 gap-0 p-0'>
        <SheetHeader className='border-b'>
          <SheetTitle>{t('history')}</SheetTitle>
        </SheetHeader>
        <nav aria-label={t('history')} className='scrollbar-sm flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-2'>
          <HistoryList {...props} onPick={() => setOpenOn(null)} />
        </nav>
      </SheetContent>
    </Sheet>
  )
}

/**
 * A "new chat" button and a search box, then pinned chats, chats grouped by project and every chat by recent activity,
 * with older ones on demand. A search lists the chats whose title or messages contain the words instead. Below the
 * list: choosing several chats (to archive or delete them) and the archive.
 */
function HistoryList({ slug, page, projects, onPick }: HistoryProps & { onPick?: () => void }) {
  const t = useTranslations('ai.chat')
  const router = useRouter()
  const pathname = usePathname()
  const { run } = useServerAction()
  const { ids: deletedIds, remove } = use(DeletedChats)
  const [renaming, setRenaming] = useState<AiChatListItem | null>(null)
  const [removing, setRemoving] = useState<AiChatListItem | null>(null)
  const [search, setSearch] = useState('')
  const [archive, setArchive] = useState(false)
  // Choosing several chats: the chosen ids, or null when not choosing.
  const [selected, setSelected] = useState<Set<number> | null>(null)
  const [bulkDeleting, setBulkDeleting] = useState(false)
  // Bumped after a change, so the archive and search lists load again.
  const [version, setVersion] = useState(0)
  // The query being searched, set a moment after typing stops.
  const [query, setQuery] = useState('')
  useEffect(() => {
    const timeout = setTimeout(() => setQuery(search.trim()), 250)
    return () => clearTimeout(timeout)
  }, [search])
  const older = useMoreChats(slug, '')
  const pinned = (page.pinned ?? []).filter(chat => !deletedIds.has(chat.id))
  // The newest page follows the server (a new chat moves to the top); older ones are added once.
  // A chat just opened (created or branched) is shown before the list is loaded again with it.
  const open = useOpenChat()
  const known = [...pinned, ...page.chats, ...older.chats]
  const chats = [
    ...page.chats,
    ...older.chats.filter(chat => !page.chats.some(item => item.id === chat.id)),
    ...(open && !open.temporary && !open.archived && !open.pinned && !known.some(chat => chat.id === open.id)
      ? [open]
      : [])
  ]
    .filter(chat => !deletedIds.has(chat.id) && !pinned.some(item => item.id === chat.id))
    .sort(newestFirst)
  const hasMore = older.hasMore ?? page.hasMore

  const update = (chat: AiChatListItem, change: { pinned?: boolean; archived?: boolean }) =>
    run(
      () => updateAiChatAction({ workspaceSlug: slug, chatId: chat.id, ...change }),
      () => {
        if (change.archived !== undefined) toast.success(change.archived ? t('archived') : t('unarchived'))
        setVersion(value => value + 1)
        router.refresh()
      }
    )
  const toggleSelected = (chat: AiChatListItem) =>
    setSelected(current => {
      const next = new Set(current)
      if (next.has(chat.id)) next.delete(chat.id)
      else next.add(chat.id)
      return next
    })
  const bulk = (action: 'archive' | 'delete', deleteShares?: boolean) =>
    selected &&
    run(
      () => bulkAiChatsAction({ workspaceSlug: slug, chatIds: [...selected], action, deleteShares }),
      count => {
        toast.success(action === 'archive' ? t('bulkArchived', { count }) : t('bulkDeleted', { count }))
        if (action === 'delete' && count === selected.size) remove([...selected])
        const openId = [...selected].find(id => pathname === linkto.workspaceChat(slug, id))
        setSelected(null)
        setBulkDeleting(false)
        setVersion(value => value + 1)
        if (openId && action === 'delete') router.push(linkto.workspaceChat(slug))
        else router.refresh()
      }
    )
  const actions: ItemActions = {
    onRename: setRenaming,
    onDelete: setRemoving,
    onUpdate: update,
    selected: selected ?? undefined,
    onSelect: toggleSelected
  }
  const item = (chat: AiChatListItem) =>
    deletedIds.has(chat.id) ? null : (
      <ChatItem key={chat.id} slug={slug} chat={chat} onPick={onPick} actions={actions} />
    )
  const byProject = projects
    .map(project => ({ project, chats: [...pinned, ...chats].filter(chat => chat.projectId === project.id) }))
    .filter(group => group.chats.length > 0)

  return (
    <>
      <Button
        variant='secondary'
        className='justify-start'
        nativeButton={false}
        render={<Link href={linkto.workspaceChat(slug)} onClick={onPick} />}
        title={t('shortcuts.newChat')}
      >
        <PlusIcon />
        {t('newChat')}
      </Button>
      <InputGroup className='h-8 shrink-0'>
        <InputGroupAddon>
          <MagnifyingGlassIcon />
        </InputGroupAddon>
        <InputGroupInput
          type='search'
          value={search}
          placeholder={t('search')}
          aria-label={t('search')}
          onChange={event => setSearch(event.target.value)}
        />
      </InputGroup>
      {selected && (
        <div
          className='flex flex-wrap items-center gap-1 rounded-md bg-muted/60 p-1.5'
          role='toolbar'
          aria-label={t('select')}
        >
          <span className='mr-auto px-1 text-xs text-muted-foreground'>
            {t('selectedCount', { count: selected.size })}
          </span>
          {!archive && (
            <Button size='xs' variant='secondary' disabled={!selected.size} onClick={() => bulk('archive')}>
              <ArchiveIcon />
              {t('archive')}
            </Button>
          )}
          <Button size='xs' variant='destructive' disabled={!selected.size} onClick={() => setBulkDeleting(true)}>
            <TrashIcon />
            {t('delete')}
          </Button>
          <Button size='xs' variant='secondary' onClick={() => setSelected(null)}>
            {t('selectDone')}
          </Button>
        </div>
      )}
      {query ? (
        <ChatPages key={`${query}:${version}`} slug={slug} query={query} title={t('searchResults')} item={item} />
      ) : archive ? (
        <>
          <Button
            size='sm'
            variant='secondary'
            className='justify-start'
            onClick={() => {
              setArchive(false)
              setSelected(null)
            }}
          >
            <CaretLeftIcon />
            {t('backToHistory')}
          </Button>
          <ChatPages key={`archive:${version}`} slug={slug} archived title={t('archiveTitle')} item={item} />
        </>
      ) : (
        <>
          {pinned.length > 0 && (
            <section className='space-y-1'>
              <h2 className='px-2 text-xs font-medium text-muted-foreground'>{t('pinnedTitle')}</h2>
              <ul>{pinned.map(item)}</ul>
            </section>
          )}
          {byProject.length > 0 && (
            <section className='space-y-1'>
              <h2 className='px-2 text-xs font-medium text-muted-foreground'>{t('projects')}</h2>
              {byProject.map(group => (
                <Collapsible key={group.project.id}>
                  <CollapsibleTrigger className='group flex w-full items-center gap-1 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted'>
                    <CaretRightIcon className='size-3 shrink-0 transition-transform group-data-[panel-open]:rotate-90' />
                    <span className='truncate'>{group.project.name}</span>
                    <span className='ml-auto text-xs text-muted-foreground'>{group.chats.length}</span>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <ul className='ml-3 border-l pl-1'>{group.chats.map(item)}</ul>
                  </CollapsibleContent>
                </Collapsible>
              ))}
            </section>
          )}
          <section className='space-y-1'>
            <h2 className='px-2 text-xs font-medium text-muted-foreground'>{t('recent')}</h2>
            {chats.length ? (
              <ul>{chats.map(item)}</ul>
            ) : (
              <p className='px-2 text-sm text-muted-foreground'>{t('empty')}</p>
            )}
            {hasMore && (
              <Button
                size='sm'
                variant='ghost'
                className='w-full justify-start text-muted-foreground'
                disabled={older.loading}
                onClick={() => older.load(chats.at(-1))}
              >
                {older.loading ? t('loading') : t('loadMore')}
              </Button>
            )}
          </section>
        </>
      )}
      <div className='mt-auto flex flex-wrap gap-1 border-t pt-2'>
        {!selected && (
          <Button size='xs' variant='ghost' className='text-muted-foreground' onClick={() => setSelected(new Set())}>
            <CheckSquareIcon />
            {t('select')}
          </Button>
        )}
        {!archive && (
          <Button
            size='xs'
            variant='ghost'
            className='text-muted-foreground'
            onClick={() => {
              setArchive(true)
              setSelected(null)
              setSearch('')
            }}
          >
            <ArchiveIcon />
            {t('archiveTitle')}
          </Button>
        )}
      </div>
      {renaming && <RenameDialog slug={slug} chat={renaming} onClose={() => setRenaming(null)} />}
      <DeleteChat
        slug={slug}
        chat={removing}
        onDeleted={id => remove([id])}
        onClose={() => {
          setRemoving(null)
          setVersion(value => value + 1)
        }}
      />
      {bulkDeleting && selected && (
        <DeleteChatsDialog
          slug={slug}
          chatIds={[...selected]}
          title={t('bulkDeleteTitle', { count: selected.size })}
          onClose={() => setBulkDeleting(false)}
          onConfirm={deleteShares => bulk('delete', deleteShares)}
        />
      )}
    </>
  )
}

/** Chats loaded page by page: the ones matching a search, or the archive. */
function ChatPages({
  slug,
  query = '',
  archived = false,
  title,
  item
}: {
  slug: string
  query?: string
  archived?: boolean
  title: string
  item: (chat: AiChatListItem) => ReactNode
}) {
  const t = useTranslations('ai.chat')
  const results = useMoreChats(slug, query, archived)
  const { load } = results
  useEffect(() => {
    load(undefined)
    // Once per list (it is keyed by what it shows).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <section className='space-y-1' aria-live='polite'>
      <h2 className='px-2 text-xs font-medium text-muted-foreground'>{title}</h2>
      {results.chats.length ? (
        <ul>{results.chats.map(item)}</ul>
      ) : (
        <p className='px-2 text-sm text-muted-foreground'>
          {results.hasMore === null ? t('loading') : archived ? t('archiveEmpty') : t('noResults')}
        </p>
      )}
      {results.hasMore && (
        <Button
          size='sm'
          variant='ghost'
          className='w-full justify-start text-muted-foreground'
          disabled={results.loading}
          onClick={() => load(results.chats.at(-1))}
        >
          {results.loading ? t('loading') : t('loadMore')}
        </Button>
      )}
    </section>
  )
}

function ChatItem({
  slug,
  chat,
  onPick,
  actions
}: {
  slug: string
  chat: AiChatListItem
  onPick?: () => void
  actions: ItemActions
}) {
  const t = useTranslations('ai.chat')
  const pathname = usePathname()
  const href = linkto.workspaceChat(slug, chat.id)
  const active = pathname === href
  const label = (
    <>
      {chat.pinned && (
        <PushPinIcon aria-label={t('pinned')} className='mr-1 inline size-3.5 align-[-2px] text-muted-foreground' />
      )}
      {chat.branched && (
        <GitBranchIcon aria-label={t('branched')} className='mr-1 inline size-3.5 align-[-2px] text-muted-foreground' />
      )}
      {chat.title || t('newChat')}
    </>
  )
  // While choosing several chats, a click chooses instead of opening.
  if (actions.selected)
    return (
      <li>
        <label className='flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted'>
          <Checkbox checked={actions.selected.has(chat.id)} onCheckedChange={() => actions.onSelect(chat)} />
          <span className='min-w-0 flex-1 truncate'>{label}</span>
        </label>
      </li>
    )
  return (
    <li className={cn('group flex items-center rounded-md hover:bg-muted', active && 'bg-muted')}>
      <Link
        href={href}
        aria-current={active ? 'page' : undefined}
        onClick={onPick}
        className={cn('min-w-0 flex-1 truncate px-2 py-1.5 text-sm', active && 'font-medium')}
      >
        {label}
      </Link>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              size='icon-xs'
              variant='ghost'
              aria-label={t('options')}
              // Always shown on touch screens, which have no hover.
              className='md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100 md:data-[popup-open]:opacity-100'
            >
              <DotsThreeIcon />
            </Button>
          }
        />
        <DropdownMenuContent align='end'>
          {!chat.archived && (
            <DropdownMenuItem onClick={() => actions.onUpdate(chat, { pinned: !chat.pinned })}>
              <PushPinIcon />
              {chat.pinned ? t('unpin') : t('pin')}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={() => actions.onRename(chat)}>
            <PencilSimpleIcon />
            {t('rename')}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => actions.onUpdate(chat, { archived: !chat.archived })}>
            <ArchiveIcon />
            {chat.archived ? t('unarchive') : t('archive')}
          </DropdownMenuItem>
          <DropdownMenuItem variant='destructive' onClick={() => actions.onDelete(chat)}>
            <TrashIcon />
            {t('delete')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  )
}

function RenameDialog({ slug, chat, onClose }: { slug: string; chat: AiChatListItem; onClose: () => void }) {
  const t = useTranslations('ai.chat')
  const tc = useTranslations('common')
  const { pending, run } = useServerAction()
  const [title, setTitle] = useState(chat.title)
  const save = (event: FormEvent) => {
    event.preventDefault()
    run(() => updateAiChatAction({ workspaceSlug: slug, chatId: chat.id, title }), onClose)
  }
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <form onSubmit={save} className='space-y-4'>
          <DialogHeader>
            <DialogTitle>{t('renameTitle')}</DialogTitle>
          </DialogHeader>
          <div className='space-y-1.5'>
            <Label htmlFor='ai-chat-title'>{t('name')}</Label>
            <Input
              id='ai-chat-title'
              value={title}
              maxLength={255}
              required
              autoFocus
              onChange={event => setTitle(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type='button' variant='secondary' onClick={onClose}>
              {tc('cancel')}
            </Button>
            <Button type='submit' disabled={pending || !title.trim()}>
              {tc('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function DeleteChat({
  slug,
  chat,
  onClose,
  onDeleted
}: {
  slug: string
  chat: AiChatListItem | null
  onClose: () => void
  onDeleted: (id: number) => void
}) {
  const t = useTranslations('ai.chat')
  const router = useRouter()
  const pathname = usePathname()
  const { run } = useServerAction()
  if (!chat) return null
  return (
    <DeleteChatsDialog
      slug={slug}
      chatIds={[chat.id]}
      title={t('deleteTitle', { title: chat.title || t('newChat') })}
      onClose={onClose}
      onConfirm={deleteShares =>
        run(
          () => deleteAiChatAction(slug, chat.id, deleteShares),
          () => {
            onDeleted(chat.id)
            onClose()
            toast.success(t('deleted'))
            if (pathname === linkto.workspaceChat(slug, chat.id)) router.push(linkto.workspaceChat(slug))
            else router.refresh()
          }
        )
      }
    />
  )
}

/**
 * Confirm deleting chats. When their documents have working links, the member chooses whether the links go too;
 * by default they keep working.
 */
function DeleteChatsDialog({
  slug,
  chatIds,
  title,
  onClose,
  onConfirm
}: {
  slug: string
  chatIds: number[]
  title: string
  onClose: () => void
  onConfirm: (deleteShares: boolean) => void
}) {
  const t = useTranslations('ai.chat')
  const tc = useTranslations('common')
  const [shares, setShares] = useState<number | null>(null)
  const [deleteShares, setDeleteShares] = useState(false)
  const key = chatIds.join(',')
  useEffect(() => {
    let current = true
    void countAiChatSharesAction(slug, key.split(',').map(Number)).then(
      result => current && setShares(result.ok ? result.data : 0),
      () => current && setShares(0)
    )
    return () => {
      current = false
    }
  }, [slug, key])
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{t('deleteDescription')}</DialogDescription>
        </DialogHeader>
        {shares !== null && shares > 0 && (
          <div className='flex items-start gap-2.5 rounded-md border p-3'>
            <Checkbox
              id='ai-delete-shares'
              checked={deleteShares}
              onCheckedChange={checked => setDeleteShares(checked === true)}
              className='mt-0.5'
            />
            <div className='space-y-0.5'>
              <Label htmlFor='ai-delete-shares'>{t('deleteShares', { count: shares })}</Label>
              <p className='text-xs text-muted-foreground'>{t('deleteSharesHint')}</p>
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant='secondary' onClick={onClose}>
            {tc('cancel')}
          </Button>
          <Button variant='destructive' disabled={shares === null} onClick={() => onConfirm(deleteShares)}>
            {t('delete')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
