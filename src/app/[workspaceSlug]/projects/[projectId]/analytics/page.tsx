import { Suspense } from 'react'
import { getTranslations } from 'next-intl/server'
import { AnalyticsScreen } from '@/components/analytics/analytics-screen'
import { PageHeader } from '@/components/workspace/page-header'
import { ProjectLogo } from '@/components/workspace/logos'
import { linkto } from '@/data/linkto'
import { parseAnalyticsFilters } from '@/lib/analytics/chart'
import { loadJoinedProject, loadProjectAnalytics } from '@/server/web/context'

/** A project's analytics: Plane shows the work items tab for one project. Guests get a 404. */
async function ProjectAnalyticsContent({
  params,
  searchParams
}: PageProps<'/[workspaceSlug]/projects/[projectId]/analytics'>) {
  const [{ workspaceSlug, projectId }, query] = await Promise.all([params, searchParams])
  const { project } = await loadJoinedProject(workspaceSlug, projectId)
  const filters = { ...parseAnalyticsFilters(query), projectIds: [] }
  const [data, t, ts] = await Promise.all([
    loadProjectAnalytics(workspaceSlug, project.id, filters),
    getTranslations('analytics'),
    getTranslations('shell')
  ])
  return (
    <>
      <PageHeader
        crumbs={[
          { label: ts('projects'), href: linkto.workspaceProjects(workspaceSlug) },
          {
            label: (
              <>
                <ProjectLogo logoProps={project.logoProps} identifier={project.identifier} />
                {project.name}
              </>
            ),
            href: linkto.projectIssues(workspaceSlug, project.id)
          },
          { label: t('title') }
        ]}
      />
      <AnalyticsScreen
        hrefFor={{ kind: 'project', slug: workspaceSlug, projectId: project.id }}
        filters={filters}
        tab='work-items'
        workItems={data}
      />
    </>
  )
}

export default function ProjectAnalyticsPage(props: PageProps<'/[workspaceSlug]/projects/[projectId]/analytics'>) {
  return (
    <Suspense>
      <ProjectAnalyticsContent {...props} />
    </Suspense>
  )
}
