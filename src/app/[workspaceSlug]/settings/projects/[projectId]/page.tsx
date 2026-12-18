import { ProjectGeneralForm } from '@/components/project/settings/general-form'
import { loadJoinedProject, loadProjectMemberOptions } from '@/server/web/context'
import { EUserRole } from '@/types/permission/schema'

export default async function GeneralSettingsPage({
  params
}: PageProps<'/[workspaceSlug]/settings/projects/[projectId]'>) {
  const { workspaceSlug, projectId } = await params
  const { project } = await loadJoinedProject(workspaceSlug, projectId)
  const members = await loadProjectMemberOptions(workspaceSlug, project.id)
  return (
    <ProjectGeneralForm
      slug={workspaceSlug}
      canEdit={project.memberRole === EUserRole.ADMIN}
      members={members.map(member => ({ memberId: member.id, name: member.name }))}
      project={{
        id: project.id,
        name: project.name,
        identifier: project.identifier,
        description: project.description ?? '',
        network: project.network,
        projectLeadId: project.projectLeadId,
        defaultAssigneeId: project.defaultAssigneeId,
        features: {
          cycleView: Boolean(project.cycleView),
          moduleView: Boolean(project.moduleView),
          issueViewsView: Boolean(project.issueViewsView),
          intakeView: Boolean(project.intakeView),
          pageView: project.pageView !== false
        }
      }}
    />
  )
}
