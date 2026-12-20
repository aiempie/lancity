'use client'

import { useChat } from '@ai-sdk/react'
import {
  ArrowClockwiseIcon,
  WaveformIcon,
  ClockIcon,
  XIcon,
  ArrowDownIcon,
  ArrowsInLineVerticalIcon,
  SparkleIcon,
  WarningCircleIcon
} from '@phosphor-icons/react'
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithApprovalResponses } from 'ai'
import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { aiApi, aiErrorKey, AiRequestError, chatFileId, uploadChatFiles } from '@/components/ai/api'
import { ContextMeter } from '@/components/ai/chat/chat-context'
import { DocumentPanel } from '@/components/ai/chat/chat-documents'
import type { AiChatProject } from '@/components/ai/chat/chat-history'
import { ChatMessage } from '@/components/ai/chat/chat-message'
import { readPending, skillPromptCommands, textOf, type ToolPartView } from '@/components/ai/chat/chat-utils'
import { notifyReplyDone } from '@/components/ai/chat/notify'
import {
  speak,
  speechLang,
  stopSpeaking,
  useCanDictate,
  useCanSpeak,
  useDictation,
  useSpeakingId
} from '@/components/ai/chat/voice'
import { InputGroupButton } from '@/components/ui/input-group'
import { cn } from '@/lib/utils'
import { ChatWelcome } from '@/components/ai/chat/chat-welcome'
import { PromptInput, type PromptCommand } from '@/components/ai/chat/prompt-input'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia } from '@/components/ui/item'
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport
} from '@/components/ui/message-scroller'
import { Trace, TraceIcon, TraceLine, TraceTitle } from '@/components/ui/trace'
import { getErrorMessage } from '@/data/i18n/config'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { chatContextTokens } from '@/lib/ai/context'
import { isDocumentPart, type DocumentSelection } from '@/lib/ai/documents'
import { branchAiChatAction, compactAiChatAction, selectAiChatVersionAction } from '@/server/web/actions/ai'
import type {
  AiChatCompaction,
  AiChatDetail,
  AiChatMessage,
  AiDocumentShare,
  AiChatRequestBody,
  AiMemberOptions
} from '@/types/ai/schema'

/**
 * Only the new message (its text and uploaded files) or the approval answers go to the server; it keeps the history
 * itself. A user message it already has asks for a new answer (regenerate, retry).
 */
function requestBody(messages: AiChatMessage[]): AiChatRequestBody {
  const last = messages.at(-1)!
  // The message before it is its parent: the end of the branch shown, or the one before an edited message.
  if (last.role === 'user')
    return {
      messageId: last.id,
      parentId: messages.at(-2)?.id ?? null,
      text: textOf(last),
      fileIds: last.parts.flatMap(part => (part.type === 'file' && chatFileId(part.url) ? [chatFileId(part.url)!] : []))
    }
  const approvals = (last.parts as ToolPartView[]).flatMap(part =>
    part.state === 'approval-responded' && part.approval && !part.approval.isAutomatic
      ? [{ id: part.approval.id, approved: Boolean(part.approval.approved), reason: part.approval.reason }]
      : []
  )
  return { approvals }
}

/** How often a page that follows a reply running on the server loads the chat again. */
const FOLLOW_REFRESH_MS = 1500

