import { getTranslations } from 'next-intl/server'
import { ProjectLabels } from '@/components/project/settings/labels'
import { titledMetadata } from '@/lib/metadata'
import { loadJoinedProject, loadProjectLabelOptions } from '@/server/web/context'
import { EUserRole } from '@/types/permission/schema'

export async function generateMetadata({ params }: PageProps<'/[workspaceSlug]/settings/projects/[projectId]/labels'>) {
  const { workspaceSlug, projectId } = await params
  const [{ project }, t] = await Promise.all([
    loadJoinedProject(workspaceSlug, projectId),
    getTranslations('projectSettings')
  ])
  return titledMetadata(t('labels'), project.name)
}

export default async function LabelsSettingsPage({
  params
}: PageProps<'/[workspaceSlug]/settings/projects/[projectId]/labels'>) {
  const { workspaceSlug, projectId } = await params
  const { project } = await loadJoinedProject(workspaceSlug, projectId)
  const labels = await loadProjectLabelOptions(workspaceSlug, project.id)
  return (
    <ProjectLabels
      slug={workspaceSlug}
      projectId={project.id}
      labels={labels}
      canEdit={(project.memberRole ?? 0) >= EUserRole.MEMBER}
    />
  )
}
