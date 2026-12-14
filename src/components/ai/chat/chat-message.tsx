'use client'

import {
  ArrowClockwiseIcon,
  BrainIcon,
  ArrowsInLineVerticalIcon,
  CaretDownIcon,
  CaretLeftIcon,
  CaretRightIcon,
  ChartLineIcon,
  CheckIcon,
  CopyIcon,
  FileTextIcon,
  GitBranchIcon,
  GlobeHemisphereWestIcon,
  ImageIcon,
  PencilSimpleIcon,
  SpeakerHighIcon,
  SpeakerSlashIcon
} from '@phosphor-icons/react'
import { useLocale, useTranslations } from 'next-intl'
import { lazy, Suspense, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { toast } from 'sonner'
import { DocumentCard } from '@/components/ai/chat/chat-documents'
import { isToolPart, textOf, type ToolPartView } from '@/components/ai/chat/chat-utils'
import { Confirmation, ToolStep } from '@/components/ai/chat/tool-call'
import { speak, speechLang, stopSpeaking, useCanSpeak, useSpeakingId } from '@/components/ai/chat/voice'
import { AiMarkdown } from '@/components/ai/markdown'
import { isDocumentPart, type DocumentSelection } from '@/lib/ai/documents'
import { cn } from '@/lib/utils'
import { Bubble, BubbleContent } from '@/components/ui/bubble'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from '@/components/ui/input-group'
import { Message, MessageContent, MessageFooter } from '@/components/ui/message'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { Trace } from '@/components/ui/trace'
import { aiChartSchema, type AiChatCompaction, type AiChatMessage } from '@/types/ai/schema'

/** What a message can do; `locked` while a reply runs or waits for approval. */
export type ChatMessageActions = {
  locked: boolean
  /** All versions of this message (oldest first) when it has more than one. */
  versions?: string[]
  onApprove: (approvalId: string, approved: boolean) => void
  onEdit: (messageId: string, text: string) => void
  /** A new answer in place of this one (kept as another version). */
  onRegenerate: (messageId: string) => void
  onSwitchVersion: (messageId: string) => void
  onBranch: (messageId: string) => void
  /** The branch shown, for the document cards, and the call whose document the panel shows. */
  messages: AiChatMessage[]
  openDocument: string | null
  /** Documents of the chat that have a link. */
  sharedDocuments: string[]
  onOpenDocument: (selection: DocumentSelection) => void
}

/** Message: the person's text in a Bubble, with edit and versions; the agent's reply as tool steps and Markdown. */
export function ChatMessage({
  message,
  streaming,
  actions
}: {
  message: AiChatMessage
  streaming: boolean
  actions: ChatMessageActions
}) {
  const t = useTranslations('ai.chat')
  const [editing, setEditing] = useState(false)
  if (message.role === 'user') {
    const text = textOf(message)
    const files = message.parts.filter(part => part.type === 'file')
    if (editing)
      return (
        <EditMessage
          text={text}
          onCancel={() => setEditing(false)}
          onSubmit={value => {
            setEditing(false)
            actions.onEdit(message.id, value)
          }}
        />
      )
    return (
      <Message align='end'>
        <MessageContent className='gap-1'>
          {files.length > 0 && <MessageFiles files={files} />}
          {text && (
            <Bubble align='end' variant='muted'>
              <BubbleContent className='whitespace-pre-wrap'>{text}</BubbleContent>
            </Bubble>
          )}
          {/* Shown on hover on wide screens; always on touch screens, which have no hover. */}
          <MessageFooter className='gap-1 px-0 transition-opacity md:opacity-0 md:group-hover/message:opacity-100 md:focus-within:opacity-100 md:has-[[data-versions]]:opacity-100'>
            {actions.versions && (
              <Versions
                current={message.id}
                versions={actions.versions}
                disabled={actions.locked}
                onSwitch={actions.onSwitchVersion}
              />
            )}
            <MessageAction label={t('edit')} disabled={actions.locked} onClick={() => setEditing(true)}>
              <PencilSimpleIcon />
            </MessageAction>
            {text && <CopyAction text={text} />}
          </MessageFooter>
        </MessageContent>
      </Message>
    )
  }
  const reply = textOf(message)
  const waiting = (message.parts as ToolPartView[]).some(part => part.state === 'approval-requested')
  // Pages a web search used; the same page can be cited more than once.
  const sources = [
    ...new Map(message.parts.flatMap(part => (part.type === 'source-url' ? [[part.url, part] as const] : []))).values()
  ]
  return (
    <>
      <Message>
        <MessageContent className='gap-3'>
          {message.parts.map((part, index) => {
            if (part.type === 'text') return part.text ? <AiMarkdown key={index} text={part.text} /> : null
            if (part.type === 'reasoning')
              return part.text.trim() ? (
                <Reasoning
                  key={index}
                  text={part.text}
                  // Thinking now: the reply streams and nothing came after this part yet.
                  thinking={streaming && index === message.parts.length - 1}
                />
              ) : null
            if (!isToolPart(part)) return null
            const tool = part as ToolPartView
            if (tool.type === 'tool-show_chart') return <ChartPart key={index} part={tool} />
            // A document call is a card that opens the panel; a failed one shows as a step with its error.
            if (
              isDocumentPart(tool) &&
              tool.state !== 'output-error' &&
              tool.state !== 'output-denied' &&
              !(tool.output && typeof tool.output === 'object' && 'error' in tool.output)
            )
              return (
                <DocumentCard
                  key={index}
                  part={tool}
                  messages={actions.messages}
                  active={Boolean(tool.toolCallId) && actions.openDocument === tool.toolCallId}
                  shared={actions.sharedDocuments.includes(
                    (tool.output as { documentId?: string } | undefined)?.documentId ?? ''
                  )}
                  onOpen={actions.onOpenDocument}
                />
              )
            if (
              tool.type === 'tool-generate_image' &&
              tool.state !== 'output-error' &&
              tool.state !== 'output-denied'
            ) {
              const output = tool.output as { url?: string } | undefined
              if (!output?.url && tool.state === 'output-available') {
                return (
                  <Trace key={index}>
                    <ToolStep part={tool} streaming={streaming} />
                  </Trace>
                )
              }
              return <ImagePart key={index} url={output?.url} prompt={(tool.input as { prompt?: string })?.prompt} />
            }
            // A pending approval is a prompt, not activity, so it sits outside Trace.
            if (tool.state === 'approval-requested' && tool.approval && !tool.approval.isAutomatic)
              return <Confirmation key={index} part={tool} onApprove={actions.onApprove} />
            return (
              <Trace key={index}>
                <ToolStep part={tool} streaming={streaming} />
              </Trace>
            )
          })}
          {sources.length > 0 && <Sources sources={sources} />}
          {!streaming && (
            <MessageFooter className='gap-1 px-0'>
              {actions.versions && (
                <Versions
                  current={message.id}
                  versions={actions.versions}
                  disabled={actions.locked}
                  onSwitch={actions.onSwitchVersion}
                />
              )}
              {reply && <CopyAction text={reply} />}
              {reply && <ReadAloudAction id={message.id} text={reply} />}
              <MessageAction
                label={t('regenerate')}
                disabled={actions.locked}
                onClick={() => actions.onRegenerate(message.id)}
              >
                <ArrowClockwiseIcon />
              </MessageAction>
              {!waiting && (
                <MessageAction
                  label={t('branch')}
                  disabled={actions.locked}
                  onClick={() => actions.onBranch(message.id)}
                >
                  <GitBranchIcon />
                </MessageAction>
              )}
              {message.metadata?.modelLabel && (
                <span className='ml-1'>
                  {message.metadata.agentName} · {message.metadata.modelLabel}
                </span>
              )}
            </MessageFooter>
          )}
        </MessageContent>
      </Message>
      {message.metadata?.compaction && <CompactionNote compaction={message.metadata.compaction} />}
    </>
  )
}

/** An image the AI made (`generate_image`): a placeholder while it is made, then the image, which opens full size. */
function ImagePart({ url, prompt }: { url?: string; prompt?: string }) {
  const t = useTranslations('ai.chat')
  if (!url)
    return (
      <p className='flex aspect-square max-w-sm items-center justify-center rounded-lg border text-sm text-muted-foreground'>
        <ImageIcon className='mr-1.5 size-4 animate-pulse' />
        {t('image.making')}
      </p>
    )
  return (
    <a href={url} target='_blank' rel='noreferrer' className='block w-fit' title={prompt}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a private chat file read with the session */}
      <img src={url} alt={prompt || t('image.alt')} className='max-h-96 max-w-full rounded-lg border' />
    </a>
  )
}

