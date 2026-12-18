import { ProjectLabels } from '@/components/project/settings/labels'
import { loadJoinedProject, loadProjectLabelOptions } from '@/server/web/context'
import { EUserRole } from '@/types/permission/schema'

export default async function LabelsSettingsPage({
  params
}: PageProps<'/[workspaceSlug]/settings/projects/[projectId]/labels'>) {
  const { workspaceSlug, projectId } = await params
  const { project } = await loadJoinedProject(workspaceSlug, projectId)
  const labels = await loadProjectLabelOptions(workspaceSlug, project.id)
  return (
    <ProjectLabels
      slug={workspaceSlug}
      projectId={project.id}
      labels={labels}
      canEdit={(project.memberRole ?? 0) >= EUserRole.MEMBER}
    />
  )
}
