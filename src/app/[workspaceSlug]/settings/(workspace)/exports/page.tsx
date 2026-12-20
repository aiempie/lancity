import { getTranslations } from 'next-intl/server'
import { Exports } from '@/components/workspace/settings/integrations'
import { titledMetadata } from '@/lib/metadata'
import { loadExports, loadSidebarProjects, loadWorkspaceSettings } from '@/server/web/context'

export async function generateMetadata({ params }: PageProps<'/[workspaceSlug]/settings/exports'>) {
  const { workspaceSlug } = await params
  const [{ general }, t] = await Promise.all([loadWorkspaceSettings(workspaceSlug), getTranslations('integrations')])
  return titledMetadata(t('exports.title'), general.name)
}

export default async function ExportsPage({ params }: PageProps<'/[workspaceSlug]/settings/exports'>) {
  const { workspaceSlug } = await params
  await loadWorkspaceSettings(workspaceSlug)
  const [projects, history] = await Promise.all([loadSidebarProjects(workspaceSlug), loadExports(workspaceSlug)])
  return (
    <Exports
      slug={workspaceSlug}
      projects={projects
        .filter(project => project.memberRole !== null)
        .map(project => ({
          id: project.id,
          name: project.name,
          identifier: project.identifier,
          logoProps: project.logoProps
        }))}
      history={history}
    />
  )
}
