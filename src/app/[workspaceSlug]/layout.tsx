import { cookies } from 'next/headers'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { VaultProvider } from '@/components/vault/vault-provider'
import { AiEnabledProvider } from '@/components/ai/ai-enabled'
import { AppSidebar } from '@/components/workspace/app-sidebar'
import {
  loadCurrentUser,
  loadNoteVault,
  loadSidebarProjects,
  loadUnreadNotificationCounts,
  loadWorkspace,
  loadWorkspaceAiEnabled,
  loadWorkspaces
} from '@/server/web/context'
import { EUserRole } from '@/types/permission/schema'

/** Shell of every workspace page: sidebar on the left, page content on the right. */
export default async function WorkspaceLayout({ params, children }: LayoutProps<'/[workspaceSlug]'>) {
  const { workspaceSlug } = await params
  const { workspace, role } = await loadWorkspace(workspaceSlug)
  const [workspaces, projects, user, unread, cookieStore, vault, aiEnabled] = await Promise.all([
    loadWorkspaces(),
    loadSidebarProjects(workspaceSlug),
    loadCurrentUser(),
    loadUnreadNotificationCounts(workspaceSlug),
    cookies(),
    loadNoteVault(),
    loadWorkspaceAiEnabled(workspaceSlug)
  ])
  return (
    <SidebarProvider
      defaultOpen={cookieStore.get('sidebar_state')?.value !== 'false'}
      defaultWidth={Number(cookieStore.get('sidebar_width')?.value) || undefined}
    >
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
        user={{
          name: user.display_name,
          email: user.email,
          image: user.avatar_url,
          firstName: user.first_name,
          lastName: user.last_name
        }}
        canCreateProject={role >= EUserRole.MEMBER}
        canViewAnalytics={role >= EUserRole.MEMBER}
        aiEnabled={aiEnabled}
        unreadNotifications={unread.all + unread.mentions}
      />
      <SidebarInset className='min-w-0'>
        <VaultProvider user={{ id: user.id, name: user.display_name, email: user.email }} initialRecord={vault}>
          <AiEnabledProvider enabled={aiEnabled}>{children}</AiEnabledProvider>
        </VaultProvider>
      </SidebarInset>
    </SidebarProvider>
  )
}
