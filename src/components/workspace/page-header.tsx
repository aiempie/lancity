import { CaretRightIcon } from '@phosphor-icons/react/ssr'
import { getTranslations } from 'next-intl/server'
import { Fragment, type ReactNode } from 'react'
import { Link } from '@/components/ui/custom/link'
import { Separator } from '@/components/ui/separator'
import { SidebarTrigger } from '@/components/ui/sidebar'

export type Crumb = { label: ReactNode; href?: string }

/** Top bar of a workspace page: sidebar toggle, breadcrumbs and page actions, like Plane's app header. */
export async function PageHeader({ crumbs, actions }: { crumbs: Crumb[]; actions?: ReactNode }) {
  const t = await getTranslations('shell')
  return (
    <header className='flex h-13 shrink-0 items-center gap-2 border-b bg-background px-3'>
      <SidebarTrigger aria-label={t('toggleSidebar')} title={t('toggleSidebar')} />
      <Separator orientation='vertical' className='h-4' />
      <nav aria-label={t('breadcrumb')} className='flex min-w-0 flex-1 items-center gap-1 text-sm'>
        {crumbs.map((crumb, index) => (
          <Fragment key={index}>
            {index > 0 && <CaretRightIcon aria-hidden className='size-3 shrink-0 text-muted-foreground' />}
            {crumb.href ? (
              <Link
                href={crumb.href}
                className='flex min-w-0 items-center gap-1.5 truncate rounded px-1 py-0.5 text-muted-foreground hover:bg-muted hover:text-foreground'
              >
                {crumb.label}
              </Link>
            ) : (
              <span
                aria-current={index === crumbs.length - 1 ? 'page' : undefined}
                className='flex min-w-0 items-center gap-1.5 truncate px-1 font-medium'
              >
                {crumb.label}
              </span>
            )}
          </Fragment>
        ))}
      </nav>
      {actions && <div className='flex shrink-0 items-center gap-2'>{actions}</div>}
    </header>
  )
}
