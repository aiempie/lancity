import { getTranslations } from 'next-intl/server'
import { AdminAiProviderModels } from '@/components/admin/ai/provider-models'
import { AdminPage } from '@/components/admin/admin-page'
import { linkto } from '@/data/linkto'
import { titledMetadata } from '@/lib/metadata'
import { loadAdminAiProvider } from '@/server/web/context'
import { AI_PROVIDER_LABELS } from '@/types/ai/schema'

export async function generateMetadata({ params }: { params: Promise<{ providerId: string }> }) {
  const { providerId } = await params
  const { provider } = await loadAdminAiProvider(providerId)
  return titledMetadata(provider.name)
}

/** `/admin/ai/providers/:providerId`: the provider's models and prices. */
export default async function AdminAiProviderPage({ params }: { params: Promise<{ providerId: string }> }) {
  const { providerId } = await params
  const [{ provider, models }, t] = await Promise.all([loadAdminAiProvider(providerId), getTranslations()])
  return (
    <AdminPage
      crumbs={[{ label: t('admin.aiNav.providers'), href: linkto.adminAi('providers') }, { label: provider.name }]}
      title={provider.name}
      description={t('ai.models.description', { type: AI_PROVIDER_LABELS[provider.type] })}
    >
      <AdminAiProviderModels provider={provider} models={models} />
    </AdminPage>
  )
}
