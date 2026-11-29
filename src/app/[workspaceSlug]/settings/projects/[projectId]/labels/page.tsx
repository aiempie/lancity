import { Suspense } from 'react'
import { ProjectLabels } from '@/components/project/settings/labels'
import { loadJoinedProject, loadProjectOptions } from '@/server/web/context'

async function LabelsSettings({ params }: PageProps<'/[workspaceSlug]/settings/projects/[projectId]/labels'>) {
  const { workspaceSlug, projectId } = await params
  const { project } = await loadJoinedProject(workspaceSlug, projectId)
  const { labels } = await loadProjectOptions(workspaceSlug, project.id)
  return (
    <ProjectLabels
      slug={workspaceSlug}
      projectId={project.id}
      labels={labels}
      canEdit={(project.memberRole ?? 0) >= 15}
    />
  )
}

export default function LabelsSettingsPage(props: PageProps<'/[workspaceSlug]/settings/projects/[projectId]/labels'>) {
  return (
    <Suspense>
      <LabelsSettings {...props} />
    </Suspense>
  )
}
