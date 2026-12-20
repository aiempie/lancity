import { getTranslations } from 'next-intl/server'
import { AdminAiProviders } from '@/components/admin/ai/providers'
import { AdminPage } from '@/components/admin/admin-page'
import { loadAdminAiProviders } from '@/server/web/context'
import { pageMetadata } from '@/lib/metadata'

export const generateMetadata = () => pageMetadata('ai.providers.title')

/** `/admin/ai/providers`: AI provider accounts. */
export default async function AdminAiProvidersPage() {
  const [providers, t] = await Promise.all([loadAdminAiProviders(), getTranslations()])
  return (
    <AdminPage
      crumbs={[{ label: t('admin.aiNav.providers') }]}
      title={t('ai.providers.title')}
      description={t('ai.providers.description')}
    >
      <AdminAiProviders providers={providers} />
    </AdminPage>
  )
}
