import { getTranslations } from 'next-intl/server'
import { AdminImageForm } from '@/components/admin/admin-image-form'
import { AdminPage } from '@/components/admin/admin-page'
import { loadAdminImageSettings } from '@/server/web/context'
import { pageMetadata } from '@/lib/metadata'

export const generateMetadata = () => pageMetadata('admin.image.title')

/** `/admin/image`: Unsplash access key for cover images. */
export default async function AdminImagePage() {
  const [settings, t] = await Promise.all([loadAdminImageSettings(), getTranslations('admin')])
  return (
    <AdminPage crumbs={[{ label: t('nav.image') }]} title={t('image.title')} description={t('image.description')}>
      <AdminImageForm settings={settings} />
    </AdminPage>
  )
}
