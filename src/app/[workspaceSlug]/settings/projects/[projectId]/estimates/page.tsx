import { ProjectEstimates } from '@/components/project/settings/estimates'
import { loadJoinedProject, loadProjectEstimates } from '@/server/web/context'
import { EUserRole } from '@/types/permission/schema'

export default async function EstimatesSettingsPage({
  params
}: PageProps<'/[workspaceSlug]/settings/projects/[projectId]/estimates'>) {
  const { workspaceSlug, projectId } = await params
  const { project } = await loadJoinedProject(workspaceSlug, projectId)
  const { estimates, active } = await loadProjectEstimates(workspaceSlug, project.id, project.estimateId)
  return (
    <ProjectEstimates
      slug={workspaceSlug}
      projectId={project.id}
      estimates={estimates}
      activeId={active?.id ?? null}
      canEdit={project.memberRole === EUserRole.ADMIN}
    />
  )
}
