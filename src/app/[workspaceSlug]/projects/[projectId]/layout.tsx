import { JoinProjectGate } from '@/components/project/join-project-gate'
import { loadProject } from '@/server/web/context'

/** Project pages. A public project the user has not joined shows the "join this project" screen instead. */
export default async function ProjectLayout({
  params,
  children
}: LayoutProps<'/[workspaceSlug]/projects/[projectId]'>) {
  const { workspaceSlug, projectId } = await params
  const context = await loadProject(workspaceSlug, projectId)
  if (!context.joined)
    return <JoinProjectGate slug={workspaceSlug} projectId={context.project.id} name={context.project.name} />
  return children
}
