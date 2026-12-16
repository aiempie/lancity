'use client'

import { usePathname } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Link } from '@/components/ui/custom/link'
import { linkto } from '@/data/linkto'
import { cn } from '@/lib/utils'

export function SettingsNav({ slug, projectId }: { slug: string; projectId: number }) {
  const t = useTranslations('projectSettings')
  const pathname = usePathname()
  const tabs = [
    { href: linkto.projectSettings(slug, projectId), label: t('general') },
    { href: linkto.projectSettings(slug, projectId, 'members'), label: t('members') },
    { href: linkto.projectSettings(slug, projectId, 'states'), label: t('states') },
    { href: linkto.projectSettings(slug, projectId, 'labels'), label: t('labels') },
    { href: linkto.projectSettings(slug, projectId, 'estimates'), label: t('estimates') },
    { href: linkto.projectSettings(slug, projectId, 'ai'), label: t('ai') }
  ]
  return (
    <nav aria-label={t('title')} className='flex shrink-0 gap-1 overflow-x-auto md:w-48 md:flex-col'>
      {tabs.map(tab => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={pathname === tab.href ? 'page' : undefined}
          className={cn(
            'rounded-md px-2.5 py-1.5 text-sm whitespace-nowrap text-muted-foreground hover:bg-muted hover:text-foreground',
            pathname === tab.href && 'bg-muted font-medium text-foreground'
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  )
}
