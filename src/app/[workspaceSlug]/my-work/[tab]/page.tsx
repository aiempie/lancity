import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { MyWorkScreen } from '@/components/my-work/my-work-screen'
import { PageBody, PageHeader } from '@/components/workspace/page-header'
import { resolveTimeZone } from '@/data/i18n/config'
import { getDb } from '@/db/client'
import { dayIn } from '@/lib/issue/my-work'
import { titledMetadata } from '@/lib/metadata'
import { getMyWorkCounts, getMyWorkOverview, myWorkIssueFilters } from '@/server/view/my-work'
import {
  loadCurrentUser,
  loadMyWorkActivity,
  loadSidebarProjects,
  loadWorkspace,
  loadWorkspaceIssues,
  loadWorkspaceMemberRows,
  loadWorkspaceStates
} from '@/server/web/context'
import { EUserRole } from '@/types/permission/schema'
import { firstParam, idParamSchema } from '@/types/common/schema'
import {
  MY_WORK_TABS,
  myWorkCompletionSchema,
  type MyWorkCompletionFilter,
  type MyWorkTab
} from '@/types/workspace/schema'

export async function generateMetadata({ params }: PageProps<'/[workspaceSlug]/my-work/[tab]'>) {
  const { workspaceSlug, tab } = await params
  if (!(MY_WORK_TABS as readonly string[]).includes(tab)) notFound()
  const [{ workspace }, t] = await Promise.all([loadWorkspace(workspaceSlug), getTranslations('myWork')])
  return titledMetadata(t('title'), workspace.name)
}

/**
 * "Your work" page: a summary of the work items assigned to and created by the user, the assigned, created and
 * subscribed lists, and the user's activity. Guests do not have access to the activity tab.
 */
export default async function MyWorkPage({ params, searchParams }: PageProps<'/[workspaceSlug]/my-work/[tab]'>) {
  const [{ workspaceSlug, tab }, query] = await Promise.all([params, searchParams])
  if (!(MY_WORK_TABS as readonly string[]).includes(tab)) notFound()
  const { actor, role, workspace } = await loadWorkspace(workspaceSlug)
  const canSeeActivity = role >= EUserRole.MEMBER
  if (tab === 'activity' && !canSeeActivity) notFound()
  const filters = myWorkIssueFilters(actor.userId)
  const listFilters = tab === 'assigned' || tab === 'created' || tab === 'subscribed' ? filters[tab] : null
  const db = getDb()
  const [user, memberRows, counts, issues, projects, states, activity, t] = await Promise.all([
    loadCurrentUser(),
    loadWorkspaceMemberRows(workspaceSlug),
    getMyWorkCounts(db, workspace.id, actor.userId),
    listFilters
      ? loadWorkspaceIssues(workspaceSlug, listFilters, idParamSchema.catch(1).parse(firstParam(query.page)))
      : null,
    listFilters ? loadSidebarProjects(workspaceSlug) : [],
    listFilters || tab === 'activity' ? loadWorkspaceStates(workspaceSlug) : [],
    tab === 'activity' ? loadMyWorkActivity(workspaceSlug) : null,
    getTranslations('myWork')
  ])
  const timeZone = resolveTimeZone(user.user_timezone || 'UTC')
  const now = new Date()
  const today = dayIn(now, timeZone)
  const selection = myWorkCompletionSchema.safeParse({
    range: firstParam(query.range),
    from: firstParam(query.from),
    to: firstParam(query.to)
  })
  const completion: MyWorkCompletionFilter =
    selection.success && (selection.data.range !== 'custom' || selection.data.to <= today)
      ? selection.data
      : { range: 'last3Months' }
  const overview =
    tab === 'summary' ? await getMyWorkOverview(db, workspace.id, actor.userId, today, timeZone, completion) : null
  return (
    <div className='flex h-svh min-h-0 flex-col'>
      <PageHeader crumbs={[{ label: t('title') }]} />
      <PageBody>
        <MyWorkScreen
          slug={workspaceSlug}
          tab={tab as MyWorkTab}
          userId={actor.userId}
          now={now.toISOString()}
          today={today}
          canSeeActivity={canSeeActivity}
          profile={{
            name: user.full_name || user.display_name,
            username: user.username ?? null,
            image: user.avatar_url ?? null,
            coverImage: user.cover_image_url ?? null,
            timeZone,
            role,
            joinedAt: memberRows.find(row => row.memberId === actor.userId)?.joinedAt ?? null
          }}
          counts={counts}
          issues={issues}
          overview={overview}
          activity={activity}
          projects={projects.map(project => ({ id: project.id, identifier: project.identifier, name: project.name }))}
          states={states}
          members={memberRows.map(row => ({ id: row.memberId, name: row.name, email: row.email, image: row.image }))}
        />
      </PageBody>
    </div>
  )
}
