'use client'

import { ThemeProvider } from 'next-themes'
import type { ReactNode } from 'react'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { Locale, Messages } from '@/types/i18n/schema'
import { THEME_NAMES } from '@/data/themes'
import { LanguageProvider } from './language-provider'
import { ProgressProvider } from './progress-provider'

export function AppProviders({
  children,
  locale,
  messages,
  timeZone
}: {
  children: ReactNode
  locale: Locale
  messages: Messages
  timeZone: string
}) {
  return (
    <LanguageProvider locale={locale} messages={messages} timeZone={timeZone}>
      {/* The theme class on <html> (`.dark`, `.dracula`, ...) switches the tokens in globals.css; the choice lives in localStorage. */}
      <ThemeProvider attribute='class' themes={THEME_NAMES} defaultTheme='light' enableSystem disableTransitionOnChange>
        <ProgressProvider>
          <TooltipProvider>{children}</TooltipProvider>
          <Toaster position='bottom-right' />
        </ProgressProvider>
      </ThemeProvider>
    </LanguageProvider>
  )
}
