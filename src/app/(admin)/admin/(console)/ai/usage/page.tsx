import { getTranslations } from 'next-intl/server'
import { AdminAiUsage } from '@/components/admin/ai/usage'
import { AdminPage } from '@/components/admin/admin-page'
import { loadAdminAiUsage } from '@/server/web/context'
import { pageMetadata } from '@/lib/metadata'

export const generateMetadata = () => pageMetadata('ai.usage.title')

/** `/admin/ai/usage?period=YYYY-MM`: AI cost per workspace and agent in a month. */
export default async function AdminAiUsagePage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { period } = await searchParams
  const [data, t] = await Promise.all([loadAdminAiUsage({ period }), getTranslations()])
  return (
    <AdminPage
      crumbs={[{ label: t('admin.aiNav.usage') }]}
      title={t('ai.usage.title')}
      description={t('ai.usage.description')}
    >
      <AdminAiUsage period={data.period} rows={data.rows} />
    </AdminPage>
  )
}
