import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { AnalyticsScreen } from '@/components/analytics/analytics-screen'
import { PageHeader } from '@/components/workspace/page-header'
import { parseAnalyticsFilters } from '@/lib/analytics/chart'
import { loadProjects, loadWorkspace, loadWorkspaceAnalytics } from '@/server/web/context'
import { ANALYTICS_TABS, type AnalyticsTab } from '@/types/issue/view-schema'

async function AnalyticsContent({ params, searchParams }: PageProps<'/[workspaceSlug]/analytics/[tab]'>) {
  const [{ workspaceSlug, tab }, query] = await Promise.all([params, searchParams])
  if (!(ANALYTICS_TABS as readonly string[]).includes(tab)) notFound()
  await loadWorkspace(workspaceSlug)
  const filters = parseAnalyticsFilters(query)
  const [data, projects, t] = await Promise.all([
    loadWorkspaceAnalytics(workspaceSlug, tab as AnalyticsTab, filters),
    loadProjects(workspaceSlug),
    getTranslations('analytics')
  ])
  return (
    <>
      <PageHeader crumbs={[{ label: t('title') }]} />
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
    </>
  )
}

export default function AnalyticsPage(props: PageProps<'/[workspaceSlug]/analytics/[tab]'>) {
  return (
    <Suspense>
      <AnalyticsContent {...props} />
    </Suspense>
  )
}
