'use client'

import {
  ArrowClockwiseIcon,
  AtomIcon,
  BrowserIcon,
  CheckIcon,
  CodeIcon,
  CopyIcon,
  CornersInIcon,
  CornersOutIcon,
  DownloadSimpleIcon,
  FilePlusIcon,
  FileTextIcon,
  ShareNetworkIcon,
  SpinnerGapIcon,
  WarningCircleIcon,
  WrenchIcon,
  XIcon,
  type Icon
} from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type PointerEvent,
  type ReactNode
} from 'react'
import { toast } from 'sonner'
import type { AiChatProject } from '@/components/ai/chat/chat-history'
import { ShareDialog } from '@/components/ai/chat/chat-share'
import type { ToolPartView } from '@/components/ai/chat/chat-utils'
import { AiMarkdown } from '@/components/ai/markdown'
import { Button } from '@/components/ui/button'
import { SelectField } from '@/components/ui/custom/select-field'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import {
  codeFence,
  CREATE_DOCUMENT_TOOL,
  documentFileName,
  documentView,
  type DocumentSelection,
  type DocumentView
} from '@/lib/ai/documents'
import { sandboxDocument, SANDBOX_MESSAGE } from '@/lib/ai/sandbox'
import { cn } from '@/lib/utils'
import { saveAiDocumentPageAction } from '@/server/web/actions/ai'
import type { AiChatMessage, AiDocumentKind, AiDocumentShare, AiDocumentVersion } from '@/types/ai/schema'

export const KIND_ICONS: Record<AiDocumentKind, Icon> = {
  markdown: FileTextIcon,
  code: CodeIcon,
  html: BrowserIcon,
  react: AtomIcon
}
export const runs = (kind: AiDocumentKind): kind is 'html' | 'react' => kind === 'html' || kind === 'react'
/** The document as Markdown: its text, or its code in a code block. */
export const asMarkdown = (document: Pick<DocumentView, 'kind' | 'language' | 'content'>) =>
  document.kind === 'markdown'
    ? document.content
    : codeFence(
        document.content,
        document.kind === 'react' ? 'jsx' : document.kind === 'html' ? 'html' : document.language
      )

