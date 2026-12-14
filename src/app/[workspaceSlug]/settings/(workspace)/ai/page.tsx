import { WorkspaceAiSettings } from '@/components/ai/workspace-ai-settings'
import { loadWorkspaceAiSettings } from '@/server/web/context'

/** `/:workspaceSlug/settings/ai`: MCP settings of the workspace's AI agents, for workspace admins. */
export default async function WorkspaceAiSettingsPage({ params }: PageProps<'/[workspaceSlug]/settings'>) {
  const { workspaceSlug } = await params
  return <WorkspaceAiSettings slug={workspaceSlug} editors={await loadWorkspaceAiSettings(workspaceSlug)} />
}
