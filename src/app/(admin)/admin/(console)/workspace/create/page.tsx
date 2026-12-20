import { getTranslations } from 'next-intl/server'
import { AdminCreateWorkspaceForm } from '@/components/admin/admin-create-workspace-form'
import { AdminPage } from '@/components/admin/admin-page'
import { linkto } from '@/data/linkto'
import { getEnv } from '@/server/common/env'
import { loadInstanceAdmin } from '@/server/web/context'
import { pageMetadata } from '@/lib/metadata'

export const generateMetadata = () => pageMetadata('admin.workspace.createTitle')

/** `/admin/workspace/create`: an instance admin creates a workspace and becomes its owner. */
export default async function AdminCreateWorkspacePage() {
  const [, t] = await Promise.all([loadInstanceAdmin(), getTranslations('admin')])
  const origin = String(getEnv().BETTER_AUTH_URL ?? '')
    .replace(/^https?:\/\//, '')
    .replace(/\/+$/, '')
  return (
    <AdminPage
      crumbs={[{ label: t('nav.workspace'), href: linkto.adminWorkspaces() }, { label: t('workspace.createTitle') }]}
      title={t('workspace.createTitle')}
      description={t('workspace.createDescription')}
    >
      <AdminCreateWorkspaceForm origin={origin} />
    </AdminPage>
  )
}