const ChatChart = lazy(() => import('@/components/ai/chat/chat-chart'))

/** A chart the model showed (`show_chart`): drawn once its data has arrived. */
function ChartPart({ part }: { part: ToolPartView }) {
  const t = useTranslations('ai.chat')
  const parsed = part.state === 'input-streaming' ? null : aiChartSchema.safeParse(part.input)
  const drawing = (
    <p className='flex h-64 items-center justify-center rounded-lg border text-sm text-muted-foreground'>
      <ChartLineIcon className='mr-1.5 size-4 animate-pulse' />
      {t('chart.drawing')}
    </p>
  )
  if (!parsed) return drawing
  if (!parsed.success)
    return <p className='rounded-lg border border-dashed p-3 text-sm text-muted-foreground'>{t('chart.invalid')}</p>
  const chart = parsed.data
  return (
    <figure className='space-y-3 rounded-lg border p-3'>
      <figcaption className='space-y-0.5'>
        <p className='text-sm font-medium'>{chart.title}</p>
        {chart.description && <p className='text-xs text-muted-foreground'>{chart.description}</p>}
      </figcaption>
      <Suspense fallback={drawing}>
        <ChatChart chart={chart} />
      </Suspense>
    </figure>
  )
}

/**
 * Reasoning (AI Elements): the model's thinking, open while it thinks and folded once the answer goes on. The member
 * can open it again.
 */
