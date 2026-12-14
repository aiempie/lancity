import { Webhooks } from '@/components/workspace/settings/integrations'
import { loadWebhooks, loadWorkspaceSettings } from '@/server/web/context'
import { EUserRole } from '@/types/permission/schema'

export default async function WebhooksPage({ params }: PageProps<'/[workspaceSlug]/settings/webhooks'>) {
  const { workspaceSlug } = await params
  await loadWorkspaceSettings(workspaceSlug, EUserRole.ADMIN)
  return <Webhooks slug={workspaceSlug} webhooks={await loadWebhooks(workspaceSlug)} />
}
