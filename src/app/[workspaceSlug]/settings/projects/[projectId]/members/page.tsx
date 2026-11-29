import { Suspense } from 'react'
import { ProjectMembers } from '@/components/project/settings/members'
import { loadJoinedProject, loadProjectOptions, loadWorkspaceMembers } from '@/server/web/context'

async function MembersSettings({ params }: PageProps<'/[workspaceSlug]/settings/projects/[projectId]/members'>) {
  const { workspaceSlug, projectId } = await params
  const { project, actor } = await loadJoinedProject(workspaceSlug, projectId)
  const [{ members }, workspaceMembers] = await Promise.all([
    loadProjectOptions(workspaceSlug, project.id),
    loadWorkspaceMembers(workspaceSlug)
  ])
  const inProject = new Set(members.map(member => member.id))
  return (
    <ProjectMembers
      slug={workspaceSlug}
      projectId={project.id}
      currentUserId={actor.userId}
      canManage={project.memberRole === 20}
      members={members.map(member => ({
        id: member.rowId,
        memberId: member.id,
        role: member.role,
        name: member.name,
        email: member.email,
        image: member.image
      }))}
      candidates={workspaceMembers
        .filter(row => ('isActive' in row ? row.isActive : true) && !inProject.has(row.memberId))
        .map(row => ({
          memberId: row.memberId,
          name: row.member.display_name,
          email: row.member.email ?? '',
          role: row.role
        }))}
    />
  )
}

export default function MembersSettingsPage(
  props: PageProps<'/[workspaceSlug]/settings/projects/[projectId]/members'>
) {
  return (
    <Suspense>
      <MembersSettings {...props} />
    </Suspense>
  )
}
