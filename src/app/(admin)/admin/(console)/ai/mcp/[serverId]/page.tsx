import { getTranslations } from 'next-intl/server'
import { AdminPage } from '@/components/admin/admin-page'
import { AdminAiMcpServerForm } from '@/components/admin/ai/mcp'
import { linkto } from '@/data/linkto'
import { loadAdminAiMcpServer } from '@/server/web/context'

/** `/admin/ai/mcp/:serverId` (`new` to create): one MCP server's connection, fields, defaults and tools. */
export default async function AdminAiMcpServerPage({ params }: { params: Promise<{ serverId: string }> }) {
  const { serverId } = await params
  const [data, t] = await Promise.all([loadAdminAiMcpServer(serverId), getTranslations()])
  const title = data?.server.name ?? t('ai.mcp.addTitle')
  return (
    <AdminPage
      crumbs={[{ label: t('admin.aiNav.mcp'), href: linkto.adminAi('mcp') }, { label: title }]}
      title={title}
      description={t('ai.mcp.formDescription')}
    >
      <AdminAiMcpServerForm
        key={data?.server.id ?? 'new'}
        server={data?.server ?? null}
        defaults={data?.defaults ?? null}
      />
    </AdminPage>
  )
}
