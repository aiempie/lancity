import { getTranslations } from 'next-intl/server'
import { AnalyticsScreen } from '@/components/analytics/analytics-screen'
import { PageBody, PageHeader } from '@/components/workspace/page-header'
import { ProjectLogo } from '@/components/workspace/logos'
import { linkto } from '@/data/linkto'
import { parseAnalyticsFilters } from '@/lib/analytics/chart'
import { titledMetadata } from '@/lib/metadata'
import { loadJoinedProject, loadProjectAnalytics } from '@/server/web/context'

/** Project analytics page: shows the work items analytics for a single project. Guests get a 404. */
export async function generateMetadata({ params }: PageProps<'/[workspaceSlug]/projects/[projectId]/analytics'>) {
  const { workspaceSlug, projectId } = await params
  const [{ project }, t] = await Promise.all([
    loadJoinedProject(workspaceSlug, projectId),
    getTranslations('analytics')
  ])
  return titledMetadata(t('title'), project.name)
}
export default async function ProjectAnalyticsPage({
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
      <PageBody>
        <AnalyticsScreen
          hrefFor={{ kind: 'project', slug: workspaceSlug, projectId: project.id }}
          filters={filters}
          tab='work-items'
          workItems={data}
        />
      </PageBody>
    </>
  )
}
