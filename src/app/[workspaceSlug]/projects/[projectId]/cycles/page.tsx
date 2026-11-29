import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { CycleList } from '@/components/cycle/cycle-list'
import { PageHeader } from '@/components/workspace/page-header'
import { ProjectLogo } from '@/components/workspace/logos'
import { linkto } from '@/data/linkto'
import { loadJoinedProject, loadProjectCycles } from '@/server/web/context'
import { firstParam } from '@/types/common/schema'

async function CyclesContent({ params, searchParams }: PageProps<'/[workspaceSlug]/projects/[projectId]/cycles'>) {
  const [{ workspaceSlug, projectId }, query] = await Promise.all([params, searchParams])
  const { project } = await loadJoinedProject(workspaceSlug, projectId)
  // The section exists only when the project turned cycles on, like Plane.
  if (!project.cycleView) notFound()
  const archived = firstParam(query.type) === 'archived'
  const [cycles, t] = await Promise.all([
    loadProjectCycles(workspaceSlug, project.id, archived),
    getTranslations('shell')
  ])
  return (
    <>
      <PageHeader
        crumbs={[
          { label: t('projects'), href: linkto.workspaceProjects(workspaceSlug) },
          {
            label: (
              <>
                <ProjectLogo logoProps={project.logoProps} identifier={project.identifier} />
                {project.name}
              </>
            ),
            href: linkto.projectIssues(workspaceSlug, project.id)
          },
          { label: t('cycles') }
        ]}
      />
      <CycleList
        scope={{ slug: workspaceSlug, projectId: project.id }}
        cycles={cycles}
        archived={archived}
        canEdit={(project.memberRole ?? 0) >= 15}
      />
    </>
  )
}

export default function CyclesPage(props: PageProps<'/[workspaceSlug]/projects/[projectId]/cycles'>) {
  return (
    <Suspense>
      <CyclesContent {...props} />
    </Suspense>
  )
}
