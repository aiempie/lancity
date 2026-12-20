import { getTranslations } from 'next-intl/server'
import { AdminAuthentication } from '@/components/admin/admin-authentication'
import { AdminPage } from '@/components/admin/admin-page'
import { loadAdminAuthSettings } from '@/server/web/context'
import { pageMetadata } from '@/lib/metadata'

export const generateMetadata = () => pageMetadata('admin.authentication.title')

/** `/admin/authentication`: sign-up policy and sign-in methods. */
export default async function AdminAuthenticationPage() {
  const [settings, t] = await Promise.all([loadAdminAuthSettings(), getTranslations('admin')])
  return (
    <AdminPage
      crumbs={[{ label: t('nav.authentication') }]}
      title={t('authentication.title')}
      description={t('authentication.description')}
    >
      <AdminAuthentication settings={settings} />
    </AdminPage>
  )
}
