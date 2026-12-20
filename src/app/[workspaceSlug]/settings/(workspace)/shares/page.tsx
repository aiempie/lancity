import { getTranslations } from 'next-intl/server'
import { WorkspaceShares } from '@/components/ai/workspace-shares'
import { titledMetadata } from '@/lib/metadata'
import { loadWorkspace, loadWorkspaceShares } from '@/server/web/context'

/** `/:workspaceSlug/settings/shares`: links to chat documents shared in the workspace, for its admins to revoke. */
export async function generateMetadata({ params }: PageProps<'/[workspaceSlug]/settings/shares'>) {
  const { workspaceSlug } = await params
  const [{ workspace }, t] = await Promise.all([loadWorkspace(workspaceSlug), getTranslations('ai')])
  return titledMetadata(t('shares.title'), workspace.name)
}
export default async function WorkspaceSharesPage({ params }: PageProps<'/[workspaceSlug]/settings'>) {
  const { workspaceSlug } = await params
  return <WorkspaceShares slug={workspaceSlug} shares={await loadWorkspaceShares(workspaceSlug)} />
}
