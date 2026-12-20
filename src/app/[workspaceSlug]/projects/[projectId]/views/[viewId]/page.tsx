import { getTranslations } from 'next-intl/server'
import { SavedViewHeader } from '@/components/view/saved-views'
import { IssuePeek } from '@/components/issue/issue-peek'
import { IssueViewProvider } from '@/components/issue/view-context'
import { IssueLayoutView, IssueViewControls } from '@/components/issue/view-controls'
import { PageBody, PageHeader } from '@/components/workspace/page-header'
import { ProjectLogo } from '@/components/workspace/logos'
import { linkto } from '@/data/linkto'
import { titledMetadata } from '@/lib/metadata'
import {
  loadIssueDetail,
  loadProjectCycles,
  loadProjectModules,
  loadProjectEstimates,
  loadProjectIssues,
  loadProjectOptions,
  loadProjectView
} from '@/server/web/context'
import { firstParam, idParamSchema } from '@/types/common/schema'
import { EUserRole } from '@/types/permission/schema'

export async function generateMetadata({ params }: PageProps<'/[workspaceSlug]/projects/[projectId]/views/[viewId]'>) {
  const { workspaceSlug, projectId, viewId } = await params
  const { project, view } = await loadProjectView(workspaceSlug, projectId, viewId)
  return titledMetadata(view.name, project.name)
}

/** A saved view: the project's issue layouts with the view's filters and display settings. */
export default async function ViewPage({
  params,
  searchParams
}: PageProps<'/[workspaceSlug]/projects/[projectId]/views/[viewId]'>) {
  const [{ workspaceSlug, projectId, viewId }, query] = await Promise.all([params, searchParams])
  const { project, actor, view, settings } = await loadProjectView(workspaceSlug, projectId, viewId)
  const isOwner = view.ownedById === actor.userId
  const peekId = idParamSchema.safeParse(firstParam(query.peekId))
  const [options, issues, estimates, cycles, modules, t, peek] = await Promise.all([
    loadProjectOptions(workspaceSlug, project.id),
    loadProjectIssues(workspaceSlug, project.id),
    loadProjectEstimates(workspaceSlug, project.id, project.estimateId),
    project.cycleView ? loadProjectCycles(workspaceSlug, project.id) : undefined,
    project.moduleView ? loadProjectModules(workspaceSlug, project.id) : undefined,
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
      canEdit={(project.memberRole ?? 0) >= EUserRole.MEMBER}
      isAdmin={project.memberRole === EUserRole.ADMIN}
      savedView={{ id: view.id, canSave: isOwner && !view.isLocked }}
      basePath={`${linkto.projectViews(workspaceSlug, project.id)}/${view.id}`}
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
            { label: t('views'), href: linkto.projectViews(workspaceSlug, project.id) },
            { label: view.name }
          ]}
          actions={<IssueViewControls />}
        />
        <PageBody>
          <SavedViewHeader
            scope={{ slug: workspaceSlug, projectId: project.id }}
            view={view}
            isOwner={isOwner}
            basePath={linkto.projectViews(workspaceSlug, project.id)}
            listHref={linkto.projectViews(workspaceSlug, project.id)}
          />
          <IssueLayoutView />
        </PageBody>
      </div>
      <IssuePeek data={peek} />
    </IssueViewProvider>
  )
}
