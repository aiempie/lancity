import { redirect } from 'next/navigation'
import { linkto } from '@/data/linkto'
import { loadJoinedProject } from '@/server/web/context'

export default async function ProjectPage({
  params
}: PageProps<'/[workspaceSlug]/projects/[projectId]'>): Promise<null> {
  const { workspaceSlug, projectId } = await params
  const { project } = await loadJoinedProject(workspaceSlug, projectId)
  redirect(linkto.projectIssues(workspaceSlug, project.id))
}
