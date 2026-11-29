import { Suspense } from 'react'
import { WorkspaceGeneralForm } from '@/components/workspace/settings/workspace-settings'
import { loadWorkspaceSettings } from '@/server/web/context'

/** IANA zones of the runtime, computed on the server so the list matches between renders. */
const TIMEZONES = Intl.supportedValuesOf('timeZone')

async function GeneralContent({ params }: PageProps<'/[workspaceSlug]/settings'>) {
  const { workspaceSlug } = await params
  const { general, role } = await loadWorkspaceSettings(workspaceSlug)
  return <WorkspaceGeneralForm workspace={general} canEdit={role === 20} timezones={TIMEZONES} />
}

export default function WorkspaceGeneralPage(props: PageProps<'/[workspaceSlug]/settings'>) {
  return (
    <Suspense>
      <GeneralContent {...props} />
    </Suspense>
  )
}
