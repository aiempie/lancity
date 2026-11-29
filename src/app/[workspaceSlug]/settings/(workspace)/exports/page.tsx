import { Suspense } from 'react'
import { Exports } from '@/components/workspace/settings/integrations'
import { loadExports, loadProjects, loadWorkspaceSettings } from '@/server/web/context'

async function ExportsContent({ params }: PageProps<'/[workspaceSlug]/settings/exports'>) {
  const { workspaceSlug } = await params
  await loadWorkspaceSettings(workspaceSlug)
  const [projects, history] = await Promise.all([loadProjects(workspaceSlug), loadExports(workspaceSlug)])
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

export default function ExportsPage(props: PageProps<'/[workspaceSlug]/settings/exports'>) {
  return (
    <Suspense>
      <ExportsContent {...props} />
    </Suspense>
  )
}
