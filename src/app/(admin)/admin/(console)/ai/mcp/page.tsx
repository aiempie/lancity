import { getTranslations } from 'next-intl/server'
import { AdminPage } from '@/components/admin/admin-page'
import { AdminAiMcpServers } from '@/components/admin/ai/mcp'
import { loadAdminAiMcpServers } from '@/server/web/context'

/** `/admin/ai/mcp`: remote MCP servers agents can use. */
export default async function AdminAiMcpPage() {
  const [servers, t] = await Promise.all([loadAdminAiMcpServers(), getTranslations()])
  return (
    <AdminPage
      crumbs={[{ label: t('admin.aiNav.mcp') }]}
      title={t('ai.mcp.title')}
      description={t('ai.mcp.description')}
    >
      <AdminAiMcpServers servers={servers} />
    </AdminPage>
  )
}
