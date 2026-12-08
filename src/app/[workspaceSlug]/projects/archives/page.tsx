import { ProjectsPageContent } from '@/components/project/projects-page'

export default async function ArchivedProjectsPage({ params }: PageProps<'/[workspaceSlug]/projects/archives'>) {
  const { workspaceSlug } = await params
  return <ProjectsPageContent slug={workspaceSlug} archived />
}
