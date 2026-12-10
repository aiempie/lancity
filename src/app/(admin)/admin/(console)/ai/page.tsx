import { getTranslations } from 'next-intl/server'
import { AdminAiForm } from '@/components/admin/admin-ai-form'
import { AdminPage } from '@/components/admin/admin-page'
import { loadAdminAiSettings } from '@/server/web/context'

/** `/admin/ai`: LLM provider, model and API key. */
export default async function AdminAiPage() {
  const [settings, t] = await Promise.all([loadAdminAiSettings(), getTranslations('admin')])
  return (
    <AdminPage crumbs={[{ label: t('nav.ai') }]} title={t('ai.title')} description={t('ai.description')}>
      <AdminAiForm settings={settings} />
    </AdminPage>
  )
}