/** An error for the model: its first lines without the frames of libraries loaded from a CDN. */
const shortError = (error: string) =>
  error
    .split('\n')
    .filter(line => !/^\s*at .*https:\/\//.test(line))
    .slice(0, 8)
    .join('\n')

/** Links a document may open in a new tab, after the member confirms. */
const OPENABLE = /^(https?|mailto|tel):/i

/** Panel width on wide screens, in percent of the chat, as kept in the browser. */
const WIDTH_KEY = 'lancity.ai.chat.documentWidth'
const WIDTH_MIN = 30
const WIDTH_MAX = 70
const WIDTH_DEFAULT = 50

/**
 * A document call in a message (`create_document`, `update_document`): a card that opens the version in the panel.
 * A failed change is shown as a tool step instead (see `ChatMessage`).
 */
export function DocumentCard({
  part,
  messages,
  active,
  shared,
  onOpen
}: {
  part: ToolPartView
  messages: AiChatMessage[]
  active: boolean
  /** The document has a link. */
  shared: boolean
  onOpen: (selection: DocumentSelection) => void
}) {
  const t = useTranslations('ai.chat.documents')
  const view = part.toolCallId ? documentView(messages, { toolCallId: part.toolCallId }) : null
  const output = part.output as Partial<AiDocumentVersion> | undefined
  const input = part.input as Partial<AiDocumentVersion> | undefined
  const kind = view?.kind ?? input?.kind ?? 'markdown'
  const KindIcon = KIND_ICONS[kind] ?? FileTextIcon
  const writing = part.state === 'input-streaming' || part.state === 'input-available'
  const title = output?.title ?? view?.title ?? input?.title ?? ''
  const created = part.type === `tool-${CREATE_DOCUMENT_TOOL}`
  return (
    <button
      type='button'
      disabled={!view}
      onClick={() =>
        onOpen(
          output?.documentId && output.version
            ? { documentId: output.documentId, version: output.version }
            : { toolCallId: part.toolCallId! }
        )
      }
      className={cn(
        'flex w-full max-w-md items-center gap-3 rounded-lg border p-3 text-left transition-colors hover:bg-muted/60 disabled:pointer-events-none',
        active && 'border-primary/50 bg-muted/60'
      )}
    >
      <span className='flex size-9 shrink-0 items-center justify-center rounded-md bg-muted'>
        {writing ? <SpinnerGapIcon className='size-4 animate-spin' /> : <KindIcon className='size-4' />}
      </span>
      <span className='min-w-0 flex-1'>
        <span className='block truncate text-sm font-medium'>{title || t('untitled')}</span>
        <span className='block truncate text-xs text-muted-foreground'>
          {writing
            ? created
              ? t('writing')
              : t('updating')
            : [t(`kinds.${kind}`), output?.version && t('version', { version: output.version }), shared && t('shared')]
                .filter(Boolean)
                .join(' · ')}
        </span>
      </span>
    </button>
  )
}

/**
 * The document panel beside the chat (full screen on small screens): one version of a document with its versions,
 * copy, download and "Save as page"; HTML and React run in a sandbox (see `sandboxDocument`).
 */
export function DocumentPanel({
  slug,
  chatId,
  shares,
  onShareChange,
  messages,
  selection,
  projects,
  projectId,
  locked,
  onSelect,
  onClose,
  onFix
}: {
  slug: string
  chatId: number
  /** Links to the chat's documents. */
  shares: AiDocumentShare[]
  onShareChange: (documentId: string, share: AiDocumentShare | null) => void
  messages: AiChatMessage[]
  selection: DocumentSelection
  projects: AiChatProject[]
  /** The chat's project, picked first when saving as a page. */
  projectId: number | null
  /** A reply runs or waits: no message can be sent. */
  locked: boolean
  onSelect: (selection: DocumentSelection) => void
  onClose: () => void
  /** Ask the AI to fix the document, with the error it showed. */
  onFix: (text: string) => void
}) {
  const t = useTranslations('ai.chat.documents')
  const tc = useTranslations('common')
  const view = documentView(messages, selection)
  // Preview or code, per document: another document starts on its preview.
  const [tabOf, setTabOf] = useState<{ documentId: string | null; tab: 'preview' | 'code' }>({
    documentId: null,
    tab: 'preview'
  })
  const [saving, setSaving] = useState(false)
  const [sharing, setSharing] = useState(false)
  // Over the whole window, as a page of its own.
  const [expanded, setExpanded] = useState(false)
  const [width, setWidth] = useState(() => {
    const stored = Number(globalThis.localStorage?.getItem(WIDTH_KEY))
    return stored >= WIDTH_MIN && stored <= WIDTH_MAX ? stored : WIDTH_DEFAULT
  })
  const panel = useRef<HTMLElement>(null)
  const resize = (event: PointerEvent<HTMLDivElement>) => {
    const box = panel.current?.parentElement?.getBoundingClientRect()
    if (!box) return
    event.preventDefault()
    const handle = event.currentTarget
    handle.setPointerCapture(event.pointerId)
    let next = width
    const move = (moved: globalThis.PointerEvent) => {
      next = Math.min(WIDTH_MAX, Math.max(WIDTH_MIN, ((box.right - moved.clientX) / box.width) * 100))
      setWidth(next)
    }
    const end = () => {
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', end)
      handle.removeEventListener('pointercancel', end)
      localStorage.setItem(WIDTH_KEY, String(Math.round(next)))
    }
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', end)
    handle.addEventListener('pointercancel', end)
  }

  if (!view) return null
  const tab = tabOf.documentId === view.documentId ? tabOf.tab : 'preview'
  const setTab = (next: 'preview' | 'code') => setTabOf({ documentId: view.documentId, tab: next })
  const KindIcon = KIND_ICONS[view.kind] ?? FileTextIcon
  const share = shares.find(item => item.documentId === view.documentId) ?? null
  // Code being written does not run until it is whole.
  const showPreview = runs(view.kind) && tab === 'preview' && !view.writing
  return (
    <aside
      ref={panel}
      aria-label={t('panel')}
      // Esc closes the panel while the focus is in it (a dialog in it handles the key first).
      onKeyDown={event => {
        if (event.key !== 'Escape' || event.defaultPrevented || saving || sharing) return
        if (expanded) setExpanded(false)
        else onClose()
      }}
      style={{ '--document-width': `${width}%` } as CSSProperties}
      className={cn(
        'relative flex min-h-0 flex-col bg-background max-lg:fixed max-lg:inset-0 max-lg:z-50 lg:shrink-0',
        expanded ? 'fixed inset-0 z-50' : 'lg:w-(--document-width) lg:border-l'
      )}
    >
      <div
        role='separator'
        aria-orientation='vertical'
        aria-label={t('resize')}
        aria-valuemin={WIDTH_MIN}
        aria-valuemax={WIDTH_MAX}
        aria-valuenow={Math.round(width)}
        tabIndex={0}
        onPointerDown={resize}
        onKeyDown={event => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
          event.preventDefault()
          const next = Math.min(WIDTH_MAX, Math.max(WIDTH_MIN, width + (event.key === 'ArrowLeft' ? 5 : -5)))
          setWidth(next)
          localStorage.setItem(WIDTH_KEY, String(next))
        }}
        className='absolute inset-y-0 -left-1 z-10 hidden w-2 cursor-col-resize touch-none outline-none hover:bg-primary/20 focus-visible:bg-primary/30 lg:block'
      />
      <header className='flex min-h-11 flex-wrap items-center gap-2 border-b px-3 py-1.5'>
        <KindIcon className='size-4 shrink-0 text-muted-foreground' />
        <h2 className='min-w-28 flex-1 truncate text-sm font-medium'>{view.title || t('untitled')}</h2>
        {view.writing ? (
          <span className='flex items-center gap-1 text-xs text-muted-foreground'>
            <SpinnerGapIcon className='size-3.5 animate-spin' />
            {view.documentId ? t('updating') : t('writing')}
          </span>
        ) : view.versions.length > 1 ? (
          <SelectField
            aria-label={t('versionPicker')}
            className='h-7 w-auto text-xs'
            value={String(view.version)}
            items={view.versions.map(version => ({ value: String(version), label: t('version', { version }) }))}
            onValueChange={value => onSelect({ documentId: view.documentId!, version: Number(value) })}
          />
        ) : (
          <span className='text-xs text-muted-foreground'>{t('version', { version: view.version ?? 1 })}</span>
        )}
        {runs(view.kind) && (
          <Tabs value={view.writing ? 'code' : tab} onValueChange={value => setTab(value)}>
            <TabsList className='h-7'>
              <TabsTrigger value='preview' disabled={view.writing} className='px-2 text-xs'>
                {t('preview')}
              </TabsTrigger>
              <TabsTrigger value='code' className='px-2 text-xs'>
                {t('code')}
              </TabsTrigger>
            </TabsList>
          </Tabs>
        )}
        <div className='flex items-center'>
          <CopyDocument text={view.content} disabled={view.writing} />
          <PanelAction
            label={t('download')}
            disabled={view.writing}
            onClick={() => {
              const url = URL.createObjectURL(new Blob([view.content], { type: 'text/plain;charset=utf-8' }))
              const link = document.createElement('a')
              link.href = url
              link.download = documentFileName(view)
              link.click()
              setTimeout(() => URL.revokeObjectURL(url), 1000)
            }}
          >
            <DownloadSimpleIcon />
          </PanelAction>
          <PanelAction
            label={share ? t('shared') : t('share')}
            disabled={view.writing || !view.documentId}
            className={cn(share && 'text-primary')}
            onClick={() => setSharing(true)}
          >
            <ShareNetworkIcon weight={share ? 'fill' : 'regular'} />
          </PanelAction>
          <PanelAction label={t('saveAsPage')} disabled={view.writing} onClick={() => setSaving(true)}>
            <FilePlusIcon />
          </PanelAction>
          <PanelAction
            label={expanded ? t('collapse') : t('expand')}
            className='max-lg:hidden'
            onClick={() => setExpanded(value => !value)}
          >
            {expanded ? <CornersInIcon /> : <CornersOutIcon />}
          </PanelAction>
          <PanelAction label={tc('close')} onClick={onClose}>
            <XIcon />
          </PanelAction>
        </div>
      </header>
      {showPreview ? (
        <Sandbox
          // A new version or document runs from the start.
          key={`${view.documentId}:${view.version}`}
          kind={view.kind as 'html' | 'react'}
          title={view.title}
          content={view.content}
          locked={locked}
          onFix={error =>
            // The message and the frames of the document itself; the library frames say little.
            onFix(t('fixPrompt', { title: view.title, error: shortError(error) }))
          }
        />
      ) : (
        <div className='scrollbar-sm min-h-0 flex-1 overflow-y-auto px-5 py-4'>
          <AiMarkdown text={asMarkdown(view)} />
        </div>
      )}
      {sharing && view.documentId && view.version && (
        <ShareDialog
          slug={slug}
          chatId={chatId}
          documentId={view.documentId}
          version={view.version}
          hasProject={projectId !== null}
          share={share}
          onChange={next => onShareChange(view.documentId!, next)}
          onClose={() => setSharing(false)}
        />
      )}
      {saving && (
        <SaveAsPage
          slug={slug}
          document={view}
          projects={projects}
          projectId={projectId}
          onClose={() => setSaving(false)}
        />
      )}
    </aside>
  )
}

