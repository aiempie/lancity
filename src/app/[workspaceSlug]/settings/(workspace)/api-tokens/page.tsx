import { Suspense } from 'react'
import { ApiTokens } from '@/components/workspace/settings/integrations'
import { loadApiTokens, loadWorkspaceSettings } from '@/server/web/context'

async function ApiTokensContent({ params }: PageProps<'/[workspaceSlug]/settings/api-tokens'>) {
  const { workspaceSlug } = await params
  const { general } = await loadWorkspaceSettings(workspaceSlug)
  return <ApiTokens slug={workspaceSlug} tokens={await loadApiTokens(general.id)} />
}

export default function ApiTokensPage(props: PageProps<'/[workspaceSlug]/settings/api-tokens'>) {
  return (
    <Suspense>
      <ApiTokensContent {...props} />
    </Suspense>
  )
}
