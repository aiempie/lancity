'use client'

import {
  CopyIcon,
  DotsThreeIcon,
  FileTextIcon,
  GearSixIcon,
  LinkSimpleIcon,
  PaletteIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon
} from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { PriorityIcon } from '@/components/issue/icons'
import { RelativeTime } from '@/components/issue/issue-detail'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/custom/confirm-dialog'
import { Link } from '@/components/ui/custom/link'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Item, ItemGroup } from '@/components/ui/item'
import { ProjectLogo } from '@/components/workspace/logos'
import { getErrorMessage } from '@/data/i18n/config'
import { linkto } from '@/data/linkto'
import { useServerAction } from '@/hooks/use-server-action'
import { htmlToText, textToHtml } from '@/lib/text/html'
import {
  createQuickLinkAction,
  createStickyAction,
  deleteQuickLinkAction,
  deleteStickyAction,
  setHomeWidgetAction,
  updateQuickLinkAction,
  updateStickyAction
} from '@/server/web/actions/home'
import {
  STICKY_COLORS,
  type HomeWidget,
  type HomeWidgetPreference,
  type QuickLinkItem,
  type RecentVisitItem,
  type StickyColor,
  type StickyItem
} from '@/types/issue/view-schema'

const stickyBackground = (color: StickyColor) => `var(--editor-colors-${color}-background)`

/** Plane's workspace home below the greeting: the enabled widgets in the user's order. */
export function HomeScreen({
  slug,
  widgets,
  quickLinks,
  recents,
  stickies
}: {
  slug: string
  widgets: HomeWidgetPreference[]
  quickLinks: QuickLinkItem[]
  recents: RecentVisitItem[]
  stickies: StickyItem[]
}) {
  const t = useTranslations('home')
  const enabled = widgets.filter(widget => widget.enabled)
  const section: Record<HomeWidget, React.ReactNode> = {
    quick_links: <QuickLinks slug={slug} links={quickLinks} />,
    recents: <Recents slug={slug} items={recents} />,
    my_stickies: <Stickies slug={slug} stickies={stickies} />
  }
  return (
    <div className='flex flex-col gap-8'>
      {enabled.length === 0 && (
        <p className='rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground'>
          {t('noWidgets')}
        </p>
      )}
      {enabled.map(widget => (
        <div key={widget.key}>{section[widget.key]}</div>
      ))}
    </div>
  )
}

