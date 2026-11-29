import { Suspense } from 'react'
import { ProjectsPageContent, ProjectsSkeleton } from '@/components/project/projects-page'

async function ProjectsContent({ params }: PageProps<'/[workspaceSlug]/projects'>) {
  const { workspaceSlug } = await params
  return <ProjectsPageContent slug={workspaceSlug} />
}

export default function ProjectsPage(props: PageProps<'/[workspaceSlug]/projects'>) {
  return (
    <Suspense fallback={<ProjectsSkeleton />}>
      <ProjectsContent {...props} />
    </Suspense>
  )
}
