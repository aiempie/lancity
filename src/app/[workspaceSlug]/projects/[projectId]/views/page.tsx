import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { SavedViewList } from '@/components/view/saved-views'
import { PageHeader } from '@/components/workspace/page-header'
import { ProjectLogo } from '@/components/workspace/logos'
import { linkto } from '@/data/linkto'
import { loadIssueView, loadJoinedProject, loadProjectOptions, loadProjectViews } from '@/server/web/context'

async function ViewsContent({ params }: PageProps<'/[workspaceSlug]/projects/[projectId]/views'>) {
  const { workspaceSlug, projectId } = await params
  const { project, actor } = await loadJoinedProject(workspaceSlug, projectId)
  if (!project.issueViewsView) notFound()
  const [views, options, current, t] = await Promise.all([
    loadProjectViews(workspaceSlug, project.id),
    loadProjectOptions(workspaceSlug, project.id),
    loadIssueView(workspaceSlug, project.id),
    getTranslations('shell')
  ])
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
          { label: t('views') }
        ]}
      />
      <SavedViewList
        scope={{ slug: workspaceSlug, projectId: project.id }}
        views={views}
        members={options.members}
        currentUserId={actor.userId}
        canCreate={(project.memberRole ?? 0) >= 15}
        basePath={linkto.projectViews(workspaceSlug, project.id)}
        // Like Plane, a new view starts with the filters the user has on the work items page.
        initialFilters={current.filters}
      />
    </>
  )
}

export default function ViewsPage(props: PageProps<'/[workspaceSlug]/projects/[projectId]/views'>) {
  return (
    <Suspense>
      <ViewsContent {...props} />
    </Suspense>
  )
}
