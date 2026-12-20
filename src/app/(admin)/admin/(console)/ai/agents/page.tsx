import { getTranslations } from 'next-intl/server'
import { AdminAiAgents } from '@/components/admin/ai/agents'
import { AdminPage } from '@/components/admin/admin-page'
import { loadAdminAiAgents } from '@/server/web/context'
import { pageMetadata } from '@/lib/metadata'

export const generateMetadata = () => pageMetadata('ai.agents.title')

/** `/admin/ai/agents`: agents and their models. */
export default async function AdminAiAgentsPage() {
  const [agents, t] = await Promise.all([loadAdminAiAgents(), getTranslations()])
  return (
    <AdminPage
      crumbs={[{ label: t('admin.aiNav.agents') }]}
      title={t('ai.agents.title')}
      description={t('ai.agents.description')}
    >
      <AdminAiAgents agents={agents} />
    </AdminPage>
  )
}
