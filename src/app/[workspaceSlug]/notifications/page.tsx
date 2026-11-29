import { Suspense } from 'react'
import { getTranslations } from 'next-intl/server'
import { NotificationInbox } from '@/components/notification/notification-inbox'
import { PageHeader } from '@/components/workspace/page-header'
import { loadNotifications, loadUnreadNotificationCounts, loadWorkspace } from '@/server/web/context'
import { firstParam } from '@/types/common/schema'
import { NOTIFICATION_TYPES, type NotificationFilters, type NotificationType } from '@/types/issue/view-schema'

/** Inbox filters from the query string; unknown values are ignored. */
function parseFilters(query: Record<string, string | string[] | undefined>): NotificationFilters {
  const flag = (key: string) => firstParam(query[key]) === '1'
  const archived = flag('archived')
  return {
    tab: firstParam(query.tab) === 'mentions' ? 'mentions' : 'all',
    type: (firstParam(query.type) ?? '')
      .split(',')
      .filter((value): value is NotificationType => (NOTIFICATION_TYPES as readonly string[]).includes(value)),
    unread: flag('unread'),
    archived,
    snoozed: !archived && flag('snoozed')
  }
}

async function NotificationsContent({ params, searchParams }: PageProps<'/[workspaceSlug]/notifications'>) {
  const [{ workspaceSlug }, query] = await Promise.all([params, searchParams])
  await loadWorkspace(workspaceSlug)
  const filters = parseFilters(query)
  const [items, unread, t] = await Promise.all([
    loadNotifications(workspaceSlug, filters),
    loadUnreadNotificationCounts(workspaceSlug),
    getTranslations('notification')
  ])
  return (
    <div className='flex h-svh min-h-0 flex-col'>
      <PageHeader crumbs={[{ label: t('title') }]} />
      <NotificationInbox slug={workspaceSlug} filters={filters} items={items} unread={unread} />
    </div>
  )
}

export default function NotificationsPage(props: PageProps<'/[workspaceSlug]/notifications'>) {
  return (
    <Suspense>
      <NotificationsContent {...props} />
    </Suspense>
  )
}
