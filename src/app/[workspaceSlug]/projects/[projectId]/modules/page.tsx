import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { ModuleList } from '@/components/module/module-list'
import { PageHeader } from '@/components/workspace/page-header'
import { ProjectLogo } from '@/components/workspace/logos'
import { linkto } from '@/data/linkto'
import { loadJoinedProject, loadProjectModules, loadProjectOptions } from '@/server/web/context'
import { firstParam } from '@/types/common/schema'

async function ModulesContent({ params, searchParams }: PageProps<'/[workspaceSlug]/projects/[projectId]/modules'>) {
  const [{ workspaceSlug, projectId }, query] = await Promise.all([params, searchParams])
  const { project } = await loadJoinedProject(workspaceSlug, projectId)
  // The section exists only when the project turned modules on, like Plane.
  if (!project.moduleView) notFound()
  const archived = firstParam(query.type) === 'archived'
  const [modules, options, t] = await Promise.all([
    loadProjectModules(workspaceSlug, project.id, archived),
    loadProjectOptions(workspaceSlug, project.id),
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
          { label: t('modules') }
        ]}
      />
      <ModuleList
        scope={{ slug: workspaceSlug, projectId: project.id }}
        modules={modules}
        members={options.members}
        archived={archived}
        canEdit={(project.memberRole ?? 0) >= 15}
      />
    </>
  )
}

export default function ModulesPage(props: PageProps<'/[workspaceSlug]/projects/[projectId]/modules'>) {
  return (
    <Suspense>
      <ModulesContent {...props} />
    </Suspense>
  )
}
