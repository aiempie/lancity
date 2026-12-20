import { getTranslations } from 'next-intl/server'
import { AdminPage } from '@/components/admin/admin-page'
import { AdminAiMcpServerForm } from '@/components/admin/ai/mcp'
import { linkto } from '@/data/linkto'
import { titledMetadata } from '@/lib/metadata'
import { loadAdminAiMcpServer } from '@/server/web/context'
import { AI_MCP_PRESET_IDS } from '@/types/ai/schema'

export async function generateMetadata({ params }: { params: Promise<{ serverId: string }> }) {
  const { serverId } = await params
  const [data, t] = await Promise.all([loadAdminAiMcpServer(serverId), getTranslations()])
  return titledMetadata(data?.server.name ?? t('ai.mcp.addTitle'))
}

/**
 * `/admin/ai/mcp/:serverId` (`new` to create, `?preset=github` to start from a preset): one MCP server's connection,
 * fields, defaults and tools.
 */
export default async function AdminAiMcpServerPage({
  params,
  searchParams
}: {
  params: Promise<{ serverId: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [{ serverId }, { preset }] = await Promise.all([params, searchParams])
  const presetId = AI_MCP_PRESET_IDS.find(id => id === preset) ?? null
  const [data, t] = await Promise.all([loadAdminAiMcpServer(serverId), getTranslations()])
  const title = data?.server.name ?? t('ai.mcp.addTitle')
  return (
    <AdminPage
      crumbs={[{ label: t('admin.aiNav.mcp'), href: linkto.adminAi('mcp') }, { label: title }]}
      title={title}
      description={t('ai.mcp.formDescription')}
    >
      <AdminAiMcpServerForm
        key={data?.server.id ?? `new-${presetId ?? ''}`}
        server={data?.server ?? null}
        defaults={data?.defaults ?? null}
        presetId={data ? null : presetId}
      />
    </AdminPage>
  )
}
