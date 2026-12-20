import { getTranslations } from 'next-intl/server'
import { AdminGeneralForm } from '@/components/admin/admin-general-form'
import { AdminPage } from '@/components/admin/admin-page'
import { loadInstanceGeneral } from '@/server/web/context'
import { pageMetadata } from '@/lib/metadata'

export const generateMetadata = () => pageMetadata('admin.general.title')

/** `/admin/general`: instance name and admin email. */
export default async function AdminGeneralPage() {
  const [settings, t] = await Promise.all([loadInstanceGeneral(), getTranslations('admin')])
  return (
    <AdminPage crumbs={[{ label: t('nav.general') }]} title={t('general.title')} description={t('general.description')}>
      <AdminGeneralForm settings={settings} />
    </AdminPage>
  )
}
