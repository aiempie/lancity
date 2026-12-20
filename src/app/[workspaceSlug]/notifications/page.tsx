import { getTranslations } from 'next-intl/server'
import { NotificationInbox } from '@/components/notification/notification-inbox'
import { PageBody, PageHeader } from '@/components/workspace/page-header'
import { titledMetadata } from '@/lib/metadata'
import { loadNotifications, loadUnreadNotificationCounts, loadWorkspace } from '@/server/web/context'
import { firstParam, idParamSchema } from '@/types/common/schema'
import { NOTIFICATION_TYPES, type NotificationFilters, type NotificationType } from '@/types/issue/view-schema'

export async function generateMetadata({ params }: PageProps<'/[workspaceSlug]/notifications'>) {
  const { workspaceSlug } = await params
  const [{ workspace }, t] = await Promise.all([loadWorkspace(workspaceSlug), getTranslations('notification')])
  return titledMetadata(t('title'), workspace.name)
}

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

export default async function NotificationsPage({ params, searchParams }: PageProps<'/[workspaceSlug]/notifications'>) {
  const [{ workspaceSlug }, query] = await Promise.all([params, searchParams])
  await loadWorkspace(workspaceSlug)
  const filters = parseFilters(query)
  const [results, unread, t] = await Promise.all([
    loadNotifications(workspaceSlug, filters, idParamSchema.catch(1).parse(firstParam(query.page))),
    loadUnreadNotificationCounts(workspaceSlug),
    getTranslations('notification')
  ])
  return (
    <div className='flex h-svh min-h-0 flex-col'>
      <PageHeader crumbs={[{ label: t('title') }]} />
      <PageBody>
        <NotificationInbox slug={workspaceSlug} filters={filters} results={results} unread={unread} />
      </PageBody>
    </div>
  )
}