/** Show or hide home widgets (Plane's "Manage widgets"). */
export function ManageWidgets({ slug, widgets }: { slug: string; widgets: HomeWidgetPreference[] }) {
  const t = useTranslations('home')
  const { run } = useServerAction()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button size='sm' variant='secondary'>
            <GearSixIcon />
            {t('manageWidgets')}
          </Button>
        }
      />
      <DropdownMenuContent align='end' className='w-52'>
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t('manageWidgets')}</DropdownMenuLabel>
          {widgets.map(widget => (
            <DropdownMenuCheckboxItem
              key={widget.key}
              checked={widget.enabled}
              onCheckedChange={checked => run(() => setHomeWidgetAction(slug, widget.key, { is_enabled: checked }))}
            >
              {t(`widget.${widget.key}`)}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className='mb-3 flex items-center justify-between gap-2'>
      <h2 className='text-base font-semibold'>{children}</h2>
      {action}
    </div>
  )
}

const hostOf = (url: string) => {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

function QuickLinks({ slug, links }: { slug: string; links: QuickLinkItem[] }) {
  const t = useTranslations('home')
  const [editing, setEditing] = useState<QuickLinkItem | 'new' | null>(null)
  return (
    <section aria-labelledby='home-quick-links'>
      <SectionTitle
        action={
          <Button size='sm' variant='ghost' onClick={() => setEditing('new')}>
            <PlusIcon />
            {t('addLink')}
          </Button>
        }
      >
        <span id='home-quick-links'>{t('widget.quick_links')}</span>
      </SectionTitle>
      {links.length === 0 ? (
        <p className='text-sm text-muted-foreground'>{t('noLinks')}</p>
      ) : (
        <ul className='grid gap-2 sm:grid-cols-2 lg:grid-cols-3'>
          {links.map(link => (
            <QuickLinkCard key={link.id} slug={slug} link={link} onEdit={() => setEditing(link)} />
          ))}
        </ul>
      )}
      {editing && (
        <QuickLinkDialog slug={slug} link={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      )}
    </section>
  )
}

function QuickLinkCard({ slug, link, onEdit }: { slug: string; link: QuickLinkItem; onEdit: () => void }) {
  const t = useTranslations('home')
  const tc = useTranslations('common')
  const { pending, run } = useServerAction()
  const [deleting, setDeleting] = useState(false)
  const label = link.title || hostOf(link.url)
  return (
    <li className='flex items-center gap-2 rounded-lg border bg-card px-3 py-2'>
      <span className='flex size-8 shrink-0 items-center justify-center rounded-md bg-muted'>
        <LinkSimpleIcon />
      </span>
      <a href={link.url} target='_blank' rel='noopener noreferrer' className='min-w-0 flex-1 hover:underline'>
        <span className='block truncate text-sm font-medium'>{label}</span>
        <span className='block truncate text-xs text-muted-foreground'>{hostOf(link.url)}</span>
      </a>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button size='icon-sm' variant='ghost' aria-label={t('linkActions', { name: label })}>
              <DotsThreeIcon />
            </Button>
          }
        />
        <DropdownMenuContent align='end'>
          <DropdownMenuItem onClick={onEdit}>
            <PencilSimpleIcon />
            {tc('edit')}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => void navigator.clipboard.writeText(link.url).then(() => toast.success(t('linkCopied')))}
          >
            <CopyIcon />
            {t('copyLink')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant='destructive' onClick={() => setDeleting(true)}>
            <TrashIcon />
            {tc('delete')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={t('deleteLinkTitle', { name: label })}
        confirmLabel={tc('delete')}
        pending={pending}
        onConfirm={() =>
          run(
            () => deleteQuickLinkAction(slug, link.id),
            () => setDeleting(false)
          )
        }
      />
    </li>
  )
}

function QuickLinkDialog({ slug, link, onClose }: { slug: string; link: QuickLinkItem | null; onClose: () => void }) {
  const t = useTranslations('home')
  const tc = useTranslations('common')
  const { pending, run } = useServerAction()
  const [url, setUrl] = useState(link?.url ?? '')
  const [title, setTitle] = useState(link?.title ?? '')
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className='sm:max-w-md'>
        <form
          className='space-y-4'
          onSubmit={event => {
            event.preventDefault()
            const input = { url: url.trim(), title: title.trim() || null }
            run(
              () => (link ? updateQuickLinkAction(slug, link.id, input) : createQuickLinkAction(slug, input)),
              onClose
            )
          }}
        >
          <DialogHeader>
            <DialogTitle>{link ? t('editLink') : t('addLink')}</DialogTitle>
          </DialogHeader>
          <div className='space-y-1.5'>
            <Label htmlFor='quick-link-url'>{t('url')}</Label>
            <Input
              id='quick-link-url'
              required
              autoFocus
              maxLength={2048}
              placeholder='https://'
              value={url}
              onChange={e => setUrl(e.target.value)}
            />
          </div>
          <div className='space-y-1.5'>
            <Label htmlFor='quick-link-title'>{t('linkTitle')}</Label>
            <Input id='quick-link-title' maxLength={255} value={title} onChange={e => setTitle(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type='button' variant='secondary' onClick={onClose}>
              {tc('cancel')}
            </Button>
            <Button type='submit' disabled={pending || !url.trim()}>
              {tc('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

const RECENT_FILTERS = ['all', 'issue', 'page', 'project'] as const

function Recents({ slug, items }: { slug: string; items: RecentVisitItem[] }) {
  const t = useTranslations('home')
  const [filter, setFilter] = useState<(typeof RECENT_FILTERS)[number]>('all')
  const shown = items.filter(item => filter === 'all' || item.kind === filter)
  return (
    <section aria-labelledby='home-recents'>
      <SectionTitle
        action={
          <div role='group' aria-label={t('recentFilter')} className='flex gap-1'>
            {RECENT_FILTERS.map(key => (
              <Button
                key={key}
                size='sm'
                variant={filter === key ? 'secondary' : 'ghost'}
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                {t(`recentKind.${key}`)}
              </Button>
            ))}
          </div>
        }
      >
        <span id='home-recents'>{t('widget.recents')}</span>
      </SectionTitle>
      {shown.length === 0 ? (
        <p className='text-sm text-muted-foreground'>{t('noRecents')}</p>
      ) : (
        <ItemGroup render={<ul />} className='gap-0 rounded-lg border'>
          {shown.map(item => (
            <Item render={<li />} variant='row' className='block p-0' key={item.id}>
              <RecentRow slug={slug} item={item} />
            </Item>
          ))}
        </ItemGroup>
      )}
    </section>
  )
}

function RecentRow({ slug, item }: { slug: string; item: RecentVisitItem }) {
  const t = useTranslations('home')
  const row = 'flex items-center gap-3 px-3 py-2 text-sm hover:bg-muted/60'
  const time = (
    <span className='ml-auto shrink-0 text-xs text-muted-foreground'>
      <RelativeTime at={item.visitedAt} />
    </span>
  )
  if (item.kind === 'issue') {
    const identifier = `${item.identifier}-${item.sequenceId}`
    return (
      <Link href={linkto.workItem(slug, identifier)} className={row}>
        <PriorityIcon priority={item.priority} />
        <span className='shrink-0 font-mono text-xs text-muted-foreground'>{identifier}</span>
        <span className='truncate'>{item.name}</span>
        {time}
      </Link>
    )
  }
  if (item.kind === 'page')
    return (
      <Link href={linkto.projectPage(slug, item.projectId, item.pageId)} className={row}>
        <FileTextIcon className='shrink-0 text-muted-foreground' />
        <span className='truncate'>{item.name || t('untitledPage')}</span>
        {time}
      </Link>
    )
  return (
    <Link href={linkto.projectIssues(slug, item.projectId)} className={row}>
      <ProjectLogo logoProps={item.logoProps} identifier={item.identifier} />
      <span className='truncate'>{item.name}</span>
      {time}
    </Link>
  )
}

function Stickies({ slug, stickies }: { slug: string; stickies: StickyItem[] }) {
  const t = useTranslations('home')
  const { pending, run } = useServerAction()
  return (
    <section aria-labelledby='home-stickies'>
      <SectionTitle
        action={
          <Button
            size='sm'
            variant='ghost'
            disabled={pending}
            onClick={() =>
              run(() => createStickyAction(slug, { description_html: '<p></p>', background_color: 'gray' }))
            }
          >
            <PlusIcon />
            {t('addSticky')}
          </Button>
        }
      >
        <span id='home-stickies'>{t('widget.my_stickies')}</span>
      </SectionTitle>
      {stickies.length === 0 ? (
        <p className='text-sm text-muted-foreground'>{t('noStickies')}</p>
      ) : (
        <ul className='grid gap-3 sm:grid-cols-2 lg:grid-cols-3'>
          {stickies.map(sticky => (
            <StickyCard key={sticky.id} slug={slug} sticky={sticky} />
          ))}
        </ul>
      )}
    </section>
  )
}

/** A sticky note: plain text saved a second after the last keystroke, a color and delete. */
function StickyCard({ slug, sticky }: { slug: string; sticky: StickyItem }) {
  const t = useTranslations('home')
  const tc = useTranslations('common')
  const te = useTranslations('errors')
  const { pending, run } = useServerAction()
  const [text, setText] = useState(() => htmlToText(sticky.html))
  const [color, setColor] = useState(sticky.color)
  const [deleting, setDeleting] = useState(false)
  const [saving, setSaving] = useState<'idle' | 'saving' | 'saved'>('idle')
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const latest = useRef<string | null>(null)
  const flush = async () => {
    clearTimeout(timer.current)
    const value = latest.current
    if (value === null) return
    latest.current = null
    setSaving('saving')
    const result = await updateStickyAction(slug, sticky.id, { description_html: textToHtml(value) })
    if (!result.ok) toast.error(getErrorMessage(te, result.error))
    setSaving(result.ok ? 'saved' : 'idle')
  }
  const flushRef = useRef(flush)
  useEffect(() => {
    flushRef.current = flush
  })
  useEffect(() => () => void flushRef.current(), [])

  return (
    <li
      data-sticky-color={color}
      className='flex min-h-44 flex-col rounded-lg border p-3'
      style={{ background: stickyBackground(color) }}
    >
      <Textarea
        aria-label={t('stickyText')}
        value={text}
        placeholder={t('stickyPlaceholder')}
        onChange={event => {
          setText(event.target.value)
          latest.current = event.target.value
          clearTimeout(timer.current)
          timer.current = setTimeout(() => void flushRef.current(), 1000)
        }}
        onBlur={() => void flushRef.current()}
        className='min-h-28 flex-1 resize-none rounded-none border-0 bg-transparent p-0 text-sm shadow-none focus-visible:ring-0 md:text-sm dark:bg-transparent'
      />
      <div className='flex items-center gap-1'>
        <span aria-live='polite' className='flex-1 text-xs text-muted-foreground'>
          {saving === 'saving' ? t('saving') : saving === 'saved' ? t('saved') : ''}
        </span>
        <Popover>
          <PopoverTrigger
            render={
              <Button size='icon-sm' variant='ghost' aria-label={t('stickyColor')}>
                <PaletteIcon />
              </Button>
            }
          />
          <PopoverContent align='end' className='w-auto p-2'>
            <ToggleGroup
              aria-label={t('stickyColor')}
              className='grid grid-cols-4 gap-1.5'
              value={[color]}
              onValueChange={([next]) => {
                if (!next) return
                setColor(next)
                void updateStickyAction(slug, sticky.id, { background_color: next }).then(result => {
                  if (!result.ok) toast.error(getErrorMessage(te, result.error))
                })
              }}
            >
              {STICKY_COLORS.map(key => (
                <ToggleGroupItem
                  key={key}
                  value={key}
                  aria-label={t(`color.${key}`)}
                  title={t(`color.${key}`)}
                  className='size-7 border aria-pressed:ring-2 aria-pressed:ring-primary'
                  style={{ background: stickyBackground(key) }}
                />
              ))}
            </ToggleGroup>
          </PopoverContent>
        </Popover>
        <Button size='icon-sm' variant='ghost' aria-label={t('deleteSticky')} onClick={() => setDeleting(true)}>
          <TrashIcon />
        </Button>
      </div>
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={t('deleteSticky')}
        description={t('deleteStickyDescription')}
        confirmLabel={tc('delete')}
        pending={pending}
        onConfirm={() =>
          run(
            () => deleteStickyAction(slug, sticky.id),
            () => setDeleting(false)
          )
        }
      />
    </li>
  )
}
