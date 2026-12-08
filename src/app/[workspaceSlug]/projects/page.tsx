import { ProjectsPageContent } from '@/components/project/projects-page'

export default async function ProjectsPage({ params }: PageProps<'/[workspaceSlug]/projects'>) {
  const { workspaceSlug } = await params
  return <ProjectsPageContent slug={workspaceSlug} />
}
