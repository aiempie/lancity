import { getTranslations } from 'next-intl/server'
import { IntakeScreen } from '@/components/intake/intake-screen'
import { PageBody, PageHeader } from '@/components/workspace/page-header'
import { ProjectLogo } from '@/components/workspace/logos'
import { linkto } from '@/data/linkto'
import { titledMetadata } from '@/lib/metadata'
import {
  loadIntakeDetail,
  loadJoinedProject,
  loadProjectIntake,
  loadProjectIssues,
  loadProjectOptions
} from '@/server/web/context'
import { firstParam } from '@/types/common/schema'
import { EUserRole } from '@/types/permission/schema'

export async function generateMetadata({ params }: PageProps<'/[workspaceSlug]/projects/[projectId]/intake'>) {
  const { workspaceSlug, projectId } = await params
  const [{ project }, t] = await Promise.all([loadJoinedProject(workspaceSlug, projectId), getTranslations('shell')])
  return titledMetadata(t('intake'), project.name)
}

export default async function IntakePage({
  params,
  searchParams
}: PageProps<'/[workspaceSlug]/projects/[projectId]/intake'>) {
  const [{ workspaceSlug, projectId }, query] = await Promise.all([params, searchParams])
  const tab = firstParam(query.currentTab) === 'closed' ? 'closed' : 'open'
  const { project, actor, items } = await loadProjectIntake(workspaceSlug, projectId, tab)
  const [detail, options, issues, t] = await Promise.all([
    loadIntakeDetail(workspaceSlug, project.id, firstParam(query.inboxIssueId)),
    loadProjectOptions(workspaceSlug, project.id),
    loadProjectIssues(workspaceSlug, project.id),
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
          { label: t('intake') }
        ]}
      />
      <PageBody>
        <IntakeScreen
          slug={workspaceSlug}
          project={{ id: project.id, identifier: project.identifier }}
          tab={tab}
          items={items}
          detail={detail}
          members={options.members}
          labels={options.labels}
          projectIssues={issues
            .filter(issue => issue.id !== detail?.issueId)
            .map(issue => ({ id: issue.id, sequenceId: issue.sequenceId, name: issue.name }))}
          currentUserId={actor.userId}
          isAdmin={(project.memberRole ?? 0) >= EUserRole.ADMIN}
        />
      </PageBody>
    </div>
  )
}
