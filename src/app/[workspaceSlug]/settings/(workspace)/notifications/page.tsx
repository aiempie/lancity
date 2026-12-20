import { getTranslations } from 'next-intl/server'
import { WorkspaceNotificationSettings } from '@/components/workspace/settings/notification-channels'
import { titledMetadata } from '@/lib/metadata'
import { loadWorkspace, loadWorkspaceSlack } from '@/server/web/context'

/** `/:workspaceSlug/settings/notifications`: the workspace's Slack bot token, for workspace admins. */
export async function generateMetadata({ params }: PageProps<'/[workspaceSlug]/settings/notifications'>) {
  const { workspaceSlug } = await params
  const [{ workspace }, t] = await Promise.all([
    loadWorkspace(workspaceSlug),
    getTranslations('workspaceNotifications')
  ])
  return titledMetadata(t('title'), workspace.name)
}
export default async function WorkspaceNotificationsPage({ params }: PageProps<'/[workspaceSlug]/settings'>) {
  const { workspaceSlug } = await params
  return <WorkspaceNotificationSettings slug={workspaceSlug} slack={await loadWorkspaceSlack(workspaceSlug)} />
}
