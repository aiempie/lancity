import { WorkspaceNotificationSettings } from '@/components/workspace/settings/notification-channels'
import { loadWorkspaceSlack } from '@/server/web/context'

/** `/:workspaceSlug/settings/notifications`: the workspace's Slack bot token, for workspace admins. */
export default async function WorkspaceNotificationsPage({ params }: PageProps<'/[workspaceSlug]/settings'>) {
  const { workspaceSlug } = await params
  return <WorkspaceNotificationSettings slug={workspaceSlug} slack={await loadWorkspaceSlack(workspaceSlug)} />
}
