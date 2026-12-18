import { ProjectStates } from '@/components/project/settings/states'
import { loadJoinedProject, loadProjectStateOptions } from '@/server/web/context'
import { EUserRole } from '@/types/permission/schema'

export default async function StatesSettingsPage({
  params
}: PageProps<'/[workspaceSlug]/settings/projects/[projectId]/states'>) {
  const { workspaceSlug, projectId } = await params
  const { project } = await loadJoinedProject(workspaceSlug, projectId)
  const states = await loadProjectStateOptions(workspaceSlug, project.id)
  return (
    <ProjectStates
      slug={workspaceSlug}
      projectId={project.id}
      states={states}
      canEdit={project.memberRole === EUserRole.ADMIN}
    />
  )
}
