import { getTranslations } from 'next-intl/server'
import { WorkspaceMembers } from '@/components/workspace/settings/workspace-settings'
import { titledMetadata } from '@/lib/metadata'
import { loadWorkspaceInvitations, loadWorkspaceMemberRows, loadWorkspaceSettings } from '@/server/web/context'

export async function generateMetadata({ params }: PageProps<'/[workspaceSlug]/settings/members'>) {
  const { workspaceSlug } = await params
  const [{ general }, t] = await Promise.all([
    loadWorkspaceSettings(workspaceSlug),
    getTranslations('workspaceSettings')
  ])
  return titledMetadata(t('tab.members'), general.name)
}

export default async function WorkspaceMembersPage({ params }: PageProps<'/[workspaceSlug]/settings/members'>) {
  const { workspaceSlug } = await params
  const { actor, role } = await loadWorkspaceSettings(workspaceSlug)
  const [members, invitations] = await Promise.all([
    loadWorkspaceMemberRows(workspaceSlug),
    loadWorkspaceInvitations(workspaceSlug)
  ])
  return (
    <WorkspaceMembers
      slug={workspaceSlug}
      currentUserId={actor.userId}
      currentRole={role}
      members={members}
      invitations={invitations}
    />
  )
}
