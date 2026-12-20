import { getTranslations } from 'next-intl/server'
import { AdminPage } from '@/components/admin/admin-page'
import { AdminWorkspaces } from '@/components/admin/admin-workspaces'
import { loadAdminWorkspaces } from '@/server/web/context'
import { pageMetadata } from '@/lib/metadata'

export const generateMetadata = () => pageMetadata('admin.workspace.title')

/** `/admin/workspace`: workspace creation policy and every workspace on the instance (`?search=`, `?page=`). */
export default async function AdminWorkspacesPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { page, search } = await searchParams
  const [data, t] = await Promise.all([loadAdminWorkspaces({ page, search }), getTranslations('admin')])
  return (
    <AdminPage
      crumbs={[{ label: t('nav.workspace') }]}
      title={t('workspace.title')}
      description={t('workspace.description')}
    >
      <AdminWorkspaces key={`${data.search}:${data.page}`} data={data} />
    </AdminPage>
  )
}
