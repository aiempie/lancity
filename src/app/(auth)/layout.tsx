import { getLocale } from 'next-intl/server'
import { AuthTopBar } from '@/components/auth/auth-top-bar'
import { loadInstanceName } from '@/server/web/context'
import type { Locale } from '@/types/i18n/schema'

/** Sign-in, sign-up, account and other pages outside a workspace, framed by the auth top bar. */
export default async function AuthLayout({ children }: LayoutProps<'/'>) {
  const [locale, instanceName] = await Promise.all([getLocale() as Promise<Locale>, loadInstanceName()])
  return (
    <div className='flex min-h-svh flex-col'>
      <AuthTopBar locale={locale} instanceName={instanceName} />
      {children}
    </div>
  )
}
