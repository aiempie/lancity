import { getTranslations } from 'next-intl/server'
import { ProjectsPageContent } from '@/components/project/projects-page'
import { titledMetadata } from '@/lib/metadata'
import { loadWorkspace } from '@/server/web/context'

export async function generateMetadata({ params }: PageProps<'/[workspaceSlug]/projects/archives'>) {
  const { workspaceSlug } = await params
  const [{ workspace }, t] = await Promise.all([loadWorkspace(workspaceSlug), getTranslations('project')])
  return titledMetadata(t('archivedTitle'), workspace.name)
}

export default async function ArchivedProjectsPage({ params }: PageProps<'/[workspaceSlug]/projects/archives'>) {
  const { workspaceSlug } = await params
  return <ProjectsPageContent slug={workspaceSlug} archived />
}
