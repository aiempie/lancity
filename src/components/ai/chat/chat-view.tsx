'use client'

import { useTranslations } from 'next-intl'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ChatConversation } from '@/components/ai/chat/chat-conversation'
import { AiChatHistoryToggle, type AiChatProject } from '@/components/ai/chat/chat-history'
import { ApprovalMenu, ModelMenu, ProjectMenu, WebSearchToggle } from '@/components/ai/chat/chat-menus'
import { pickValue, savePending, skillPromptCommands } from '@/components/ai/chat/chat-utils'
import { AiRequestError, uploadChatFiles } from '@/components/ai/api'
import { getErrorMessage } from '@/data/i18n/config'
import { toast } from 'sonner'
import { ChatWelcome } from '@/components/ai/chat/chat-welcome'
import { setOpenChat } from '@/components/ai/chat/open-chat'
import { PromptInput } from '@/components/ai/chat/prompt-input'
import { GhostIcon } from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
import { Link } from '@/components/ui/custom/link'
import { cn } from '@/lib/utils'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { createAiChatAction, updateAiChatAction } from '@/server/web/actions/ai'
import { useStoredChoice } from '@/hooks/use-stored-choice'
import {
  AI_APPROVAL_MODES,
  AI_AUTO_COMPACT_DEFAULT,
  AI_DEFAULT_CONTEXT_WINDOW,
  type AiApprovalMode,
  type AiChatDetail,
  type AiMemberOptions
} from '@/types/ai/schema'

/** Percents the compaction point can be set to, as kept in the browser. */
const COMPACT_PERCENTS = Array.from({ length: 91 }, (_, index) => String(index + 10))

/**
 * The chat page, built from the shadcn/ui AI Elements patterns: Chat (Message Scroller, Message, Bubble), Tool and
 * Confirmation (Trace, Item) and Prompt Input with Model Selector menus (Input Group, Dropdown Menu). `chat` is null on
 * the new chat page.
 */
