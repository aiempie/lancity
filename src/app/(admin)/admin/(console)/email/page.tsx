import { getTranslations } from 'next-intl/server'
import { AdminEmailForm } from '@/components/admin/admin-email-form'
import { AdminPage } from '@/components/admin/admin-page'
import { loadAdminEmailSettings } from '@/server/web/context'
import { pageMetadata } from '@/lib/metadata'

export const generateMetadata = () => pageMetadata('admin.email.title')

/** `/admin/email`: SMTP settings of the instance and a test email. */
export default async function AdminEmailPage() {
  const [settings, t] = await Promise.all([loadAdminEmailSettings(), getTranslations('admin')])
  return (
    <AdminPage crumbs={[{ label: t('nav.email') }]} title={t('email.title')} description={t('email.description')}>
      <AdminEmailForm settings={settings} />
    </AdminPage>
  )
}