function Reasoning({ text, thinking }: { text: string; thinking: boolean }) {
  const t = useTranslations('ai.chat')
  const [open, setOpen] = useState<boolean | null>(null)
  return (
    <Collapsible open={open ?? thinking} onOpenChange={setOpen}>
      <CollapsibleTrigger className='group flex items-center gap-1.5 rounded-md text-sm text-muted-foreground hover:text-foreground'>
        <BrainIcon className={cn('size-4', thinking && 'animate-pulse')} />
        {thinking ? t('reasoning.thinking') : t('reasoning.done')}
        <CaretDownIcon className='size-3 transition-transform group-data-[panel-open]:rotate-180' />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className='mt-2 border-l-2 pl-3 text-muted-foreground'>
          <AiMarkdown text={text} className='text-[0.8125rem]' />
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}

/** Sources: the pages a web search used, as links with their site. */
function Sources({ sources }: { sources: { url: string; title?: string }[] }) {
  const t = useTranslations('ai.chat')
  const site = (url: string) => {
    try {
      return new URL(url).hostname.replace(/^www\./, '')
    } catch {
      return url
    }
  }
  return (
    <Collapsible>
      <CollapsibleTrigger className='group flex items-center gap-1.5 rounded-md text-xs text-muted-foreground hover:text-foreground'>
        <GlobeHemisphereWestIcon className='size-3.5' />
        {t('webSearch.sources', { count: sources.length })}
        <CaretDownIcon className='size-3 transition-transform group-data-[panel-open]:rotate-180' />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ol className='mt-2 grid gap-1.5 text-sm'>
          {sources.map((source, index) => (
            <li key={source.url} className='flex min-w-0 items-baseline gap-2'>
              <span className='shrink-0 text-xs text-muted-foreground tabular-nums'>{index + 1}.</span>
              <a
                href={source.url}
                target='_blank'
                rel='noreferrer noopener'
                className='min-w-0 truncate underline-offset-2 hover:underline'
                title={source.url}
              >
                {source.title || site(source.url)}
              </a>
              <span className='shrink-0 text-xs text-muted-foreground'>{site(source.url)}</span>
            </li>
          ))}
        </ol>
      </CollapsibleContent>
    </Collapsible>
  )
}

/** Files sent with a message: images as thumbnails, other files as their name; each opens the file. */
function MessageFiles({ files }: { files: { url: string; mediaType: string; filename?: string }[] }) {
  const t = useTranslations('ai.chat')
  return (
    <div className='flex flex-wrap justify-end gap-2'>
      {files.map((file, index) =>
        file.mediaType.startsWith('image/') ? (
          <a key={index} href={file.url} target='_blank' rel='noreferrer' title={file.filename}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a private file read with the session */}
            <img
              src={file.url}
              alt={file.filename ?? t('files.image')}
              className='max-h-40 max-w-60 rounded-lg border object-cover'
            />
          </a>
        ) : (
          <a
            key={index}
            href={file.url}
            target='_blank'
            rel='noreferrer'
            className='flex max-w-60 items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm hover:bg-muted'
          >
            <FileTextIcon className='size-5 shrink-0 text-muted-foreground' />
            <span className='truncate'>{file.filename ?? t('files.file')}</span>
          </a>
        )
      )}
    </div>
  )
}