export function AiChatView({
  slug,
  chat,
  projects,
  options
}: {
  slug: string
  chat: AiChatDetail | null
  projects: AiChatProject[]
  options: AiMemberOptions
}) {
  const t = useTranslations('ai.chat')
  const te = useTranslations('errors')
  const router = useRouter()
  const { run } = useServerAction()
  const picks = useMemo(
    () =>
      options.agents.flatMap(agent =>
        agent.models.map(model => ({
          value: pickValue(agent.id, model.id),
          agentName: agent.name,
          skills: agent.skills,
          modelLabel: model.label || model.modelId,
          contextWindow: model.contextWindow,
          supportsWebSearch: model.supportsWebSearch
        }))
      ),
    [options.agents]
  )
  const initialPick = [
    chat?.agentId && chat.modelId ? pickValue(chat.agentId, chat.modelId) : null,
    options.slots.chat ? pickValue(options.slots.chat.agentId, options.slots.chat.modelId) : null
  ].find(value => value && picks.some(item => item.value === value))
  const [pick, setPick] = useState(initialPick ?? picks[0]?.value ?? '')
  // The project is picked when the chat starts and stays; the agent and model can change at any time.
  const [projectId, setProjectId] = useState(chat?.projectId ?? null)
  const picked = picks.find(item => item.value === pick)
  const agentName = picked?.agentName ?? ''
  const [agentId, modelId] = pick.split(':').map(Number)

  // The approval mode of this chat; new chats start with the member's last choice (kept in the browser).
  const [lastMode, setLastMode] = useStoredChoice<AiApprovalMode>(
    'lancity.ai.chat.approvalMode',
    'auto',
    AI_APPROVAL_MODES
  )
  const [chatMode, setChatMode] = useState(chat?.approvalMode)
  const approvalMode = chatMode ?? lastMode
  const changeMode = (next: AiApprovalMode) => {
    setLastMode(next)
    if (!chat) return
    setChatMode(next)
    run(() => updateAiChatAction({ workspaceSlug: slug, chatId: chat.id, approvalMode: next }))
  }

  // The same for the point at which the chat compacts itself.
  const [lastCompact, setLastCompact] = useStoredChoice(
    'lancity.ai.chat.autoCompact',
    String(AI_AUTO_COMPACT_DEFAULT),
    COMPACT_PERCENTS
  )
  const [chatCompact, setChatCompact] = useState(chat?.autoCompactPercent)
  const autoCompactPercent = chatCompact ?? Number(lastCompact)
  const changeCompact = (next: number) => {
    setLastCompact(String(next))
    if (!chat) return
    setChatCompact(next)
    run(() => updateAiChatAction({ workspaceSlug: slug, chatId: chat.id, autoCompactPercent: next }))
  }

  // Web search, kept like the approval mode; offered only when the model supports it.
  const [lastSearch, setLastSearch] = useStoredChoice('lancity.ai.chat.webSearch', 'off', ['on', 'off'] as const)
  const [chatSearch, setChatSearch] = useState(chat?.webSearch)
  const webSearch = chatSearch ?? lastSearch === 'on'
  const changeSearch = (next: boolean) => {
    setLastSearch(next ? 'on' : 'off')
    if (!chat) return
    setChatSearch(next)
    run(() => updateAiChatAction({ workspaceSlug: slug, chatId: chat.id, webSearch: next }))
  }

  const changePick = (next: string) => {
    setPick(next)
    if (!chat) return
    const [nextAgent, nextModel] = next.split(':').map(Number)
    run(() => updateAiChatAction({ workspaceSlug: slug, chatId: chat.id, agentId: nextAgent, modelId: nextModel }))
  }

  const menus = (
    <>
      {/* The project is picked only when the chat starts; an open chat does not show it. */}
      {!chat && <ProjectMenu projects={projects} value={projectId} onChange={setProjectId} />}
      <ApprovalMenu value={approvalMode} onChange={changeMode} />
      {picked?.supportsWebSearch && <WebSearchToggle value={webSearch} onChange={changeSearch} />}
      <ModelMenu options={options} value={pick} onChange={changePick} />
    </>
  )

  // The first message creates the chat and uploads its files, then the chat page sends it (see `savePending`). A
  // chat created for a message whose files failed to upload is used for the next try.
  const created = useRef<number | null>(null)
  // Shortcuts as in other chat apps: Ctrl/⌘ + Shift + O opens a new chat, Shift + Esc goes to the message field.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'o') {
        event.preventDefault()
        router.push(linkto.workspaceChat(slug))
      } else if (event.shiftKey && event.key === 'Escape') {
        event.preventDefault()
        document.querySelector<HTMLTextAreaElement>('[data-chat-prompt]')?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [router, slug])
  // A temporary chat: not in the history, deleted a day after its last message.
  const [temporary, setTemporary] = useState(false)
  // The history list shows this chat until it loads again with it (see `setOpenChat`).
  // The name the model gave a new chat, shown until the page loads the chat again (with that name, or a newer one).
  const [named, setNamed] = useState<{ chatId: number; title: string; before: string } | null>(null)
  const title =
    (named && chat && named.chatId === chat.id && named.before === chat.title ? named.title : chat?.title) ?? ''
  useEffect(() => {
    if (!chat) return
    const { id, projectId, lastMessageAt, branched, pinned, archived, temporary } = chat
    setOpenChat({ id, title, projectId, lastMessageAt, branched, pinned, archived, temporary })
    return () => setOpenChat(null)
  }, [chat, title])
  const start = async (text: string, files: File[]) => {
    const id =
      created.current ??
      (await new Promise<number | null>(resolve =>
        run(
          () =>
            createAiChatAction({
              workspaceSlug: slug,
              projectId,
              agentId,
              modelId,
              approvalMode,
              autoCompactPercent,
              webSearch,
              temporary
            }),
          resolve,
          () => resolve(null)
        )
      ))
    if (id === null) return false
    created.current = id
    try {
      savePending(id, { text, files: await uploadChatFiles(slug, id, files) })
    } catch (failure) {
      toast.error(getErrorMessage(te, failure instanceof AiRequestError ? failure.errorKey : 'aiRequestFailed'))
      return false
    }
    router.push(linkto.workspaceChat(slug, id))
    return true
  }

  return (
    <div className='flex min-h-0 flex-1 flex-col'>
      <div className='flex min-h-11 flex-wrap items-center gap-x-3 border-b px-4 py-2'>
        <AiChatHistoryToggle />
        <h1 className='min-w-0 truncate text-sm font-medium'>{title || t('newChat')}</h1>
        {chat?.branchedFrom && (
          <p className='min-w-0 truncate text-xs text-muted-foreground'>
            {t.rich('branchedFrom', {
              title: chat.branchedFrom.title || t('newChat'),
              link: text => (
                <Link href={linkto.workspaceChat(slug, chat.branchedFrom!.chatId)} className='underline'>
                  {text}
                </Link>
              )
            })}
          </p>
        )}
        {chat?.temporary && (
          <p className='flex min-w-0 items-center gap-1 text-xs text-muted-foreground'>
            <GhostIcon className='size-3.5 shrink-0' />
            <span className='truncate'>{t('temporary.notice')}</span>
          </p>
        )}
        {!chat && (
          <Button
            size='sm'
            variant='ghost'
            aria-pressed={temporary}
            title={temporary ? t('temporary.on') : t('temporary.off')}
            className={cn('ml-auto', temporary && 'bg-muted text-foreground')}
            onClick={() => setTemporary(value => !value)}
          >
            <GhostIcon weight={temporary ? 'fill' : 'regular'} />
            {t('temporary.label')}
          </Button>
        )}
      </div>
      {chat ? (
        <ChatConversation
          key={chat.id}
          slug={slug}
          chat={chat}
          agentName={agentName}
          menus={menus}
          projects={projects}
          skills={picked?.skills ?? []}
          contextWindow={picked?.contextWindow ?? AI_DEFAULT_CONTEXT_WINDOW}
          autoCompactPercent={autoCompactPercent}
          onAutoCompactPercentChange={changeCompact}
          onTitle={next => setNamed({ chatId: chat.id, title: next, before: chat.title })}
        />
      ) : (
        <>
          <div className='min-h-0 flex-1'>
            <ChatWelcome hasProject={projectId !== null} />
          </div>
          <PromptInput
            agentName={agentName}
            busy={false}
            menus={menus}
            commands={skillPromptCommands(picked?.skills ?? [])}
            onSend={start}
          />
        </>
      )}
    </div>
  )
}
