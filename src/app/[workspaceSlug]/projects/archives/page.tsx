import { Suspense } from 'react'
import { ProjectsPageContent, ProjectsSkeleton } from '@/components/project/projects-page'

async function ArchivedProjectsContent({ params }: PageProps<'/[workspaceSlug]/projects/archives'>) {
  const { workspaceSlug } = await params
  return <ProjectsPageContent slug={workspaceSlug} archived />
}

export default function ArchivedProjectsPage(props: PageProps<'/[workspaceSlug]/projects/archives'>) {
  return (
    <Suspense fallback={<ProjectsSkeleton />}>
      <ArchivedProjectsContent {...props} />
    </Suspense>
  )
}
