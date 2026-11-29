import { Suspense } from 'react'
import { getTranslations } from 'next-intl/server'
import { PageHeader } from '@/components/workspace/page-header'
import { WorkspaceSettingsNav } from '@/components/workspace/settings/workspace-settings'
import { loadWorkspaceSettings } from '@/server/web/context'
import type { WorkspaceSettingsTab } from '@/types/issue/view-schema'

/** Plane's workspace settings shell; project settings live under `settings/projects` with their own layout. */
async function WorkspaceSettingsShell({ params, children }: LayoutProps<'/[workspaceSlug]/settings'>) {
  const { workspaceSlug } = await params
  const [{ general, role }, t] = await Promise.all([
    loadWorkspaceSettings(workspaceSlug),
    getTranslations('workspaceSettings')
  ])
  // Webhooks are for admins only, as in Plane.
  const tabs: WorkspaceSettingsTab[] = [
    'general',
    'members',
    'api-tokens',
    ...(role === 20 ? (['webhooks'] as const) : []),
    'exports'
  ]
  return (
    <>
      <PageHeader crumbs={[{ label: general.name }, { label: t('title') }]} />
      <div className='flex flex-1 flex-col gap-6 p-4 md:flex-row md:p-6'>
        <WorkspaceSettingsNav slug={workspaceSlug} tabs={tabs} />
        <div className='min-w-0 flex-1 md:max-w-3xl'>{children}</div>
      </div>
    </>
  )
}

export default function WorkspaceSettingsLayout(props: LayoutProps<'/[workspaceSlug]/settings'>) {
  return (
    <Suspense>
      <WorkspaceSettingsShell {...props} />
    </Suspense>
  )
}
