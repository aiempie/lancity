import { Suspense } from 'react'
import { cookies } from 'next/headers'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { Skeleton } from '@/components/ui/skeleton'
import { AppSidebar } from '@/components/workspace/app-sidebar'
import {
  loadCurrentUser,
  loadProjects,
  loadUnreadNotificationCounts,
  loadWorkspace,
  loadWorkspaces
} from '@/server/web/context'

/** Shell of every workspace page: Plane's sidebar on the left, the page on the right. */
async function WorkspaceShell({ params, children }: LayoutProps<'/[workspaceSlug]'>) {
  const { workspaceSlug } = await params
  const { workspace, role } = await loadWorkspace(workspaceSlug)
  const [workspaces, projects, user, unread, cookieStore] = await Promise.all([
    loadWorkspaces(),
    loadProjects(workspaceSlug),
    loadCurrentUser(),
    loadUnreadNotificationCounts(workspaceSlug),
    cookies()
  ])
  return (
    <SidebarProvider defaultOpen={cookieStore.get('sidebar_state')?.value !== 'false'}>
      <AppSidebar
        workspace={{ id: workspace.id, name: workspace.name, slug: workspace.slug }}
        workspaces={workspaces.map(item => ({
          id: item.workspace.id,
          name: item.workspace.name,
          slug: item.workspace.slug
        }))}
        projects={projects.map(project => ({
          id: project.id,
          name: project.name,
          identifier: project.identifier,
          logoProps: project.logoProps,
          isFavorite: Boolean(project.isFavorite),
          memberRole: project.memberRole,
          features: {
            cycles: Boolean(project.cycleView),
            modules: Boolean(project.moduleView),
            views: Boolean(project.issueViewsView),
            intake: Boolean(project.intakeView),
            pages: project.pageView !== false
          }
        }))}
        user={{ name: user.display_name, email: user.email, image: user.avatar_url }}
        canCreateProject={role >= 15}
        canViewAnalytics={role >= 15}
        unreadNotifications={unread.all + unread.mentions}
      />
      <SidebarInset className='min-w-0'>{children}</SidebarInset>
    </SidebarProvider>
  )
}

function ShellSkeleton() {
  return (
    <div className='flex min-h-svh'>
      <div className='hidden w-64 space-y-3 border-r p-3 md:block'>
        <Skeleton className='h-10' />
        <Skeleton className='h-6' />
        <Skeleton className='h-6' />
      </div>
      <div className='flex-1 p-4'>
        <Skeleton className='h-8 w-64' />
      </div>
    </div>
  )
}

export default function WorkspaceLayout(props: LayoutProps<'/[workspaceSlug]'>) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <WorkspaceShell {...props} />
    </Suspense>
  )
}
