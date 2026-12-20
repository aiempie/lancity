import { getTranslations } from 'next-intl/server'
import { PageList } from '@/components/page/page-list'
import { PageBody, PageHeader } from '@/components/workspace/page-header'
import { ProjectLogo } from '@/components/workspace/logos'
import { linkto } from '@/data/linkto'
import { titledMetadata } from '@/lib/metadata'
import { loadJoinedProject, loadProjectOptions, loadProjectPages } from '@/server/web/context'
import { firstParam } from '@/types/common/schema'
import type { PageTab } from '@/types/content/schema'
import { EUserRole } from '@/types/permission/schema'

export async function generateMetadata({ params }: PageProps<'/[workspaceSlug]/projects/[projectId]/pages'>) {
  const { workspaceSlug, projectId } = await params
  const [{ project }, t] = await Promise.all([loadJoinedProject(workspaceSlug, projectId), getTranslations('shell')])
  return titledMetadata(t('pages'), project.name)
}

export default async function PagesPage({
  params,
  searchParams
}: PageProps<'/[workspaceSlug]/projects/[projectId]/pages'>) {
  const [{ workspaceSlug, projectId }, query] = await Promise.all([params, searchParams])
  const { project, actor } = await loadJoinedProject(workspaceSlug, projectId)
  const type = firstParam(query.type)
  const tab: PageTab = type === 'private' || type === 'archived' ? type : 'public'
  const [pages, options, t] = await Promise.all([
    loadProjectPages(workspaceSlug, project.id),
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
          { label: t('pages') }
        ]}
      />
      <PageBody>
        <PageList
          slug={workspaceSlug}
          projectId={project.id}
          tab={tab}
          pages={pages}
          members={options.members}
          userId={actor.userId}
          role={project.memberRole ?? EUserRole.GUEST}
        />
      </PageBody>
    </>
  )
}
