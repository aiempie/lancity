import { WorkspaceGeneralForm } from '@/components/workspace/settings/workspace-settings'
import { getTimezones } from '@/server/api/v1/timezones'
import { loadWorkspaceSettings } from '@/server/web/context'

export default async function WorkspaceGeneralPage({ params }: PageProps<'/[workspaceSlug]/settings'>) {
  const { workspaceSlug } = await params
  const { general, role } = await loadWorkspaceSettings(workspaceSlug)
  // Timezone list from `/api/timezones/`: friendly label plus the current GMT offset.
  const timezones = getTimezones().timezones.map(({ value, label, gmt_offset }) => ({
    value,
    label: `${label} (${gmt_offset})`,
    keywords: [value]
  }))
  return <WorkspaceGeneralForm workspace={general} canEdit={role === 20} timezones={timezones} />
}
