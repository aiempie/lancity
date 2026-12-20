import { getTranslations } from 'next-intl/server'
import { IssueDetail } from '@/components/issue/issue-detail'
import { PageBody, PageHeader } from '@/components/workspace/page-header'
import { ProjectLogo } from '@/components/workspace/logos'
import { linkto } from '@/data/linkto'
import { titledMetadata } from '@/lib/metadata'
import {
  loadProjectCycles,
  loadProjectModules,
  loadProjectEstimates,
  loadProjectOptions,
  loadWorkItem,
  loadWorkItemMetadata,
  recordVisit
} from '@/server/web/context'
import { EUserRole } from '@/types/permission/schema'

export async function generateMetadata({ params }: PageProps<'/[workspaceSlug]/browse/[workItem]'>) {
  const { workspaceSlug, workItem } = await params
  const item = await loadWorkItemMetadata(workspaceSlug, workItem)
  return titledMetadata(`${item.identifier}-${item.sequenceId} ${item.name}`, item.projectName)
}

export default async function WorkItemPage({ params }: PageProps<'/[workspaceSlug]/browse/[workItem]'>) {
  const { workspaceSlug, workItem } = await params
  const context = await loadWorkItem(workspaceSlug, workItem)
  const { project, actor, detail } = context
  await recordVisit(context, 'issue', detail.issue.id)
  const [options, estimates, cycles, modules, t] = await Promise.all([
    loadProjectOptions(workspaceSlug, project.id),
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
      <PageBody>
        <IssueDetail
          key={detail.issue.id}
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
          canEdit={(project.memberRole ?? 0) >= EUserRole.MEMBER}
          isAdmin={project.memberRole === EUserRole.ADMIN}
          currentUserId={actor.userId}
          data={detail}
          projectIssues={detail.parentIssue ? [detail.parentIssue] : []}
        />
      </PageBody>
    </div>
  )
}
