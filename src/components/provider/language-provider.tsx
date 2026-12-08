'use client'

import { NextIntlClientProvider } from 'next-intl'
import type { ReactNode } from 'react'
import type { Locale, Messages } from '@/types/i18n/schema'

export function LanguageProvider({
  children,
  locale,
  messages,
  timeZone
}: {
  children: ReactNode
  locale: Locale
  messages: Messages
  /** The user's time zone, the same one the server rendered with, so dates match after hydration. */
  timeZone: string
}) {
  return (
    <NextIntlClientProvider locale={locale} messages={messages} timeZone={timeZone}>
      {children}
    </NextIntlClientProvider>
  )
}
