import { getTranslations } from 'next-intl/server'
import { ProjectMembers } from '@/components/project/settings/members'
import { titledMetadata } from '@/lib/metadata'
import { loadJoinedProject, loadProjectMemberOptions, loadWorkspaceMembers } from '@/server/web/context'
import { EUserRole } from '@/types/permission/schema'

export async function generateMetadata({
  params
}: PageProps<'/[workspaceSlug]/settings/projects/[projectId]/members'>) {
  const { workspaceSlug, projectId } = await params
  const [{ project }, t] = await Promise.all([
    loadJoinedProject(workspaceSlug, projectId),
    getTranslations('projectSettings')
  ])
  return titledMetadata(t('members'), project.name)
}

export default async function MembersSettingsPage({
  params
}: PageProps<'/[workspaceSlug]/settings/projects/[projectId]/members'>) {
  const { workspaceSlug, projectId } = await params
  const { project, actor } = await loadJoinedProject(workspaceSlug, projectId)
  const [members, workspaceMembers] = await Promise.all([
    loadProjectMemberOptions(workspaceSlug, project.id),
    loadWorkspaceMembers(workspaceSlug)
  ])
  const inProject = new Set(members.map(member => member.id))
  return (
    <ProjectMembers
      slug={workspaceSlug}
      projectId={project.id}
      currentUserId={actor.userId}
      canManage={project.memberRole === EUserRole.ADMIN}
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
