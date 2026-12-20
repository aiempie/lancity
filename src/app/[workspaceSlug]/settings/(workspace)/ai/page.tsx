import { getTranslations } from 'next-intl/server'
import { WorkspaceAiSettings } from '@/components/ai/workspace-ai-settings'
import { titledMetadata } from '@/lib/metadata'
import { loadWorkspace, loadWorkspaceAiSettings } from '@/server/web/context'

/** `/:workspaceSlug/settings/ai`: MCP settings of the workspace's AI agents, for workspace admins. */
export async function generateMetadata({ params }: PageProps<'/[workspaceSlug]/settings/ai'>) {
  const { workspaceSlug } = await params
  const [{ workspace }, t] = await Promise.all([loadWorkspace(workspaceSlug), getTranslations('ai')])
  return titledMetadata(t('workspaceSettings.title'), workspace.name)
}
export default async function WorkspaceAiSettingsPage({ params }: PageProps<'/[workspaceSlug]/settings'>) {
  const { workspaceSlug } = await params
  return <WorkspaceAiSettings slug={workspaceSlug} editors={await loadWorkspaceAiSettings(workspaceSlug)} />
}
