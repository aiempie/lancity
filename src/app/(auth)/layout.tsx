import { getLocale } from 'next-intl/server'
import { AuthTopBar } from '@/components/auth/auth-top-bar'
import type { Locale } from '@/types/i18n/schema'

/** Sign-in, sign-up, account and other pages outside a workspace. Sign-in and sign-up get Plane's top bar. */
export default async function AuthLayout({ children }: LayoutProps<'/'>) {
  const locale = (await getLocale()) as Locale
  return (
    <div className='flex min-h-svh flex-col'>
      <AuthTopBar locale={locale} />
      {children}
    </div>
  )
}
