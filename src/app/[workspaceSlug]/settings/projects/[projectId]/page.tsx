import { Suspense } from 'react'
import { ProjectGeneralForm } from '@/components/project/settings/general-form'
import { loadJoinedProject, loadProjectOptions } from '@/server/web/context'

async function GeneralSettings({ params }: PageProps<'/[workspaceSlug]/settings/projects/[projectId]'>) {
  const { workspaceSlug, projectId } = await params
  const { project } = await loadJoinedProject(workspaceSlug, projectId)
  const { members } = await loadProjectOptions(workspaceSlug, project.id)
  return (
    <ProjectGeneralForm
      slug={workspaceSlug}
      canEdit={project.memberRole === 20}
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

export default function GeneralSettingsPage(props: PageProps<'/[workspaceSlug]/settings/projects/[projectId]'>) {
  return (
    <Suspense>
      <GeneralSettings {...props} />
    </Suspense>
  )
}
