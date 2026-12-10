import type { ReactNode } from 'react'
import { ShieldCheckIcon } from '@phosphor-icons/react/ssr'
import { redirect } from 'next/navigation'
import { getLocale, getTranslations } from 'next-intl/server'
import { LancityLockup } from '@/components/auth/auth-top-bar'
import { LanguageSwitch } from '@/components/i18n/language-switch'
import { Link } from '@/components/ui/custom/link'
import { linkto } from '@/data/linkto'
import { hasInstanceAdminSession, loadInstanceName } from '@/server/web/context'
import type { Locale } from '@/types/i18n/schema'

/** Sign-in frame of the instance admin console. A signed-in instance admin goes straight to the console. */
export default async function AdminAuthLayout({ children }: { children: ReactNode }) {
  if (await hasInstanceAdminSession()) redirect(linkto.adminSettings())
  const [locale, t, instanceName] = await Promise.all([getLocale(), getTranslations('admin'), loadInstanceName()])
  return (
    <div className='flex min-h-svh flex-col'>
      <header className='sticky top-0 z-10 flex w-full shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-2 bg-background/80 px-6 py-4 backdrop-blur sm:px-8'>
        <div className='flex items-center gap-3'>
          <Link href={linkto.home} aria-label={instanceName}>
            <LancityLockup name={instanceName} />
          </Link>
          <span className='flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium text-muted-foreground'>
            <ShieldCheckIcon aria-hidden className='size-3.5' />
            {t('title')}
          </span>
        </div>
        <LanguageSwitch locale={locale as Locale} />
      </header>
      <main className='flex flex-1 items-center justify-center bg-muted/40 px-5 py-10'>{children}</main>
    </div>
  )
}
