import { Suspense } from 'react'
import { Webhooks } from '@/components/workspace/settings/integrations'
import { loadWebhooks, loadWorkspaceSettings } from '@/server/web/context'

async function WebhooksContent({ params }: PageProps<'/[workspaceSlug]/settings/webhooks'>) {
  const { workspaceSlug } = await params
  await loadWorkspaceSettings(workspaceSlug, 20)
  return <Webhooks slug={workspaceSlug} webhooks={await loadWebhooks(workspaceSlug)} />
}

export default function WebhooksPage(props: PageProps<'/[workspaceSlug]/settings/webhooks'>) {
  return (
    <Suspense>
      <WebhooksContent {...props} />
    </Suspense>
  )
}
