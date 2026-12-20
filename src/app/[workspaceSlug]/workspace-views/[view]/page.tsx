import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { WorkspaceViews } from '@/components/view/workspace-views'
import { PageBody, PageHeader } from '@/components/workspace/page-header'
import { titledMetadata } from '@/lib/metadata'
import {
  loadSidebarProjects,
  loadWorkspace,
  loadWorkspaceIssues,
  loadWorkspaceMembers,
  loadWorkspaceStates,
  loadWorkspaceView,
  loadWorkspaceViews
} from '@/server/web/context'
import { firstParam, idParamSchema } from '@/types/common/schema'
import { WORKSPACE_DEFAULT_VIEWS, type WorkspaceDefaultView } from '@/types/issue/view-schema'

export async function generateMetadata({ params }: PageProps<'/[workspaceSlug]/workspace-views/[view]'>) {
  const { workspaceSlug, view: key } = await params
  const builtIn = (WORKSPACE_DEFAULT_VIEWS as readonly string[]).includes(key)
  const savedId = builtIn ? null : idParamSchema.safeParse(key)
  if (savedId && !savedId.success) notFound()
  const [{ workspace }, t, saved] = await Promise.all([
    loadWorkspace(workspaceSlug),
    getTranslations('view'),
    savedId?.success ? loadWorkspaceView(workspaceSlug, savedId.data) : null
  ])
  return titledMetadata(saved?.view.name ?? t('workspaceTitle'), workspace.name)
}

/** Query parameters for a set of stored filters: `priority=high,urgent`. */
function toParams(filters: Record<string, string[] | null>) {
  return Object.fromEntries(
    Object.entries(filters).flatMap(([key, values]) => (values?.length ? [[key, values.join(',')]] : []))
  )
}

export default async function WorkspaceViewsPage({
  params,
  searchParams
}: PageProps<'/[workspaceSlug]/workspace-views/[view]'>) {
  const [{ workspaceSlug, view: key }, query] = await Promise.all([params, searchParams])
  const { actor } = await loadWorkspace(workspaceSlug)
  const me = String(actor.userId)
  const builtIn = (WORKSPACE_DEFAULT_VIEWS as readonly string[]).includes(key) ? (key as WorkspaceDefaultView) : null
  const savedId = builtIn ? null : idParamSchema.safeParse(key)
  if (savedId && !savedId.success) notFound()
  const saved = savedId?.success ? await loadWorkspaceView(workspaceSlug, savedId.data) : null
  const filters: Record<string, string[] | null> = saved
    ? saved.filters
    : builtIn === 'assigned'
      ? { assignees: [me] }
      : builtIn === 'created'
        ? { created_by: [me] }
        : builtIn === 'subscribed'
          ? { subscriber: [me] }
          : {}
  const [savedViews, issues, projects, states, members, t] = await Promise.all([
    loadWorkspaceViews(workspaceSlug),
    loadWorkspaceIssues(workspaceSlug, toParams(filters), idParamSchema.catch(1).parse(firstParam(query.page))),
    loadSidebarProjects(workspaceSlug),
    loadWorkspaceStates(workspaceSlug),
    loadWorkspaceMembers(workspaceSlug),
    getTranslations('view')
  ])
  return (
    <div className='flex h-svh min-h-0 flex-col'>
      <PageHeader crumbs={[{ label: t('workspaceTitle') }]} />
      <PageBody>
        <WorkspaceViews
          slug={workspaceSlug}
          current={key}
          savedViews={savedViews}
          view={saved?.view ?? null}
          filters={filters}
          isOwner={saved?.view.ownedById === actor.userId}
          issues={issues}
          projects={projects.map(project => ({ id: project.id, identifier: project.identifier, name: project.name }))}
          states={states}
          members={members.map(row => ({
            id: row.memberId,
            name: row.member.display_name,
            email: row.member.email ?? '',
            image: row.member.avatar_url
          }))}
        />
      </PageBody>
    </div>
  )
}
