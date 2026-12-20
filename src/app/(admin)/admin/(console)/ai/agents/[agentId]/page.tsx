import { getTranslations } from 'next-intl/server'
import { AdminAiAgentForm, AdminAiAgentMcpValues } from '@/components/admin/ai/agents'
import { AdminPage } from '@/components/admin/admin-page'
import { linkto } from '@/data/linkto'
import { titledMetadata } from '@/lib/metadata'
import { loadAdminAiAgent } from '@/server/web/context'

export async function generateMetadata({ params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = await params
  const [{ agent }, t] = await Promise.all([loadAdminAiAgent(agentId), getTranslations()])
  return titledMetadata(agent?.name ?? t('ai.agents.addTitle'))
}

/** `/admin/ai/agents/:agentId` (`new` to create): one agent's prompt, settings and models. */
export default async function AdminAiAgentPage({ params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = await params
  const [{ agent, mcpEditors, ...options }, t] = await Promise.all([loadAdminAiAgent(agentId), getTranslations()])
  const title = agent?.name ?? t('ai.agents.addTitle')
  return (
    <AdminPage
      crumbs={[{ label: t('admin.aiNav.agents'), href: linkto.adminAi('agents') }, { label: title }]}
      title={title}
      description={t('ai.agents.formDescription')}
    >
      <AdminAiAgentForm key={agent?.id ?? 'new'} agent={agent} {...options} />
      {agent && <AdminAiAgentMcpValues agentId={agent.id} editors={mcpEditors} />}
    </AdminPage>
  )
}
