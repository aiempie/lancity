import { getTranslations } from 'next-intl/server'
import { ModuleSummary } from '@/components/module/module-list'
import { ModuleSidebar } from '@/components/module/module-sidebar'
import { PlanningSidebarToggle } from '@/components/planning/sidebar'
import { IssuePeek } from '@/components/issue/issue-peek'
import { IssueViewProvider } from '@/components/issue/view-context'
import { IssueLayoutView, IssueViewControls } from '@/components/issue/view-controls'
import { PageBody, PageHeader } from '@/components/workspace/page-header'
import { ProjectLogo } from '@/components/workspace/logos'
import { linkto } from '@/data/linkto'
import { titledMetadata } from '@/lib/metadata'
import {
  loadModule,
  loadModuleDetail,
  loadModuleView,
  loadIssueDetail,
  loadProjectCycles,
  loadProjectModules,
  loadProjectEstimates,
  loadPlanningIssues,
  loadProjectOptions
} from '@/server/web/context'
import { firstParam, idParamSchema } from '@/types/common/schema'
import { EUserRole } from '@/types/permission/schema'

export async function generateMetadata({
  params
}: PageProps<'/[workspaceSlug]/projects/[projectId]/modules/[moduleId]'>) {
  const { workspaceSlug, projectId, moduleId } = await params
  const { project, module } = await loadModule(workspaceSlug, projectId, moduleId)
  return titledMetadata(module.name, project.name)
}

/** A module: the project's issue layouts limited to the module's work items, with the module's own display settings. */
export default async function ModulePage({
  params,
  searchParams
}: PageProps<'/[workspaceSlug]/projects/[projectId]/modules/[moduleId]'>) {
  const [{ workspaceSlug, projectId, moduleId }, query] = await Promise.all([params, searchParams])
  const { project, actor, module } = await loadModule(workspaceSlug, projectId, moduleId)
  const peekId = idParamSchema.safeParse(firstParam(query.peekId))
  const [options, issues, estimates, cycles, modules, settings, t, peek, detail] = await Promise.all([
    loadProjectOptions(workspaceSlug, project.id),
    loadPlanningIssues(workspaceSlug, project.id, 'module', module.id),
    loadProjectEstimates(workspaceSlug, project.id, project.estimateId),
    project.cycleView ? loadProjectCycles(workspaceSlug, project.id) : undefined,
    project.moduleView ? loadProjectModules(workspaceSlug, project.id) : undefined,
    loadModuleView(workspaceSlug, project.id, module.id),
    getTranslations('shell'),
    peekId.success ? loadIssueDetail(workspaceSlug, project.id, peekId.data) : null,
    loadModuleDetail(workspaceSlug, project.id, module.id)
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
      moduleId={module.id}
      basePath={linkto.projectModule(workspaceSlug, project.id, module.id)}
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
            { label: t('modules'), href: linkto.projectModules(workspaceSlug, project.id) },
            { label: module.name }
          ]}
          actions={
            <>
              <IssueViewControls />
              <PlanningSidebarToggle kind='module' />
            </>
          }
        />
        <PageBody className='relative flex-row'>
          <div className='flex min-h-0 min-w-0 flex-1 flex-col'>
            <ModuleSummary module={module} />
            <IssueLayoutView />
          </div>
          <ModuleSidebar module={module} analytics={detail.analytics} links={detail.links} />
        </PageBody>
      </div>
      <IssuePeek data={peek} />
    </IssueViewProvider>
  )
}
