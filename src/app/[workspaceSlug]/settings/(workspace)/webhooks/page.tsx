import { Webhooks } from '@/components/workspace/settings/integrations'
import { loadWebhooks, loadWorkspaceSettings } from '@/server/web/context'

export default async function WebhooksPage({ params }: PageProps<'/[workspaceSlug]/settings/webhooks'>) {
  const { workspaceSlug } = await params
  await loadWorkspaceSettings(workspaceSlug, 20)
  return <Webhooks slug={workspaceSlug} webhooks={await loadWebhooks(workspaceSlug)} />
}
