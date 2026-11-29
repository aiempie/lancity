import { getTranslations } from 'next-intl/server'
import { ProjectList } from '@/components/project/project-list'
import { Skeleton } from '@/components/ui/skeleton'
import { PageHeader } from '@/components/workspace/page-header'
import { linkto } from '@/data/linkto'
import { loadProjectCards, loadWorkspace } from '@/server/web/context'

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
      <ProjectList slug={slug} projects={projects} canCreate={role >= 15} archived={archived} />
    </>
  )
}

export function ProjectsSkeleton() {
  return (
    <div className='grid gap-4 p-6 sm:grid-cols-2 xl:grid-cols-3'>
      {[0, 1, 2].map(key => (
        <Skeleton key={key} className='h-44' />
      ))}
    </div>
  )
}
