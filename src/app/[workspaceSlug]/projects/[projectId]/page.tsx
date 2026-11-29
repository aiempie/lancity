import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { linkto } from '@/data/linkto'
import { loadJoinedProject } from '@/server/web/context'

async function ProjectIndex({ params }: PageProps<'/[workspaceSlug]/projects/[projectId]'>): Promise<null> {
  const { workspaceSlug, projectId } = await params
  const { project } = await loadJoinedProject(workspaceSlug, projectId)
  redirect(linkto.projectIssues(workspaceSlug, project.id))
}

export default function ProjectPage(props: PageProps<'/[workspaceSlug]/projects/[projectId]'>) {
  return (
    <Suspense>
      <ProjectIndex {...props} />
    </Suspense>
  )
}
