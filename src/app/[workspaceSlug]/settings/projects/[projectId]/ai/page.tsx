import { OwnedMcpServers } from '@/components/ai/owned-mcp-servers'
import { loadJoinedProject } from '@/server/web/context'

/** `/:workspaceSlug/settings/projects/:projectId/ai`: MCP servers the project adds for chats in it. */
export default async function ProjectAiSettingsPage({
  params
}: PageProps<'/[workspaceSlug]/settings/projects/[projectId]/ai'>) {
  const { workspaceSlug, projectId } = await params
  const { project } = await loadJoinedProject(workspaceSlug, projectId)
  return <OwnedMcpServers owner={{ scope: 'project', workspaceSlug, projectId: project.id }} />
}
