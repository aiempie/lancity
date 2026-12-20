import { redirect } from 'next/navigation'
import { linkto } from '@/data/linkto'
import { titledMetadata } from '@/lib/metadata'
import { loadJoinedProject } from '@/server/web/context'

export async function generateMetadata({ params }: PageProps<'/[workspaceSlug]/projects/[projectId]'>) {
  const { workspaceSlug, projectId } = await params
  const { project } = await loadJoinedProject(workspaceSlug, projectId)
  return titledMetadata(project.name)
}

export default async function ProjectPage({
  params
}: PageProps<'/[workspaceSlug]/projects/[projectId]'>): Promise<null> {
  const { workspaceSlug, projectId } = await params
  const { project } = await loadJoinedProject(workspaceSlug, projectId)
  redirect(linkto.projectIssues(workspaceSlug, project.id))
}
