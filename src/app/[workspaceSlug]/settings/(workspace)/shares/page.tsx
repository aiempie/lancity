import { WorkspaceShares } from '@/components/ai/workspace-shares'
import { loadWorkspaceShares } from '@/server/web/context'

/** `/:workspaceSlug/settings/shares`: links to chat documents shared in the workspace, for its admins to revoke. */
export default async function WorkspaceSharesPage({ params }: PageProps<'/[workspaceSlug]/settings'>) {
  const { workspaceSlug } = await params
  return <WorkspaceShares slug={workspaceSlug} shares={await loadWorkspaceShares(workspaceSlug)} />
}
