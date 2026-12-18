import { Exports } from '@/components/workspace/settings/integrations'
import { loadExports, loadSidebarProjects, loadWorkspaceSettings } from '@/server/web/context'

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
