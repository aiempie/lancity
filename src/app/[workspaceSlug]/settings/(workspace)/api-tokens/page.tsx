import { ApiTokens } from '@/components/workspace/settings/integrations'
import { loadApiTokens, loadWorkspaceSettings } from '@/server/web/context'

export default async function ApiTokensPage({ params }: PageProps<'/[workspaceSlug]/settings/api-tokens'>) {
  const { workspaceSlug } = await params
  const { general } = await loadWorkspaceSettings(workspaceSlug)
  return <ApiTokens slug={workspaceSlug} tokens={await loadApiTokens(general.id)} />
}
