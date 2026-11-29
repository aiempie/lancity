import { Suspense } from 'react'
import { getTranslations } from 'next-intl/server'
import { CycleSummary } from '@/components/cycle/cycle-summary'
import { IssuePeek } from '@/components/issue/issue-peek'
import { IssueViewProvider } from '@/components/issue/view-context'
import { IssueLayoutView, IssueViewControls } from '@/components/issue/view-controls'
import { PageHeader } from '@/components/workspace/page-header'
import { ProjectLogo } from '@/components/workspace/logos'
import { linkto } from '@/data/linkto'
import {
  loadCycle,
  loadCycleView,
  loadIssueDetail,
  loadProjectCycles,
  loadProjectModules,
  loadProjectEstimates,
  loadProjectIssues,
  loadProjectOptions
} from '@/server/web/context'
import { firstParam, idParamSchema } from '@/types/common/schema'

/** A cycle: the project's issue layouts limited to the cycle's work items, with the cycle's own display settings. */
async function CycleContent({
  params,
  searchParams
}: PageProps<'/[workspaceSlug]/projects/[projectId]/cycles/[cycleId]'>) {
  const [{ workspaceSlug, projectId, cycleId }, query] = await Promise.all([params, searchParams])
  const { project, actor, cycle } = await loadCycle(workspaceSlug, projectId, cycleId)
  const peekId = idParamSchema.safeParse(firstParam(query.peekId))
  const [options, issues, estimates, cycles, modules, settings, t, peek] = await Promise.all([
    loadProjectOptions(workspaceSlug, project.id),
    loadProjectIssues(workspaceSlug, project.id),
    loadProjectEstimates(workspaceSlug, project.id, project.estimateId),
    project.cycleView ? loadProjectCycles(workspaceSlug, project.id) : undefined,
    project.moduleView ? loadProjectModules(workspaceSlug, project.id) : undefined,
    loadCycleView(workspaceSlug, project.id, cycle.id),
    getTranslations('shell'),
    peekId.success ? loadIssueDetail(workspaceSlug, project.id, peekId.data) : null
  ])
  return (
    <IssueViewProvider
      slug={workspaceSlug}
      project={{ id: project.id, name: project.name, identifier: project.identifier }}
      options={{
        states: options.states,
        labels: options.labels,
        members: options.members,
        estimate: estimates.active,
        cycles,
        modules
      }}
      issues={issues}
      settings={settings}
      canEdit={(project.memberRole ?? 0) >= 15}
      isAdmin={project.memberRole === 20}
      cycleId={cycle.id}
      basePath={linkto.projectCycle(workspaceSlug, project.id, cycle.id)}
      currentUserId={actor.userId}
    >
      <div className='flex h-svh min-h-0 flex-col'>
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
            { label: t('cycles'), href: linkto.projectCycles(workspaceSlug, project.id) },
            { label: cycle.name }
          ]}
          actions={<IssueViewControls />}
        />
        <CycleSummary cycle={cycle} />
        <IssueLayoutView />
      </div>
      <IssuePeek data={peek} />
    </IssueViewProvider>
  )
}

export default function CyclePage(props: PageProps<'/[workspaceSlug]/projects/[projectId]/cycles/[cycleId]'>) {
  return (
    <Suspense>
      <CycleContent {...props} />
    </Suspense>
  )
}
