import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { CycleList } from '@/components/cycle/cycle-list'
import { PageBody, PageHeader } from '@/components/workspace/page-header'
import { ProjectLogo } from '@/components/workspace/logos'
import { linkto } from '@/data/linkto'
import { titledMetadata } from '@/lib/metadata'
import {
  loadCycleAnalytics,
  loadCyclePriorityIssues,
  loadJoinedProject,
  loadProjectCycles,
  loadProjectOptions
} from '@/server/web/context'
import { firstParam } from '@/types/common/schema'
import { EUserRole } from '@/types/permission/schema'

export async function generateMetadata({ params }: PageProps<'/[workspaceSlug]/projects/[projectId]/cycles'>) {
  const { workspaceSlug, projectId } = await params
  const [{ project }, t] = await Promise.all([loadJoinedProject(workspaceSlug, projectId), getTranslations('shell')])
  return titledMetadata(t('cycles'), project.name)
}

export default async function CyclesPage({
  params,
  searchParams
}: PageProps<'/[workspaceSlug]/projects/[projectId]/cycles'>) {
  const [{ workspaceSlug, projectId }, query] = await Promise.all([params, searchParams])
  const { project } = await loadJoinedProject(workspaceSlug, projectId)
  // The section exists only when cycles are enabled for the project.
  if (!project.cycleView) notFound()
  const archived = firstParam(query.type) === 'archived'
  const [cycles, t] = await Promise.all([
    loadProjectCycles(workspaceSlug, project.id, archived),
    getTranslations('shell')
  ])
  // Active cycle cards: progress, burndown and the priority, assignee and label stats.
  const current = archived ? undefined : cycles.find(cycle => cycle.status === 'CURRENT')
  const active = current
    ? await Promise.all([
        loadCycleAnalytics(workspaceSlug, project.id, current.id),
        loadCyclePriorityIssues(workspaceSlug, project.id, current.id),
        loadProjectOptions(workspaceSlug, project.id)
      ]).then(([analytics, priorityIssues, options]) => ({
        cycle: current,
        analytics,
        priorityIssues,
        states: options.states,
        identifier: project.identifier
      }))
    : null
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
      <PageBody>
        <CycleList
          scope={{ slug: workspaceSlug, projectId: project.id }}
          cycles={cycles}
          archived={archived}
          canEdit={(project.memberRole ?? 0) >= EUserRole.MEMBER}
          active={active}
        />
      </PageBody>
    </>
  )
}
