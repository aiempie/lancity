import { getTranslations } from 'next-intl/server'
import { ApiTokens } from '@/components/workspace/settings/integrations'
import { titledMetadata } from '@/lib/metadata'
import { loadApiTokens, loadWorkspaceSettings } from '@/server/web/context'

export async function generateMetadata({ params }: PageProps<'/[workspaceSlug]/settings/api-tokens'>) {
  const { workspaceSlug } = await params
  const [{ general }, t] = await Promise.all([loadWorkspaceSettings(workspaceSlug), getTranslations('integrations')])
  return titledMetadata(t('tokens.title'), general.name)
}

export default async function ApiTokensPage({ params }: PageProps<'/[workspaceSlug]/settings/api-tokens'>) {
  const { workspaceSlug } = await params
  const { general } = await loadWorkspaceSettings(workspaceSlug)
  return <ApiTokens slug={workspaceSlug} tokens={await loadApiTokens(general.id)} />
}
