import { Suspense } from 'react'
import { WorkspaceMembers } from '@/components/workspace/settings/workspace-settings'
import { loadWorkspaceInvitations, loadWorkspaceMemberRows, loadWorkspaceSettings } from '@/server/web/context'

async function MembersContent({ params }: PageProps<'/[workspaceSlug]/settings/members'>) {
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

export default function WorkspaceMembersPage(props: PageProps<'/[workspaceSlug]/settings/members'>) {
  return (
    <Suspense>
      <MembersContent {...props} />
    </Suspense>
  )
}
