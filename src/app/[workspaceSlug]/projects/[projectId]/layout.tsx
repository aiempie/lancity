import { Suspense } from 'react'
import { JoinProjectGate } from '@/components/project/join-project-gate'
import { loadProject } from '@/server/web/context'

/** Project pages. A public project the user has not joined shows Plane's "join this project" screen instead. */
async function ProjectGate({ params, children }: LayoutProps<'/[workspaceSlug]/projects/[projectId]'>) {
  const { workspaceSlug, projectId } = await params
  const context = await loadProject(workspaceSlug, projectId)
  if (!context.joined)
    return <JoinProjectGate slug={workspaceSlug} projectId={context.project.id} name={context.project.name} />
  return children
}

export default function ProjectLayout(props: LayoutProps<'/[workspaceSlug]/projects/[projectId]'>) {
  return (
    <Suspense>
      <ProjectGate {...props} />
    </Suspense>
  )
}
