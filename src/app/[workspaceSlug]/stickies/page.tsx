import { getTranslations } from 'next-intl/server'
import { NotesScreen } from '@/components/sticky/notes-screen'
import { PageBody, PageHeader } from '@/components/workspace/page-header'
import { titledMetadata } from '@/lib/metadata'
import { loadStickies, loadStickyCompactType, loadWorkspace } from '@/server/web/context'

export async function generateMetadata({ params }: PageProps<'/[workspaceSlug]/stickies'>) {
  const { workspaceSlug } = await params
  const [{ workspace }, t] = await Promise.all([loadWorkspace(workspaceSlug), getTranslations('notes')])
  return titledMetadata(t('title'), workspace.name)
}

/** The user's stickies of the workspace, the same notes as the home widget, on a page of their own. */
export default async function StickiesPage({ params }: PageProps<'/[workspaceSlug]/stickies'>) {
  const { workspaceSlug } = await params
  await loadWorkspace(workspaceSlug)
  const [stickies, compactType, t] = await Promise.all([
    loadStickies(workspaceSlug),
    loadStickyCompactType(workspaceSlug),
    getTranslations('notes')
  ])
  return (
    <>
      <PageHeader crumbs={[{ label: t('title') }]} />
      <PageBody>
        <NotesScreen slug={workspaceSlug} stickies={stickies} compactType={compactType} />
      </PageBody>
    </>
  )
}