/** Where the history was compacted: later replies see the summary instead of the messages above. */
function CompactionNote({ compaction }: { compaction: AiChatCompaction }) {
  const t = useTranslations('ai.chat')
  return (
    <Collapsible className='mt-6'>
      <div className='flex items-center gap-3 text-xs text-muted-foreground'>
        <span className='h-px flex-1 bg-border' />
        <CollapsibleTrigger className='group flex items-center gap-1.5 rounded-md px-2 py-1 hover:bg-muted hover:text-foreground'>
          <ArrowsInLineVerticalIcon className='size-3.5' />
          {compaction.auto ? t('compactedAuto') : t('compacted')}
          <CaretDownIcon className='size-3 transition-transform group-data-[panel-open]:rotate-180' />
        </CollapsibleTrigger>
        <span className='h-px flex-1 bg-border' />
      </div>
      <CollapsibleContent>
        <div className='mt-3 rounded-lg border bg-muted/40 p-3 text-sm'>
          <p className='mb-2 text-xs text-muted-foreground'>{t('compactedHint')}</p>
          <AiMarkdown text={compaction.summary} />
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}

/** ‹ 2/3 ›: switch between the versions of an edited message. */
function Versions({
  current,
  versions,
  disabled,
  onSwitch
}: {
  current: string
  versions: string[]
  disabled: boolean
  onSwitch: (messageId: string) => void
}) {
  const t = useTranslations('ai.chat')
  const index = versions.indexOf(current)
  return (
    <span data-versions className='flex items-center tabular-nums'>
      <MessageAction
        label={t('previousVersion')}
        disabled={disabled || index <= 0}
        onClick={() => onSwitch(versions[index - 1])}
      >
        <CaretLeftIcon />
      </MessageAction>
      <span aria-label={t('version', { current: index + 1, total: versions.length })}>
        {index + 1}/{versions.length}
      </span>
      <MessageAction
        label={t('nextVersion')}
        disabled={disabled || index >= versions.length - 1}
        onClick={() => onSwitch(versions[index + 1])}
      >
        <CaretRightIcon />
      </MessageAction>
    </span>
  )
}

/** The edited text of a message; sending it makes a new version and the reply starts again from there. */
function EditMessage({
  text,
  onCancel,
  onSubmit
}: {
  text: string
  onCancel: () => void
  onSubmit: (text: string) => void
}) {
  const t = useTranslations('ai.chat')
  const tc = useTranslations('common')
  const form = useRef<HTMLFormElement>(null)
  const [value, setValue] = useState(text)
  const changed = value.trim().length > 0 && value.trim() !== text.trim()
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (changed) onSubmit(value.trim())
  }
  return (
    <form ref={form} onSubmit={submit} className='ml-auto w-full max-w-[85%]'>
      <InputGroup>
        <InputGroupTextarea
          autoFocus
          value={value}
          onChange={event => setValue(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Escape') onCancel()
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault()
              form.current?.requestSubmit()
            }
          }}
          aria-label={t('edit')}
          className='max-h-48 min-h-14 p-3'
        />
        <InputGroupAddon align='block-end' className='justify-end gap-1'>
          <InputGroupButton size='sm' variant='secondary' onClick={onCancel}>
            {tc('cancel')}
          </InputGroupButton>
          <InputGroupButton type='submit' size='sm' variant='default' disabled={!changed}>
            {t('send')}
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </form>
  )
}

/** A footer button with its label in a tooltip. */
function MessageAction({
  label,
  disabled,
  onClick,
  children
}: {
  label: string
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<Button variant='ghost' size='icon-sm' aria-label={label} disabled={disabled} onClick={onClick} />}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

/** Read the answer aloud with the browser's voice, or stop. */
function ReadAloudAction({ id, text }: { id: string; text: string }) {
  const t = useTranslations('ai.chat')
  const locale = useLocale()
  const canSpeak = useCanSpeak()
  const reading = useSpeakingId() === id
  if (!canSpeak) return null
  return (
    <MessageAction
      label={reading ? t('voice.stopReading') : t('voice.readAloud')}
      onClick={() => (reading ? stopSpeaking() : speak(id, text, speechLang(locale)))}
    >
      {reading ? <SpeakerSlashIcon /> : <SpeakerHighIcon />}
    </MessageAction>
  )
}

function CopyAction({ text }: { text: string }) {
  const t = useTranslations('ai.chat')
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timeout = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timeout)
  }, [copied])
  return (
    <MessageAction
      label={copied ? t('copied') : t('copy')}
      onClick={() =>
        void navigator.clipboard.writeText(text).then(
          () => setCopied(true),
          () => toast.error(t('copyFailed'))
        )
      }
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
    </MessageAction>
  )
}
