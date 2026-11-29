import { Suspense } from 'react'
import { getTranslations } from 'next-intl/server'
import { SettingsNav } from '@/components/project/settings/settings-nav'
import { PageHeader } from '@/components/workspace/page-header'
import { ProjectLogo } from '@/components/workspace/logos'
import { linkto } from '@/data/linkto'
import { loadJoinedProject } from '@/server/web/context'

async function ProjectSettingsShell({
  params,
  children
}: LayoutProps<'/[workspaceSlug]/settings/projects/[projectId]'>) {
  const { workspaceSlug, projectId } = await params
  const [{ project }, t] = await Promise.all([loadJoinedProject(workspaceSlug, projectId), getTranslations('shell')])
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
          { label: t('settings') }
        ]}
      />
      <div className='flex flex-1 flex-col gap-6 p-4 md:flex-row md:p-6'>
        <SettingsNav slug={workspaceSlug} projectId={project.id} />
        <div className='min-w-0 flex-1 md:max-w-3xl'>{children}</div>
      </div>
    </>
  )
}

export default function ProjectSettingsLayout(props: LayoutProps<'/[workspaceSlug]/settings/projects/[projectId]'>) {
  return (
    <Suspense>
      <ProjectSettingsShell {...props} />
    </Suspense>
  )
}
