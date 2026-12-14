import { AiChatView } from '@/components/ai/chat/chat-view'
import { loadAiChatProjects, loadMemberAiOptions } from '@/server/web/context'

/** A new chat; the first message creates it. */
export default async function NewChatPage({ params }: { params: Promise<{ workspaceSlug: string }> }) {
  const { workspaceSlug } = await params
  const [options, projects] = await Promise.all([loadMemberAiOptions(workspaceSlug), loadAiChatProjects(workspaceSlug)])
  if (!options.agents.length) return null
  return <AiChatView slug={workspaceSlug} chat={null} projects={projects} options={options} />
}
