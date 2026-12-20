import { getFormatter, getTranslations } from 'next-intl/server'
import { HomeScreen, ManageWidgets } from '@/components/home/home-screen'
import { PageBody, PageHeader } from '@/components/workspace/page-header'
import { titledMetadata } from '@/lib/metadata'
import {
  loadCurrentUser,
  loadHomePreferences,
  loadQuickLinks,
  loadRecentVisits,
  loadStickies,
  loadWorkspace
} from '@/server/web/context'

export async function generateMetadata({ params }: PageProps<'/[workspaceSlug]'>) {
  const { workspaceSlug } = await params
  const { workspace } = await loadWorkspace(workspaceSlug)
  return titledMetadata(workspace.name)
}

/** The hour in the user's time zone; an unknown zone falls back to UTC. */
function hourIn(timeZone: string, now: Date) {
  try {
    return Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone }).format(now))
  } catch {
    return now.getUTCHours()
  }
}

/** Workspace home page: a greeting, followed by quick links, recently viewed items and stickies. */
export default async function WorkspacePage({ params }: PageProps<'/[workspaceSlug]'>) {
  const { workspaceSlug } = await params
  await loadWorkspace(workspaceSlug)
  const [user, widgets, quickLinks, recents, stickies, t, format] = await Promise.all([
    loadCurrentUser(),
    loadHomePreferences(workspaceSlug),
    loadQuickLinks(workspaceSlug),
    loadRecentVisits(workspaceSlug),
    loadStickies(workspaceSlug),
    getTranslations('home'),
    getFormatter()
  ])
  const now = new Date()
  const timeZone = user.user_timezone || 'UTC'
  const hour = hourIn(timeZone, now)
  const part = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'
  const name = user.first_name || user.display_name
  let today: string
  try {
    today = format.dateTime(now, { dateStyle: 'full', timeStyle: 'short', timeZone })
  } catch {
    today = format.dateTime(now, { dateStyle: 'full', timeStyle: 'short', timeZone: 'UTC' })
  }
  return (
    <>
      <PageHeader crumbs={[{ label: t('title') }]} actions={<ManageWidgets slug={workspaceSlug} widgets={widgets} />} />
      <PageBody>
        <div className='mx-auto w-full max-w-5xl space-y-8 p-4 md:p-8'>
          <div>
            <h1 className='text-2xl font-semibold'>{t(`greeting.${part}`, { name })}</h1>
            <p className='text-sm text-muted-foreground'>{today}</p>
          </div>
          <HomeScreen
            slug={workspaceSlug}
            widgets={widgets}
            quickLinks={quickLinks}
            recents={recents}
            stickies={stickies}
          />
        </div>
      </PageBody>
    </>
  )
}
