import { CaretRightIcon } from '@phosphor-icons/react/ssr'
import { getTranslations } from 'next-intl/server'
import { Fragment, type ComponentProps, type ReactNode } from 'react'
import { Link } from '@/components/ui/custom/link'
import { Separator } from '@/components/ui/separator'
import { SidebarTrigger } from '@/components/ui/sidebar'
import { cn } from '@/lib/utils'

export type Crumb = { label: ReactNode; href?: string }

/** Top bar of a workspace page: sidebar toggle, breadcrumbs and page actions. */
export async function PageHeader({ crumbs, actions }: { crumbs: Crumb[]; actions?: ReactNode }) {
  const t = await getTranslations('shell')
  return (
    // On narrow screens the actions wrap onto their own row instead of squeezing the breadcrumbs to nothing.
    <header className='flex min-h-13 shrink-0 flex-wrap items-center gap-x-2 gap-y-1 bg-background px-3 py-2'>
      <div className='flex min-w-0 flex-[1_1_16rem] items-center gap-2'>
        <SidebarTrigger aria-label={t('toggleSidebar')} title={t('toggleSidebar')} />
        <Separator orientation='vertical' className='h-4' />
        <nav aria-label={t('breadcrumb')} className='flex min-w-0 flex-1 items-center gap-1 text-sm'>
          {crumbs.map((crumb, index) => {
            // Phones keep the last two crumbs; the sidebar still reaches the rest.
            const hidden = index < crumbs.length - 2 && 'max-sm:hidden'
            return (
              <Fragment key={index}>
                {index > 0 && (
                  <CaretRightIcon
                    aria-hidden
                    className={cn(
                      'size-3 shrink-0 text-muted-foreground',
                      // Also drops the caret before the first crumb still shown.
                      index < crumbs.length - 1 && crumbs.length > 2 && 'max-sm:hidden'
                    )}
                  />
                )}
                {crumb.href ? (
                  <Link
                    href={crumb.href}
                    className={cn(
                      'flex min-w-0 items-center gap-1.5 truncate rounded px-1 py-0.5 text-muted-foreground hover:bg-muted hover:text-foreground',
                      hidden
                    )}
                  >
                    {crumb.label}
                  </Link>
                ) : (
                  <span
                    aria-current={index === crumbs.length - 1 ? 'page' : undefined}
                    className={cn('flex min-w-0 items-center gap-1.5 truncate px-1 font-medium', hidden)}
                  >
                    {crumb.label}
                  </span>
                )}
              </Fragment>
            )
          })}
        </nav>
      </div>
      {actions && <div className='ml-auto flex max-w-full flex-wrap items-center justify-end gap-2'>{actions}</div>}
    </header>
  )
}

/**
 * Content of a workspace page, below `PageHeader`: a card with its own background that fills the rest of the
 * page. It is a flex column with `min-h-0`, so pages whose content scrolls on its own keep working.
 * `overflow-clip` keeps the rounded corners without making a scroll container, so sticky content still sticks.
 */
export function PageBody({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot='page-body'
      className={cn(
        'mx-2 mb-2 flex min-h-0 flex-1 flex-col overflow-clip rounded-xl border bg-card text-card-foreground',
        className
      )}
      {...props}
    />
  )
}
