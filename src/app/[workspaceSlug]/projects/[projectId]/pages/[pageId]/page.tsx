import { ArchiveIcon, LockSimpleIcon } from '@phosphor-icons/react/ssr'
import { getTranslations } from 'next-intl/server'
import { PageEditor } from '@/components/page/page-editor'
import { PageMenu } from '@/components/page/page-menu'
import { pagePermissions } from '@/lib/page/permissions'
import { PageBody, PageHeader } from '@/components/workspace/page-header'
import { ProjectLogo } from '@/components/workspace/logos'
import { linkto } from '@/data/linkto'
import { titledMetadata } from '@/lib/metadata'
import { firstParam, idParamSchema } from '@/types/common/schema'
import {
  loadCurrentUser,
  loadLinkablePages,
  loadPage,
  loadPageBacklinks,
  loadPageMetadata,
  loadProjectOptions
} from '@/server/web/context'
import { EUserRole } from '@/types/permission/schema'

export async function generateMetadata({ params }: PageProps<'/[workspaceSlug]/projects/[projectId]/pages/[pageId]'>) {
  const { workspaceSlug, projectId, pageId } = await params
  const [{ projectName, pageName }, t] = await Promise.all([
    loadPageMetadata(workspaceSlug, projectId, pageId),
    getTranslations('page')
  ])
  return titledMetadata(pageName || t('untitled'), projectName)
}

export default async function ProjectPagePage({
  params,
  searchParams
}: PageProps<'/[workspaceSlug]/projects/[projectId]/pages/[pageId]'>) {
  const [{ workspaceSlug, projectId, pageId }, query] = await Promise.all([params, searchParams])
  const { project, actor, page } = await loadPage(workspaceSlug, projectId, pageId)
  const [options, me, t, tp, linkable, backlinks] = await Promise.all([
    loadProjectOptions(workspaceSlug, project.id),
    loadCurrentUser(),
    getTranslations('shell'),
    getTranslations('page'),
    loadLinkablePages(workspaceSlug, project.id),
    loadPageBacklinks(workspaceSlug, project.id, page.id)
  ])
  const role = project.memberRole ?? EUserRole.GUEST
  const { canEdit } = pagePermissions(page, actor.userId, role)
  // `?from=`: the page whose link was clicked to come here, if the user may still see it.
  const fromId = idParamSchema.safeParse(firstParam(query.from))
  const from =
    fromId.success && fromId.data !== page.id ? (linkable.find(item => item.id === fromId.data) ?? null) : null
  // Parents of a sub page, nearest last, among the pages the user may see (a guard stops on corrupt loops).
  const ancestors: typeof linkable = []
  for (let id = page.parentId, seen = new Set<number>(); id !== null && !seen.has(id);) {
    seen.add(id)
    const parent = linkable.find(item => item.id === id)
    if (!parent) break
    ancestors.unshift(parent)
    id = parent.parentId
  }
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
          ...ancestors.map(parent => ({
            label: parent.name || tp('untitled'),
            href: linkto.projectPage(workspaceSlug, project.id, parent.id)
          })),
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
            aiOptions={{ members: options.members, labels: options.labels }}
          />
        }
      />
      <PageBody>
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
          page={page}
          editable={canEdit}
          initialEditing={firstParam(query.edit) === '1'}
          canCreatePages={role >= EUserRole.MEMBER && !page.archivedAt}
          user={{ id: actor.userId, name: me.display_name }}
          members={options.members}
          states={options.states}
          pages={linkable}
          backlinks={backlinks}
          fromPageId={from?.id ?? null}
          back={{ from, parent: ancestors.at(-1) ?? null }}
        />
      </PageBody>
    </div>
  )
}
