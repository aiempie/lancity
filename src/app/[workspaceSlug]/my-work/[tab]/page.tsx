import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { MyWorkScreen } from '@/components/my-work/my-work-screen'
import { PageBody, PageHeader } from '@/components/workspace/page-header'
import { dayIn } from '@/lib/issue/my-work'
import {
  loadCurrentUser,
  loadMyWorkActivity,
  loadProjects,
  loadWorkspace,
  loadWorkspaceIssues,
  loadWorkspaceMemberRows,
  loadWorkspaceStates
} from '@/server/web/context'
import { EUserRole } from '@/types/permission/schema'
import { MY_WORK_TABS, type MyWorkTab } from '@/types/workspace/schema'

/**
 * "Your work" page: a summary of the work items assigned to and created by the user, the assigned, created and
 * subscribed lists, and the user's activity. Guests do not have access to the activity tab.
 */
export default async function MyWorkPage({ params }: PageProps<'/[workspaceSlug]/my-work/[tab]'>) {
  const { workspaceSlug, tab } = await params
  if (!(MY_WORK_TABS as readonly string[]).includes(tab)) notFound()
  const { actor, role } = await loadWorkspace(workspaceSlug)
  const canSeeActivity = role >= EUserRole.MEMBER
  if (tab === 'activity' && !canSeeActivity) notFound()
  const me = String(actor.userId)
  const [user, memberRows, assigned, created, subscribed, projects, states, activity, t] = await Promise.all([
    loadCurrentUser(),
    loadWorkspaceMemberRows(workspaceSlug),
    loadWorkspaceIssues(workspaceSlug, { assignees: me }),
    loadWorkspaceIssues(workspaceSlug, { created_by: me }),
    loadWorkspaceIssues(workspaceSlug, { subscriber: me }),
    loadProjects(workspaceSlug),
    loadWorkspaceStates(workspaceSlug),
    tab === 'activity' ? loadMyWorkActivity(workspaceSlug) : null,
    getTranslations('myWork')
  ])
  const timeZone = user.user_timezone || 'UTC'
  const now = new Date()
  return (
    <div className='flex h-svh min-h-0 flex-col'>
      <PageHeader crumbs={[{ label: t('title') }]} />
      <PageBody>
        <MyWorkScreen
          slug={workspaceSlug}
          tab={tab as MyWorkTab}
          userId={actor.userId}
          now={now.toISOString()}
          today={dayIn(now, timeZone)}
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
          assigned={assigned}
          created={created}
          subscribed={subscribed}
          activity={activity}
          projects={projects.map(project => ({ id: project.id, identifier: project.identifier, name: project.name }))}
          states={states}
          members={memberRows.map(row => ({ id: row.memberId, name: row.name, email: row.email, image: row.image }))}
        />
      </PageBody>
    </div>
  )
}
