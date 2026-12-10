import type { ReactNode } from 'react'
import { cookies } from 'next/headers'
import { AdminSidebar } from '@/components/admin/admin-sidebar'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { loadInstanceAdmin, loadInstanceName } from '@/server/web/context'

/**
 * Shell of every instance admin page (upstream `apps/admin` dashboard layout): the admin sidebar on the left, the
 * page on the right. Only instance admins get past `loadInstanceAdmin`; everyone else goes to `/admin/login`.
 * Pages render their own top bar and body, e.g. with `PageHeader` and `PageBody`.
 */
export default async function AdminConsoleLayout({ children }: { children: ReactNode }) {
  const [admin, instanceName, cookieStore] = await Promise.all([loadInstanceAdmin(), loadInstanceName(), cookies()])
  return (
    <SidebarProvider
      defaultOpen={cookieStore.get('sidebar_state')?.value !== 'false'}
      defaultWidth={Number(cookieStore.get('sidebar_width')?.value) || undefined}
    >
      <AdminSidebar
        instanceName={instanceName}
        user={{ name: admin.display_name, email: admin.email, image: admin.avatar_url }}
      />
      <SidebarInset className='min-w-0'>{children}</SidebarInset>
    </SidebarProvider>
  )
}
