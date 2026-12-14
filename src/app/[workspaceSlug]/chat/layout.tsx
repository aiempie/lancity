import { SparkleIcon } from '@phosphor-icons/react/ssr'
import { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import { cookies } from 'next/headers'
import { AiChatHistory, AiChatHistoryButton, AiChatHistoryProvider } from '@/components/ai/chat/chat-history'
import { PageBody, PageHeader } from '@/components/workspace/page-header'
import { loadAiChatProjects, loadAiChats, loadMemberAiOptions, loadWorkspace } from '@/server/web/context'
import { AI_CHAT_HISTORY_COOKIE } from '@/types/ai/schema'

/** AI chat: the member's chat history on the left, the open chat on the right. */
export default async function ChatLayout({
  params,
  children
}: {
  params: Promise<{ workspaceSlug: string }>
  children: ReactNode
}) {
  const { workspaceSlug } = await params
  await loadWorkspace(workspaceSlug)
  const [options, t] = await Promise.all([loadMemberAiOptions(workspaceSlug), getTranslations('ai.chat')])
  if (!options.agents.length) {
    return (
      <>
        <PageHeader crumbs={[{ label: t('title') }]} />
        <PageBody className='items-center justify-center gap-3 p-6 text-center'>
          <SparkleIcon className='size-8 text-muted-foreground' />
          <p className='max-w-md text-sm text-muted-foreground'>{t('unavailable')}</p>
        </PageBody>
      </>
    )
  }
  const [page, projects, cookieStore] = await Promise.all([
    loadAiChats(workspaceSlug),
    loadAiChatProjects(workspaceSlug),
    cookies()
  ])
  return (
    // A screen-high page, so the messages scroll inside it and the prompt stays at the bottom.
    <AiChatHistoryProvider defaultOpen={cookieStore.get(AI_CHAT_HISTORY_COOKIE)?.value !== 'false'}>
      <div className='flex h-svh min-h-0 flex-col'>
        <PageHeader
          crumbs={[{ label: t('title') }]}
          actions={<AiChatHistoryButton slug={workspaceSlug} page={page} projects={projects} />}
        />
        <PageBody className='flex-row'>
          <AiChatHistory slug={workspaceSlug} page={page} projects={projects} />
          <div className='flex min-w-0 flex-1 flex-col'>{children}</div>
        </PageBody>
      </div>
    </AiChatHistoryProvider>
  )
}
