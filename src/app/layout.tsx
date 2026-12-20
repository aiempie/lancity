import type { Metadata } from 'next'
import { Architects_Daughter, Be_Vietnam_Pro, Playfair_Display } from 'next/font/google'
import { getLocale, getMessages, getTimeZone, getTranslations } from 'next-intl/server'
import './globals.css'
import { AppProviders } from '@/components/provider'
import { cn } from '@/lib/utils'

const beVietnamPro = Be_Vietnam_Pro({
  variable: '--font-be-vietnam-pro',
  subsets: ['latin', 'vietnamese'],
  weight: ['300', '400', '500', '600']
})

// Handwriting face of the Notebook themes. It has Latin glyphs only; other scripts use the rest of `--font-sans`.
const architectsDaughter = Architects_Daughter({
  variable: '--font-architects-daughter',
  subsets: ['latin'],
  weight: '400'
})

const playfairDisplay = Playfair_Display({
  variable: '--font-playfair-display',
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700', '800'],
  style: ['normal', 'italic']
})

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('metadata')
  return {
    title: { default: 'Lancity', template: '%s | Lancity' },
    description: t('description')
  }
}

export default async function RootLayout({ children }: LayoutProps<'/'>) {
  const [locale, messages, timeZone] = await Promise.all([getLocale(), getMessages(), getTimeZone()])

  return (
    <html
      lang={locale}
      // next-themes sets the theme class before React hydrates.
      suppressHydrationWarning
      className={cn(
        'h-full',
        'antialiased',
        'font-sans',
        beVietnamPro.variable,
        playfairDisplay.variable,
        architectsDaughter.variable
      )}
    >
      <body className='min-h-full flex flex-col'>
        <AppProviders locale={locale} messages={messages} timeZone={timeZone}>
          {children}
        </AppProviders>
      </body>
    </html>
  )
}
