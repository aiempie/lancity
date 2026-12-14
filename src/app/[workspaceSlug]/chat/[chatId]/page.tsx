import { AiChatView } from '@/components/ai/chat/chat-view'
import { loadAiChat, loadAiChatProjects, loadMemberAiOptions } from '@/server/web/context'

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
