import { Suspense } from 'react'
import { ProjectStates } from '@/components/project/settings/states'
import { loadJoinedProject, loadProjectOptions } from '@/server/web/context'

async function StatesSettings({ params }: PageProps<'/[workspaceSlug]/settings/projects/[projectId]/states'>) {
  const { workspaceSlug, projectId } = await params
  const { project } = await loadJoinedProject(workspaceSlug, projectId)
  const { states } = await loadProjectOptions(workspaceSlug, project.id)
  return (
    <ProjectStates slug={workspaceSlug} projectId={project.id} states={states} canEdit={project.memberRole === 20} />
  )
}

export default function StatesSettingsPage(props: PageProps<'/[workspaceSlug]/settings/projects/[projectId]/states'>) {
  return (
    <Suspense>
      <StatesSettings {...props} />
    </Suspense>
  )
}
