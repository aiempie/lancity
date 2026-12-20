import { getTranslations } from 'next-intl/server'
import { AdminPage } from '@/components/admin/admin-page'
import { AdminAiMcpPresets, AdminAiMcpServers, AdminCustomMcpSwitch } from '@/components/admin/ai/mcp'
import { loadAdminAiMcpServers } from '@/server/web/context'
import { pageMetadata } from '@/lib/metadata'

export const generateMetadata = () => pageMetadata('ai.mcp.title')

/** `/admin/ai/mcp`: remote MCP servers agents can use. */
export default async function AdminAiMcpPage() {
  const [{ servers, customEnabled }, t] = await Promise.all([loadAdminAiMcpServers(), getTranslations()])
  return (
    <AdminPage
      crumbs={[{ label: t('admin.aiNav.mcp') }]}
      title={t('ai.mcp.title')}
      description={t('ai.mcp.description')}
    >
      <div className='space-y-10'>
        <AdminAiMcpServers servers={servers} />
        <AdminAiMcpPresets />
        <AdminCustomMcpSwitch enabled={customEnabled} />
      </div>
    </AdminPage>
  )
}