/** Chat: the thread in a Message Scroller, with the prompt and the context meter under it. */
export function ChatConversation({
  slug,
  chat,
  agentName,
  menus,
  projects,
  skills,
  contextWindow,
  autoCompactPercent,
  onAutoCompactPercentChange,
  onTitle
}: {
  slug: string
  chat: AiChatDetail
  agentName: string
  menus: ReactNode
  /** Projects a document can be saved to as a page. */
  projects: AiChatProject[]
  /** Skills of the agent picked now, offered as `/` commands. */
  skills: AiMemberOptions['agents'][number]['skills']
  /** Of the model picked now. */
  contextWindow: number
  autoCompactPercent: number
  onAutoCompactPercentChange: (percent: number) => void
  /** The model named the new chat. */
  onTitle: (title: string) => void
}) {
  const t = useTranslations('ai.chat')
  const te = useTranslations('errors')
  const tc = useTranslations('common')
  const router = useRouter()
  const { run } = useServerAction()
  // Versions come with the page (refreshed after each reply); a switch shows the branch it returns until then.
  const [switched, setSwitched] = useState<{ base: AiChatDetail['versions']; versions: AiChatDetail['versions'] }>()
  const versions = switched?.base === chat.versions ? switched.versions : chat.versions
  const latest = useRef(chat.messages)
  // Voice mode: listen, send what was said, read the answer aloud, listen again.
  const locale = useLocale()
  const canDictate = useCanDictate()
  const canSpeak = useCanSpeak()
  const [voiceMode, setVoiceMode] = useState(false)
  const voiceOn = useRef(false)
  // Two silences in a row end voice mode.
  const silences = useRef(0)
  const setVoice = (on: boolean) => {
    voiceOn.current = on
    setVoiceMode(on)
    silences.current = 0
    if (on) voice.start()
    else {
      voice.stop()
      stopSpeaking()
    }
  }
  const voice = useDictation(speechLang(locale), {
    onEnd: heard => {
      if (!voiceOn.current) return
      if (heard) {
        silences.current = 0
        void send(heard, [])
      } else if (++silences.current >= 2) setVoice(false)
      else voice.start()
    },
    onError: () => {
      toast.error(t('voice.failed'))
      setVoice(false)
    }
  })
  const speaking = useSpeakingId() !== null
  // A summary is being written: asked for by the member, or by the server before a reply.
  const [compacting, setCompacting] = useState(false)
  const transport = useMemo(
    () =>
      new DefaultChatTransport<AiChatMessage>({
        api: aiApi.chatMessages(slug, chat.id),
        prepareSendMessagesRequest: ({ messages }) => ({ body: requestBody(messages) })
      }),
    [slug, chat.id]
  )
  const {
    messages,
    sendMessage,
    regenerate,
    status,
    stop,
    error,
    clearError,
    setMessages,
    addToolApprovalResponse,
    experimental_queuedMessages: queued = [],
    experimental_removeQueuedMessage: unqueue
  } = useChat<AiChatMessage>({
    id: String(chat.id),
    messages: chat.messages,
    transport,
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
    // The server compacts before a reply once the context is full enough; the summary goes on the answer before.
    onData: part => {
      if (part.type === 'data-title') onTitle(part.data.title)
      if (part.type !== 'data-compaction') return
      setCompacting(part.data.state === 'running')
      if (part.data.state === 'done') addCompaction(part.data.messageId, part.data.compaction)
    },
    // The history list shows the new title and order.
    onFinish: ({ message, isAbort, isError }) => {
      setCompacting(false)
      if (!isAbort && !isError) notifyReplyDone(chat.title || t('newChat'), textOf(message))
      // Voice mode reads the answer, then listens again.
      if (voiceOn.current && !isAbort)
        speak(message.id, textOf(message), speechLang(locale), () => voiceOn.current && voice.start())
      router.refresh()
    },
    // A message sent while a reply runs waits and goes out after it.
    experimental_queue: true,
    // The failed message stays, with "Retry" under it.
    onError: () => setCompacting(false)
  })
  const switchVersion = (messageId: string) =>
    run(
      () => selectAiChatVersionAction({ workspaceSlug: slug, chatId: chat.id, messageId }),
      branch => {
        setMessages(branch.messages)
        setSwitched({ base: chat.versions, versions: branch.versions })
      }
    )
  // An edit sends the new text (with the message's files) after the messages before the edited one; the server
  // stores it as a new version.
  const edit = (messageId: string, text: string) => {
    const index = latest.current.findIndex(message => message.id === messageId)
    if (index < 0) return
    clearError()
    const files = latest.current[index].parts.filter(part => part.type === 'file')
    setMessages(latest.current.slice(0, index))
    void sendMessage({ text, files })
  }
  // A new answer to the user message before `messageId`, as another version of the answer.
  const regenerateAnswer = (messageId: string) => {
    clearError()
    void regenerate({ messageId })
  }
  // After an error: send the approvals again, or ask again for the answer to the last user message.
  const retry = () => {
    const last = latest.current.at(-1)
    clearError()
    const answeredApprovals =
      last?.role === 'assistant' &&
      (last.parts as ToolPartView[]).some(part => part.state === 'approval-responded' && !part.approval?.isAutomatic)
    void (answeredApprovals ? sendMessage() : regenerate())
  }
  // A new message: files are uploaded first. A failed message left unanswered at the end is dropped, so the new one
  // follows the last answer.
  const send = async (text: string, files: File[]) => {
    clearError()
    let parts
    try {
      parts = (await uploadChatFiles(slug, chat.id, files)).map(file => ({
        type: 'file' as const,
        mediaType: file.mediaType,
        filename: file.name,
        url: file.url
      }))
    } catch (failure) {
      toast.error(getErrorMessage(te, failure instanceof AiRequestError ? failure.errorKey : 'aiRequestFailed'))
      return false
    }
    // While a reply runs, the message waits in the queue instead.
    if (!busy && latest.current.at(-1)?.role === 'user') setMessages(latest.current.slice(0, -1))
    void sendMessage(text ? { text, files: parts } : { files: parts })
    return true
  }
  const addCompaction = (messageId: string, compaction: AiChatCompaction) =>
    setMessages(current =>
      current.map(message =>
        message.id === messageId ? { ...message, metadata: { ...message.metadata, compaction } } : message
      )
    )
  const compact = (instructions?: string) =>
    new Promise<boolean>(resolve => {
      setCompacting(true)
      run(
        () => compactAiChatAction({ workspaceSlug: slug, chatId: chat.id, ...(instructions && { instructions }) }),
        result => {
          addCompaction(result.messageId, result.compaction)
          setCompacting(false)
          resolve(true)
        },
        () => {
          setCompacting(false)
          resolve(false)
        }
      )
    })
  const branch = (messageId: string) =>
    run(
      () => branchAiChatAction({ workspaceSlug: slug, chatId: chat.id, messageId }),
      id => router.push(linkto.workspaceChat(slug, id))
    )
  useEffect(() => {
    latest.current = messages
  }, [messages])
  const busy = status === 'submitted' || status === 'streaming'

  // The document panel. A document the reply starts writing opens in it; the ones already there open from their card.
  const [document, setDocument] = useState<DocumentSelection | null>(null)
  // Links to the chat's documents, as loaded with the chat and changed here since.
  const [shares, setShares] = useState(chat.shares)
  const changeShare = (documentId: string, share: AiDocumentShare | null) =>
    setShares(current => [...current.filter(item => item.documentId !== documentId), ...(share ? [share] : [])])
  const documentCalls = messages.flatMap(message =>
    (message.parts as ToolPartView[]).flatMap(part => (isDocumentPart(part) && part.toolCallId ? [part] : []))
  )
  // Calls the page has seen: those of the chat as it opened, then each new one. A new call opens while a reply runs
  // (not when another version of a message shows older ones).
  const [seenCalls, setSeenCalls] = useState(
    () =>
      new Set(
        chat.messages.flatMap(message =>
          (message.parts as ToolPartView[]).flatMap(part =>
            isDocumentPart(part) && part.toolCallId ? [part.toolCallId] : []
          )
        )
      )
  )
  const newCall = documentCalls.find(part => !seenCalls.has(part.toolCallId!))?.toolCallId
  if (newCall) {
    setSeenCalls(new Set([...seenCalls, ...documentCalls.map(part => part.toolCallId!)]))
    if (busy || chat.replying) setDocument({ toolCallId: documentCalls.at(-1)!.toolCallId! })
  }
  // The call whose card is marked: the one opened, or the one that made the version shown.
  const openCall = !document
    ? null
    : 'toolCallId' in document
      ? document.toolCallId
      : (documentCalls.findLast(part => {
          const output = part.output as { documentId?: string; version?: number } | undefined
          return (
            output?.documentId === document.documentId &&
            (document.version === undefined || output.version === document.version)
          )
        })?.toolCallId ?? null)

  // A reply that runs on the server without this page's stream (sent before a reload, or from another page): show it
  // as it is saved, by loading the chat again until it ends. Decided when the chat opens, so a reply this page streams
  // is not replaced by an older saved copy.
  const followRef = useRef(chat.replying)
  const [following, setFollowing] = useState(chat.replying)
  if (following && !chat.replying) setFollowing(false)
  useEffect(() => {
    if (!followRef.current) return
    setMessages(chat.messages)
    if (!chat.replying) {
      followRef.current = false
      return
    }
    const timer = setTimeout(() => router.refresh(), FOLLOW_REFRESH_MS)
    return () => clearTimeout(timer)
  }, [chat, setMessages, router])

  useEffect(() => {
    const pending = readPending(chat.id)
    if (!pending) return
    const files = pending.files.map(file => ({
      type: 'file' as const,
      mediaType: file.mediaType,
      filename: file.name,
      url: file.url
    }))
    void sendMessage(pending.text ? { text: pending.text, files } : { files })
  }, [chat.id, sendMessage])

  const waitingForApproval = Boolean(
    (messages.at(-1)?.parts as ToolPartView[] | undefined)?.some(
      part => part.state === 'approval-requested' && !part.approval?.isAutomatic
    )
  )
  const locked = busy || waitingForApproval || following
  // A summary goes on a finished answer.
  const canCompact = !locked && !compacting && messages.at(-1)?.role === 'assistant'
  const context = chatContextTokens(messages)
  const commands: PromptCommand[] = [
    { name: 'compact', description: t('commands.compact'), disabled: !canCompact, run: args => compact(args) },
    ...skillPromptCommands(skills)
  ]

  return (
    <div className='flex min-h-0 flex-1'>
      <div className='flex min-w-0 flex-1 flex-col'>
        <MessageScrollerProvider autoScroll>
          <div className='min-h-0 flex-1'>
            {messages.length === 0 ? (
              <ChatWelcome hasProject={chat.projectId !== null} />
            ) : (
              <MessageScroller>
                <MessageScrollerViewport>
                  <MessageScrollerContent aria-busy={busy} className='mx-auto w-full max-w-4xl gap-6 px-4 py-6'>
                    {messages.map((message, index) => (
                      <MessageScrollerItem
                        key={message.id}
                        messageId={message.id}
                        scrollAnchor={message.role === 'user'}
                      >
                        <ChatMessage
                          message={message}
                          streaming={(busy || following) && index === messages.length - 1}
                          actions={{
                            locked,
                            versions: versions[message.id],
                            onApprove: (id, approved) => void addToolApprovalResponse({ id, approved }),
                            onEdit: edit,
                            onRegenerate: regenerateAnswer,
                            onSwitchVersion: switchVersion,
                            onBranch: branch,
                            messages,
                            openDocument: openCall,
                            sharedDocuments: shares.map(item => item.documentId),
                            onOpenDocument: setDocument
                          }}
                        />
                      </MessageScrollerItem>
                    ))}
                    {compacting ? (
                      <Trace>
                        <TraceLine status='running'>
                          <TraceIcon>
                            <ArrowsInLineVerticalIcon />
                          </TraceIcon>
                          <TraceTitle>{t('compacting')}</TraceTitle>
                        </TraceLine>
                      </Trace>
                    ) : (
                      (status === 'submitted' || (following && messages.at(-1)?.role === 'user')) && (
                        <Trace>
                          <TraceLine status='running'>
                            <TraceIcon>
                              <SparkleIcon />
                            </TraceIcon>
                            <TraceTitle>{t('answering')}</TraceTitle>
                          </TraceLine>
                        </Trace>
                      )
                    )}
                    {error && (
                      <Item role='alert' variant='outline' size='sm' className='border-destructive/30'>
                        <ItemMedia variant='icon'>
                          <WarningCircleIcon className='text-destructive' />
                        </ItemMedia>
                        <ItemContent>
                          <ItemDescription>{getErrorMessage(te, aiErrorKey(error))}</ItemDescription>
                        </ItemContent>
                        <ItemActions>
                          <Button size='sm' variant='secondary' onClick={clearError}>
                            {tc('close')}
                          </Button>
                          <Button size='sm' onClick={retry}>
                            <ArrowClockwiseIcon />
                            {t('retry')}
                          </Button>
                        </ItemActions>
                      </Item>
                    )}
                  </MessageScrollerContent>
                </MessageScrollerViewport>
                <MessageScrollerButton>
                  <ArrowDownIcon />
                  <span className='sr-only'>{t('scrollToEnd')}</span>
                </MessageScrollerButton>
              </MessageScroller>
            )}
          </div>
          {voiceMode && (
            <div className='mx-auto flex w-full max-w-4xl items-center gap-2 px-4 pb-2 text-sm' role='status'>
              <WaveformIcon className='size-4 animate-pulse text-primary' />
              <span className='text-muted-foreground'>
                {voice.listening ? t('voice.listening') : speaking ? t('voice.reading') : t('voice.waiting')}
              </span>
              <Button size='xs' variant='secondary' className='ml-auto' onClick={() => setVoice(false)}>
                {t('voice.end')}
              </Button>
            </div>
          )}
          {queued.length > 0 && (
            <ul className='mx-auto w-full max-w-4xl space-y-1 px-4 pb-2' aria-label={t('queue.label')}>
              {queued.map(message => (
                <li
                  key={message.id}
                  className='flex items-center gap-2 rounded-md border bg-muted/40 px-2 py-1 text-sm'
                >
                  <ClockIcon className='size-3.5 shrink-0 text-muted-foreground' />
                  <span className='min-w-0 flex-1 truncate'>{textOf(message) || t('files.file')}</span>
                  <span className='shrink-0 text-xs text-muted-foreground'>{t('queue.waiting')}</span>
                  <Button
                    size='icon-xs'
                    variant='ghost'
                    aria-label={t('queue.remove')}
                    title={t('queue.remove')}
                    onClick={() => unqueue?.(message.id)}
                  >
                    <XIcon />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <PromptInput
            agentName={agentName}
            busy={busy || following}
            // While this page streams a reply, a new message waits in the queue.
            canQueue={busy && !following}
            voiceControl={
              canDictate &&
              canSpeak && (
                <InputGroupButton
                  size='icon-xs'
                  variant='ghost'
                  aria-pressed={voiceMode}
                  aria-label={t('voice.mode')}
                  title={t('voice.mode')}
                  disabled={locked && !voiceMode}
                  className={cn('shrink-0', voiceMode && 'text-primary')}
                  onClick={() => setVoice(!voiceMode)}
                >
                  <WaveformIcon weight={voiceMode ? 'fill' : 'regular'} />
                </InputGroupButton>
              )
            }
            disabled={waitingForApproval}
            menus={
              <>
                {menus}
                <ContextMeter
                  tokens={context.tokens}
                  estimated={context.estimated}
                  usage={messages.findLast(message => message.role === 'assistant')?.metadata?.usage}
                  contextWindow={contextWindow}
                  autoCompactPercent={autoCompactPercent}
                  onAutoCompactPercentChange={onAutoCompactPercentChange}
                  canCompact={canCompact}
                  compacting={compacting}
                  onCompact={() => void compact()}
                />
              </>
            }
            commands={commands}
            // A reply running on the server cannot be stopped from here; the send button waits for it.
            onStop={following ? undefined : stop}
            onSend={send}
          />
        </MessageScrollerProvider>
      </div>
      {document && (
        <DocumentPanel
          slug={slug}
          chatId={chat.id}
          shares={shares}
          onShareChange={changeShare}
          messages={messages}
          selection={document}
          projects={projects}
          projectId={chat.projectId}
          locked={locked}
          onSelect={setDocument}
          onClose={() => setDocument(null)}
          onFix={text => void send(text, [])}
        />
      )}
    </div>
  )
}
