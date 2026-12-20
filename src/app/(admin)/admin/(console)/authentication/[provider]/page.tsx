import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { AdminPage } from '@/components/admin/admin-page'
import { AdminProviderForm } from '@/components/admin/admin-provider-form'
import { PROVIDERS } from '@/components/admin/admin-providers'
import { linkto } from '@/data/linkto'
import { titledMetadata } from '@/lib/metadata'
import { loadAdminProviderPage } from '@/server/web/context'
import { adminOauthProviderSchema } from '@/types/instance/schema'

export async function generateMetadata({ params }: { params: Promise<{ provider: string }> }) {
  const parsed = adminOauthProviderSchema.safeParse((await params).provider)
  if (!parsed.success) notFound()
  const t = await getTranslations('admin')
  return titledMetadata(t('provider.title', { provider: PROVIDERS[parsed.data].name }))
}

/** `/admin/authentication/{google,github,gitlab,gitea}`: one OAuth provider's settings. */
export default async function AdminProviderPage({ params }: { params: Promise<{ provider: string }> }) {
  const parsed = adminOauthProviderSchema.safeParse((await params).provider)
  if (!parsed.success) notFound()
  const provider = parsed.data
  const [page, t] = await Promise.all([loadAdminProviderPage(provider), getTranslations('admin')])
  const { name } = PROVIDERS[provider]
  return (
    <AdminPage
      crumbs={[{ label: t('nav.authentication'), href: linkto.adminSettings('authentication') }, { label: name }]}
      title={t('provider.title', { provider: name })}
      description={t('provider.description', { provider: name })}
    >
      <AdminProviderForm provider={provider} page={page} />
    </AdminPage>
  )
}
