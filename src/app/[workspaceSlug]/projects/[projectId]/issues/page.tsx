import { ChartBarIcon } from '@phosphor-icons/react/ssr'
import { Suspense } from 'react'
import { getTranslations } from 'next-intl/server'
import { IssueLayoutView, IssueViewControls } from '@/components/issue/view-controls'
import { IssuePeek } from '@/components/issue/issue-peek'
import { IssueViewProvider } from '@/components/issue/view-context'
import { Skeleton } from '@/components/ui/skeleton'
import { PageHeader } from '@/components/workspace/page-header'
import { ProjectLogo } from '@/components/workspace/logos'
import { buttonVariants } from '@/components/ui/button'
import { Link } from '@/components/ui/custom/link'
import { linkto } from '@/data/linkto'
import {
  loadIssueDetail,
  loadIssueView,
  loadJoinedProject,
  recordVisit,
  loadProjectCycles,
  loadProjectModules,
  loadProjectEstimates,
  loadProjectIssues,
  loadProjectOptions
} from '@/server/web/context'
import { firstParam, idParamSchema } from '@/types/common/schema'

async function IssuesContent({ params, searchParams }: PageProps<'/[workspaceSlug]/projects/[projectId]/issues'>) {
  const [{ workspaceSlug, projectId }, query] = await Promise.all([params, searchParams])
  const { project, actor } = await loadJoinedProject(workspaceSlug, projectId)
  await recordVisit(workspaceSlug, 'project', project.id)
  // `?peekId=` opens an issue of this project in the side panel. Unknown ids show the not-found page.
  const peekId = idParamSchema.safeParse(firstParam(query.peekId))
  const [options, issues, estimates, cycles, modules, settings, t, peek] = await Promise.all([
    loadProjectOptions(workspaceSlug, project.id),
    loadProjectIssues(workspaceSlug, project.id),
    loadProjectEstimates(workspaceSlug, project.id, project.estimateId),
    project.cycleView ? loadProjectCycles(workspaceSlug, project.id) : undefined,
    project.moduleView ? loadProjectModules(workspaceSlug, project.id) : undefined,
    loadIssueView(workspaceSlug, project.id),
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
            { label: t('workItems') }
          ]}
          actions={
            <>
              {(project.memberRole ?? 0) >= 15 && (
                <Link
                  href={linkto.projectAnalytics(workspaceSlug, project.id)}
                  className={buttonVariants({ size: 'sm', variant: 'ghost' })}
                >
                  <ChartBarIcon />
                  {t('analytics')}
                </Link>
              )}
              <IssueViewControls />
            </>
          }
        />
        <IssueLayoutView />
      </div>
      <IssuePeek data={peek} />
    </IssueViewProvider>
  )
}

function IssuesSkeleton() {
  return (
    <div className='space-y-2 p-4'>
      <Skeleton className='h-8 w-72' />
      {[0, 1, 2, 3, 4].map(key => (
        <Skeleton key={key} className='h-10' />
      ))}
    </div>
  )
}

export default function IssuesPage(props: PageProps<'/[workspaceSlug]/projects/[projectId]/issues'>) {
  return (
    <Suspense fallback={<IssuesSkeleton />}>
      <IssuesContent {...props} />
    </Suspense>
  )
}
