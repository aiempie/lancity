import { getTranslations } from 'next-intl/server'
import { AiChatView } from '@/components/ai/chat/chat-view'
import { titledMetadata } from '@/lib/metadata'
import { loadAiChat, loadAiChatProjects, loadMemberAiOptions, loadWorkspace } from '@/server/web/context'

export async function generateMetadata({ params }: { params: Promise<{ workspaceSlug: string; chatId: string }> }) {
  const { workspaceSlug, chatId } = await params
  const [chat, { workspace }, t] = await Promise.all([
    loadAiChat(workspaceSlug, chatId),
    loadWorkspace(workspaceSlug),
    getTranslations('ai.chat')
  ])
  return titledMetadata(chat.title || t('title'), workspace.name)
}

/** One of the member's chats. */
export default async function ChatPage({ params }: { params: Promise<{ workspaceSlug: string; chatId: string }> }) {
  const { workspaceSlug, chatId } = await params
  const [options, projects, chat] = await Promise.all([
    loadMemberAiOptions(workspaceSlug),
    loadAiChatProjects(workspaceSlug),
    loadAiChat(workspaceSlug, chatId)
  ])
  if (!options.agents.length) return null
  return <AiChatView key={chat.id} slug={workspaceSlug} chat={chat} projects={projects} options={options} />
}
