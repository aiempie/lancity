import { Suspense } from 'react'
import { ArchiveIcon, LockSimpleIcon } from '@phosphor-icons/react/ssr'
import { getTranslations } from 'next-intl/server'
import { PageEditor } from '@/components/page/page-editor'
import { PageMenu } from '@/components/page/page-menu'
import { pagePermissions } from '@/lib/page/permissions'
import { PageHeader } from '@/components/workspace/page-header'
import { ProjectLogo } from '@/components/workspace/logos'
import { linkto } from '@/data/linkto'
import { loadCurrentUser, loadPage, loadProjectIssues, loadProjectOptions } from '@/server/web/context'

async function PageContent({ params }: PageProps<'/[workspaceSlug]/projects/[projectId]/pages/[pageId]'>) {
  const { workspaceSlug, projectId, pageId } = await params
  const { project, actor, page } = await loadPage(workspaceSlug, projectId, pageId)
  const [options, issues, me, t, tp] = await Promise.all([
    loadProjectOptions(workspaceSlug, project.id),
    loadProjectIssues(workspaceSlug, project.id),
    loadCurrentUser(),
    getTranslations('shell'),
    getTranslations('page')
  ])
  const role = project.memberRole ?? 5
  const { canEdit } = pagePermissions(page, actor.userId, role)
  return (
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
          { label: t('pages'), href: linkto.projectPages(workspaceSlug, project.id) },
          { label: page.name || tp('untitled') }
        ]}
        actions={
          <PageMenu
            slug={workspaceSlug}
            projectId={project.id}
            page={page}
            userId={actor.userId}
            role={role}
            afterDelete={linkto.projectPagesTab(workspaceSlug, project.id, 'archived')}
          />
        }
      />
      {(page.archivedAt || page.isLocked) && (
        <p className='flex items-center justify-center gap-2 border-b bg-muted/50 px-4 py-1.5 text-sm text-muted-foreground'>
          {page.archivedAt ? <ArchiveIcon /> : <LockSimpleIcon />}
          {page.archivedAt ? tp('archivedBanner') : tp('lockedBanner')}
        </p>
      )}
      <PageEditor
        key={page.id}
        slug={workspaceSlug}
        projectId={project.id}
        projectIdentifier={project.identifier}
        pageId={page.id}
        editable={canEdit}
        user={{ id: actor.userId, name: me.display_name }}
        members={options.members}
        states={options.states}
        issues={issues}
      />
    </div>
  )
}

export default function ProjectPagePage(props: PageProps<'/[workspaceSlug]/projects/[projectId]/pages/[pageId]'>) {
  return (
    <Suspense>
      <PageContent {...props} />
    </Suspense>
  )
}
