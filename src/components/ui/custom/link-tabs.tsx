import type { ReactNode } from 'react'
import { Link } from '@/components/ui/custom/link'
import { tabsListVariants, tabsTriggerClassName } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'

export type LinkTabItem = { key: string; href: string; label: ReactNode; active: boolean }

/**
 * Tabs that are pages: each tab is a link to its own URL, so reload, Back, sharing and prefetch work, and the server
 * loads only the open tab. They look like shadcn `Tabs` (`default` or `line`) but are a `<nav>` of links with
 * `aria-current`, not a tablist. Use shadcn `Tabs` when the tabs only switch content on the page.
 */
export function LinkTabs({
  label,
  items,
  variant = 'line',
  className
}: {
  /** Accessible name of the navigation. */
  label: string
  items: LinkTabItem[]
  variant?: 'default' | 'line'
  className?: string
}) {
  return (
    <nav
      aria-label={label}
      data-slot='link-tabs'
      data-orientation='horizontal'
      data-variant={variant}
      className={cn(
        'group/tabs',
        tabsListVariants({ variant }),
        // `justify-start`: centred tabs that overflow would push the first ones out of reach on the left.
        'max-w-full shrink-0 justify-start overflow-x-auto',
        className
      )}
    >
      {items.map(item => (
        <Link
          key={item.key}
          href={item.href}
          aria-current={item.active ? 'page' : undefined}
          data-active={item.active ? '' : undefined}
          className={cn(
            tabsTriggerClassName,
            'flex-none',
            // The nav scrolls sideways, so nothing may stick out of it, or browsers with classic scrollbars show
            // a scrollbar for 1px: the underline sits on the bottom edge, and the pill style has no underline at all.
            variant === 'line' ? 'px-2 group-data-horizontal/tabs:after:bottom-[-4px]' : 'after:hidden'
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  )
}
