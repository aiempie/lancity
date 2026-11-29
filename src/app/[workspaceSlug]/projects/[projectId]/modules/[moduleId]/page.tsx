import { Suspense } from 'react'
import { getTranslations } from 'next-intl/server'
import { ModuleSummary } from '@/components/module/module-list'
import { IssuePeek } from '@/components/issue/issue-peek'
import { IssueViewProvider } from '@/components/issue/view-context'
import { IssueLayoutView, IssueViewControls } from '@/components/issue/view-controls'
import { PageHeader } from '@/components/workspace/page-header'
import { ProjectLogo } from '@/components/workspace/logos'
import { linkto } from '@/data/linkto'
import {
  loadModule,
  loadModuleView,
  loadIssueDetail,
  loadProjectCycles,
  loadProjectModules,
  loadProjectEstimates,
  loadProjectIssues,
  loadProjectOptions
} from '@/server/web/context'
import { firstParam, idParamSchema } from '@/types/common/schema'

/** A module: the project's issue layouts limited to the module's work items, with the module's own display settings. */
async function ModuleContent({
  params,
  searchParams
}: PageProps<'/[workspaceSlug]/projects/[projectId]/modules/[moduleId]'>) {
  const [{ workspaceSlug, projectId, moduleId }, query] = await Promise.all([params, searchParams])
  const { project, actor, module } = await loadModule(workspaceSlug, projectId, moduleId)
  const peekId = idParamSchema.safeParse(firstParam(query.peekId))
  const [options, issues, estimates, cycles, modules, settings, t, peek] = await Promise.all([
    loadProjectOptions(workspaceSlug, project.id),
    loadProjectIssues(workspaceSlug, project.id),
    loadProjectEstimates(workspaceSlug, project.id, project.estimateId),
    project.cycleView ? loadProjectCycles(workspaceSlug, project.id) : undefined,
    project.moduleView ? loadProjectModules(workspaceSlug, project.id) : undefined,
    loadModuleView(workspaceSlug, project.id, module.id),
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
          actions={<IssueViewControls />}
        />
        <ModuleSummary module={module} />
        <IssueLayoutView />
      </div>
      <IssuePeek data={peek} />
    </IssueViewProvider>
  )
}

export default function ModulePage(props: PageProps<'/[workspaceSlug]/projects/[projectId]/modules/[moduleId]'>) {
  return (
    <Suspense>
      <ModuleContent {...props} />
    </Suspense>
  )
}
