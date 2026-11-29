import { Suspense } from 'react'
import { getTranslations } from 'next-intl/server'
import { IssueDetail } from '@/components/issue/issue-detail'
import { PageHeader } from '@/components/workspace/page-header'
import { ProjectLogo } from '@/components/workspace/logos'
import { linkto } from '@/data/linkto'
import {
  loadProjectCycles,
  loadProjectModules,
  loadProjectEstimates,
  loadProjectIssues,
  loadProjectOptions,
  loadWorkItem,
  recordVisit
} from '@/server/web/context'

async function WorkItemContent({ params }: PageProps<'/[workspaceSlug]/browse/[workItem]'>) {
  const { workspaceSlug, workItem } = await params
  const { project, actor, detail } = await loadWorkItem(workspaceSlug, workItem)
  await recordVisit(workspaceSlug, 'issue', detail.issue.id, project.id)
  const [options, issues, estimates, cycles, modules, t] = await Promise.all([
    loadProjectOptions(workspaceSlug, project.id),
    loadProjectIssues(workspaceSlug, project.id),
    loadProjectEstimates(workspaceSlug, project.id, project.estimateId),
    project.cycleView ? loadProjectCycles(workspaceSlug, project.id) : undefined,
    project.moduleView ? loadProjectModules(workspaceSlug, project.id) : undefined,
    getTranslations('shell')
  ])
  return (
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
          { label: `${project.identifier}-${detail.issue.sequenceId}` }
        ]}
      />
      <IssueDetail
        mode='page'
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
        canEdit={(project.memberRole ?? 0) >= 15}
        isAdmin={project.memberRole === 20}
        currentUserId={actor.userId}
        data={detail}
        projectIssues={issues}
      />
    </div>
  )
}

export default function WorkItemPage(props: PageProps<'/[workspaceSlug]/browse/[workItem]'>) {
  return (
    <Suspense>
      <WorkItemContent {...props} />
    </Suspense>
  )
}
