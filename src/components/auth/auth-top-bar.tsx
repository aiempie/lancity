'use client'

import { usePathname } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { LanguageSwitch } from '@/components/i18n/language-switch'
import { Link } from '@/components/ui/custom/link'
import { linkto } from '@/data/linkto'
import type { Locale } from '@/types/i18n/schema'

/** Word mark lockup: the instance name (`/admin/general`) beside its first letter. */
export function LancityLockup({ name }: { name: string }) {
  return (
    <span className='flex items-center gap-2 text-base font-semibold'>
      <span
        aria-hidden
        className='flex size-6 items-center justify-center rounded-md bg-primary text-sm text-primary-foreground'
      >
        {name.charAt(0).toUpperCase()}
      </span>
      {name}
    </span>
  )
}

/**
 * Auth header: the logo on the left, "New to Lancity? Create an account" (or the reverse) on the right.
 * Other pages of the group (account, invitations, new workspace) keep the narrow header with the language switch.
 */
export function AuthTopBar({ locale, instanceName }: { locale: Locale; instanceName: string }) {
  const t = useTranslations('auth')
  const pathname = usePathname()
  const entry = pathname === linkto.login ? 'login' : pathname === linkto.register ? 'register' : null
  if (!entry)
    return (
      <header className='mx-auto flex w-full max-w-md justify-end px-5 pt-4'>
        <LanguageSwitch locale={locale} />
      </header>
    )
  return (
    <header className='sticky top-0 z-10 flex w-full shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-2 bg-background/80 px-6 py-4 backdrop-blur sm:px-8'>
      <Link href={linkto.home} aria-label={instanceName}>
        <LancityLockup name={instanceName} />
      </Link>
      <div className='flex flex-wrap items-center justify-end gap-x-4 gap-y-2'>
        <p className='text-sm text-muted-foreground'>
          {t(entry === 'login' ? 'needAccount' : 'alreadyHaveAccount')}{' '}
          <Link
            className='font-semibold text-primary hover:underline'
            href={entry === 'login' ? linkto.register : linkto.login}
          >
            {t(entry === 'login' ? 'register' : 'login')}
          </Link>
        </p>
        <LanguageSwitch locale={locale} />
      </div>
    </header>
  )
}
