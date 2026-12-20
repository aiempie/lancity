import { getTranslations } from 'next-intl/server'
import { AiChatView } from '@/components/ai/chat/chat-view'
import { titledMetadata } from '@/lib/metadata'
import { loadAiChatProjects, loadMemberAiOptions, loadWorkspace } from '@/server/web/context'

export async function generateMetadata({ params }: { params: Promise<{ workspaceSlug: string }> }) {
  const { workspaceSlug } = await params
  const [{ workspace }, t] = await Promise.all([loadWorkspace(workspaceSlug), getTranslations('ai.chat')])
  return titledMetadata(t('title'), workspace.name)
}

/** A new chat; the first message creates it. */
export default async function NewChatPage({ params }: { params: Promise<{ workspaceSlug: string }> }) {
  const { workspaceSlug } = await params
  const [options, projects] = await Promise.all([loadMemberAiOptions(workspaceSlug), loadAiChatProjects(workspaceSlug)])
  if (!options.agents.length) return null
  return <AiChatView slug={workspaceSlug} chat={null} projects={projects} options={options} />
}
