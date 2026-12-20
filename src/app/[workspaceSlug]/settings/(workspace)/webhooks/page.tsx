import { getTranslations } from 'next-intl/server'
import { Webhooks } from '@/components/workspace/settings/integrations'
import { titledMetadata } from '@/lib/metadata'
import { loadWebhooks, loadWorkspaceSettings } from '@/server/web/context'
import { EUserRole } from '@/types/permission/schema'

export async function generateMetadata({ params }: PageProps<'/[workspaceSlug]/settings/webhooks'>) {
  const { workspaceSlug } = await params
  const [{ general }, t] = await Promise.all([
    loadWorkspaceSettings(workspaceSlug, EUserRole.ADMIN),
    getTranslations('integrations')
  ])
  return titledMetadata(t('webhooks.title'), general.name)
}

export default async function WebhooksPage({ params }: PageProps<'/[workspaceSlug]/settings/webhooks'>) {
  const { workspaceSlug } = await params
  await loadWorkspaceSettings(workspaceSlug, EUserRole.ADMIN)
  return <Webhooks slug={workspaceSlug} webhooks={await loadWebhooks(workspaceSlug)} />
}
