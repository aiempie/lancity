import { getTranslations } from 'next-intl/server'
import { ProjectList } from '@/components/project/project-list'
import { PageBody, PageHeader } from '@/components/workspace/page-header'
import { linkto } from '@/data/linkto'
import { loadProjectCards, loadWorkspace } from '@/server/web/context'
import { EUserRole } from '@/types/permission/schema'

/** Body of `/:slug/projects` and `/:slug/projects/archives`. */
export async function ProjectsPageContent({ slug, archived = false }: { slug: string; archived?: boolean }) {
  const [{ role }, projects, t] = await Promise.all([
    loadWorkspace(slug),
    loadProjectCards(slug, archived),
    getTranslations('project')
  ])
  return (
    <>
      <PageHeader
        crumbs={
          archived
            ? [{ label: t('title'), href: linkto.workspaceProjects(slug) }, { label: t('archives') }]
            : [{ label: t('title') }]
        }
      />
      <PageBody>
        <ProjectList slug={slug} projects={projects} canCreate={role >= EUserRole.MEMBER} archived={archived} />
      </PageBody>
    </>
  )
}
