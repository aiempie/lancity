import { getTranslations } from 'next-intl/server'
import { ProjectStates } from '@/components/project/settings/states'
import { titledMetadata } from '@/lib/metadata'
import { loadJoinedProject, loadProjectStateOptions } from '@/server/web/context'
import { EUserRole } from '@/types/permission/schema'

export async function generateMetadata({ params }: PageProps<'/[workspaceSlug]/settings/projects/[projectId]/states'>) {
  const { workspaceSlug, projectId } = await params
  const [{ project }, t] = await Promise.all([
    loadJoinedProject(workspaceSlug, projectId),
    getTranslations('projectSettings')
  ])
  return titledMetadata(t('states'), project.name)
}

export default async function StatesSettingsPage({
  params
}: PageProps<'/[workspaceSlug]/settings/projects/[projectId]/states'>) {
  const { workspaceSlug, projectId } = await params
  const { project } = await loadJoinedProject(workspaceSlug, projectId)
  const states = await loadProjectStateOptions(workspaceSlug, project.id)
  return (
    <ProjectStates
      slug={workspaceSlug}
      projectId={project.id}
      states={states}
      canEdit={project.memberRole === EUserRole.ADMIN}
    />
  )
}
