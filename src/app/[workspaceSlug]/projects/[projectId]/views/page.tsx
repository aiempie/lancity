import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { SavedViewList } from '@/components/view/saved-views'
import { PageBody, PageHeader } from '@/components/workspace/page-header'
import { ProjectLogo } from '@/components/workspace/logos'
import { linkto } from '@/data/linkto'
import { titledMetadata } from '@/lib/metadata'
import { loadIssueView, loadJoinedProject, loadProjectOptions, loadProjectViews } from '@/server/web/context'
import { EUserRole } from '@/types/permission/schema'

export async function generateMetadata({ params }: PageProps<'/[workspaceSlug]/projects/[projectId]/views'>) {
  const { workspaceSlug, projectId } = await params
  const [{ project }, t] = await Promise.all([loadJoinedProject(workspaceSlug, projectId), getTranslations('shell')])
  return titledMetadata(t('views'), project.name)
}

export default async function ViewsPage({ params }: PageProps<'/[workspaceSlug]/projects/[projectId]/views'>) {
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
      <PageBody>
        <SavedViewList
          scope={{ slug: workspaceSlug, projectId: project.id }}
          views={views}
          members={options.members}
          currentUserId={actor.userId}
          canCreate={(project.memberRole ?? 0) >= EUserRole.MEMBER}
          isAdmin={project.memberRole === EUserRole.ADMIN}
          basePath={linkto.projectViews(workspaceSlug, project.id)}
          // A new view starts with the filters the user currently has on the work items page.
          initialFilters={current.filters}
        />
      </PageBody>
    </>
  )
}
