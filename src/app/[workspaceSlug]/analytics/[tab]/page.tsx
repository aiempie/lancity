import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { AnalyticsScreen } from '@/components/analytics/analytics-screen'
import { PageBody, PageHeader } from '@/components/workspace/page-header'
import { parseAnalyticsFilters } from '@/lib/analytics/chart'
import { titledMetadata } from '@/lib/metadata'
import { loadSidebarProjects, loadWorkspace, loadWorkspaceAnalytics } from '@/server/web/context'
import { ANALYTICS_TABS, type AnalyticsTab } from '@/types/issue/view-schema'

export async function generateMetadata({ params }: PageProps<'/[workspaceSlug]/analytics/[tab]'>) {
  const { workspaceSlug, tab } = await params
  if (!(ANALYTICS_TABS as readonly string[]).includes(tab)) notFound()
  const [{ workspace }, t] = await Promise.all([loadWorkspace(workspaceSlug), getTranslations('analytics')])
  return titledMetadata(t('title'), workspace.name)
}

export default async function AnalyticsPage({ params, searchParams }: PageProps<'/[workspaceSlug]/analytics/[tab]'>) {
  const [{ workspaceSlug, tab }, query] = await Promise.all([params, searchParams])
  if (!(ANALYTICS_TABS as readonly string[]).includes(tab)) notFound()
  await loadWorkspace(workspaceSlug)
  const filters = parseAnalyticsFilters(query)
  const [data, projects, t] = await Promise.all([
    loadWorkspaceAnalytics(workspaceSlug, tab as AnalyticsTab, filters),
    loadSidebarProjects(workspaceSlug),
    getTranslations('analytics')
  ])
  return (
    <>
      <PageHeader crumbs={[{ label: t('title') }]} />
      <PageBody>
        <AnalyticsScreen
          hrefFor={{ kind: 'workspace', slug: workspaceSlug }}
          filters={filters}
          tab={data.tab}
          projects={projects
            .filter(project => project.memberRole !== null)
            .map(project => ({
              id: project.id,
              name: project.name,
              identifier: project.identifier,
              logoProps: project.logoProps
            }))}
          {...(data.tab === 'overview'
            ? { overview: data.overview, entities: data.entities }
            : {
                workItems: {
                  counts: data.counts,
                  stats: data.stats,
                  createdVsResolved: data.createdVsResolved,
                  custom: data.custom
                }
              })}
        />
      </PageBody>
    </>
  )
}
