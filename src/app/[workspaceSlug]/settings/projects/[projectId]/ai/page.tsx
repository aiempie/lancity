import { getTranslations } from 'next-intl/server'
import { OwnedMcpServers } from '@/components/ai/owned-mcp-servers'
import { titledMetadata } from '@/lib/metadata'
import { loadJoinedProject } from '@/server/web/context'

export async function generateMetadata({ params }: PageProps<'/[workspaceSlug]/settings/projects/[projectId]/ai'>) {
  const { workspaceSlug, projectId } = await params
  const [{ project }, t] = await Promise.all([
    loadJoinedProject(workspaceSlug, projectId),
    getTranslations('projectSettings')
  ])
  return titledMetadata(t('ai'), project.name)
}

/** `/:workspaceSlug/settings/projects/:projectId/ai`: MCP servers the project adds for chats in it. */
export default async function ProjectAiSettingsPage({
  params
}: PageProps<'/[workspaceSlug]/settings/projects/[projectId]/ai'>) {
  const { workspaceSlug, projectId } = await params
  const { project } = await loadJoinedProject(workspaceSlug, projectId)
  return <OwnedMcpServers owner={{ scope: 'project', workspaceSlug, projectId: project.id }} />
}