/**
 * An HTML page or React component running in a sandboxed frame, with the error it reported and, in a chat, a button
 * to ask the AI to fix it.
 */
export function Sandbox({
  kind,
  title,
  content,
  locked,
  onFix
}: {
  kind: 'html' | 'react'
  title: string
  content: string
  locked?: boolean
  onFix?: (error: string) => void
}) {
  const t = useTranslations('ai.chat.documents')
  const tc = useTranslations('common')
  const frame = useRef<HTMLIFrameElement>(null)
  const [run, setRun] = useState(0)
  const [error, setError] = useState<string | null>(null)
  // A link to a site the document asked to open; the member confirms it first.
  const [link, setLink] = useState<string | null>(null)
  const srcDoc = useMemo(() => sandboxDocument(kind, content), [kind, content])
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      // Only this frame's reports; any page can post a message.
      if (event.source !== frame.current?.contentWindow) return
      const data = event.data as { source?: unknown; error?: unknown; open?: unknown } | null
      if (data?.source !== SANDBOX_MESSAGE) return
      if (typeof data.error === 'string') setError(current => current ?? (data.error as string))
      if (typeof data.open === 'string' && OPENABLE.test(data.open)) setLink(data.open)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])
  return (
    <div className='flex min-h-0 flex-1 flex-col'>
      <iframe
        key={run}
        ref={frame}
        title={t('sandboxTitle', { title })}
        // Scripts only: no same origin (no cookies, storage or Lancity API), no popups, forms or top navigation.
        sandbox='allow-scripts'
        srcDoc={srcDoc}
        className='min-h-0 w-full flex-1 border-0 bg-white'
      />
      <div className='flex items-center gap-2 border-t px-3 py-1.5 text-xs text-muted-foreground'>
        {error ? (
          <>
            <WarningCircleIcon className='size-4 shrink-0 text-destructive' />
            <span className='min-w-0 flex-1 truncate' title={error}>
              {t('failed')}
            </span>
            {onFix && (
              <Button size='xs' variant='secondary' disabled={locked} onClick={() => onFix(error)}>
                <WrenchIcon />
                {t('fix')}
              </Button>
            )}
          </>
        ) : (
          <span className='min-w-0 flex-1 truncate'>{t('sandboxNote')}</span>
        )}
        <Button
          size='xs'
          variant='ghost'
          onClick={() => {
            setError(null)
            setRun(value => value + 1)
          }}
        >
          <ArrowClockwiseIcon />
          {t('rerun')}
        </Button>
      </div>
      <Dialog open={link !== null} onOpenChange={open => !open && setLink(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('linkTitle')}</DialogTitle>
            <DialogDescription>{t('linkDescription')}</DialogDescription>
          </DialogHeader>
          <p className='rounded-md bg-muted px-3 py-2 font-mono text-xs break-all'>{link}</p>
          <DialogFooter>
            <Button variant='secondary' onClick={() => setLink(null)}>
              {tc('cancel')}
            </Button>
            <Button
              autoFocus
              onClick={() => {
                if (link) window.open(link, '_blank', 'noopener,noreferrer')
                setLink(null)
              }}
            >
              {t('linkOpen')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/** "Save as page": a private page in a project, from the document's Markdown (code goes in a code block). */
function SaveAsPage({
  slug,
  document,
  projects,
  projectId,
  onClose
}: {
  slug: string
  document: DocumentView
  projects: AiChatProject[]
  projectId: number | null
  onClose: () => void
}) {
  const t = useTranslations('ai.chat.documents')
  const tc = useTranslations('common')
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [title, setTitle] = useState(document.title)
  const [project, setProject] = useState(
    String(projects.find(item => item.id === projectId)?.id ?? projects[0]?.id ?? '')
  )
  const save = (event: FormEvent) => {
    event.preventDefault()
    const target = Number(project)
    run(
      () =>
        saveAiDocumentPageAction({
          workspaceSlug: slug,
          projectId: target,
          title: title.trim(),
          markdown: asMarkdown(document)
        }),
      pageId => {
        onClose()
        toast.success(t('saved'), {
          action: { label: t('openPage'), onClick: () => router.push(linkto.projectPage(slug, target, pageId)) }
        })
      }
    )
  }
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <form onSubmit={save} className='space-y-4'>
          <DialogHeader>
            <DialogTitle>{t('saveTitle')}</DialogTitle>
            <DialogDescription>{t('saveDescription')}</DialogDescription>
          </DialogHeader>
          {projects.length ? (
            <>
              <div className='space-y-1.5'>
                <Label htmlFor='ai-document-project'>{t('project')}</Label>
                <SelectField
                  id='ai-document-project'
                  value={project}
                  items={projects.map(item => ({ value: String(item.id), label: `${item.name} (${item.identifier})` }))}
                  onValueChange={setProject}
                />
              </div>
              <div className='space-y-1.5'>
                <Label htmlFor='ai-document-title'>{t('pageName')}</Label>
                <Input
                  id='ai-document-title'
                  value={title}
                  maxLength={255}
                  required
                  autoFocus
                  onChange={event => setTitle(event.target.value)}
                />
              </div>
            </>
          ) : (
            <p className='text-sm text-muted-foreground'>{t('noProject')}</p>
          )}
          <DialogFooter>
            <Button type='button' variant='secondary' onClick={onClose}>
              {tc('cancel')}
            </Button>
            <Button type='submit' disabled={pending || !title.trim() || !project}>
              {t('saveAsPage')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function CopyDocument({ text, disabled }: { text: string; disabled: boolean }) {
  const t = useTranslations('ai.chat')
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timeout = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timeout)
  }, [copied])
  return (
    <PanelAction
      label={copied ? t('copied') : t('copy')}
      disabled={disabled}
      onClick={() =>
        void navigator.clipboard.writeText(text).then(
          () => setCopied(true),
          () => toast.error(t('copyFailed'))
        )
      }
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
    </PanelAction>
  )
}

function PanelAction({
  label,
  disabled,
  className,
  onClick,
  children
}: {
  label: string
  disabled?: boolean
  className?: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label={label}
            disabled={disabled}
            className={className}
            onClick={onClick}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
