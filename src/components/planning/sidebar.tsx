'use client'

import { SidebarSimpleIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { useStoredChoice } from '@/hooks/use-stored-choice'

const SIDEBAR_STATES = ['open', 'closed'] as const
type SidebarKind = 'cycle' | 'module'

/** Persists cycle and module sidebar open/closed state; the page opens with the sidebar unless closed. */
export const usePlanningSidebar = (kind: SidebarKind) =>
  useStoredChoice(`lancity:${kind}-sidebar`, 'open', SIDEBAR_STATES)

/** Header button that shows or hides the cycle or module sidebar. */
export function PlanningSidebarToggle({ kind }: { kind: SidebarKind }) {
  const t = useTranslations('planning')
  const [state, setState] = usePlanningSidebar(kind)
  const open = state === 'open'
  return (
    <Button
      size='icon-sm'
      variant={open ? 'secondary' : 'ghost'}
      aria-pressed={open}
      aria-label={open ? t('hideDetails') : t('showDetails')}
      title={open ? t('hideDetails') : t('showDetails')}
      onClick={() => setState(open ? 'closed' : 'open')}
    >
      <SidebarSimpleIcon className='-scale-x-100' />
    </Button>
  )
}

/** The right column of a cycle or module page; it covers the work items on small screens. */
export function PlanningSidebar({ label, children }: { label: string; children: ReactNode }) {
  return (
    <aside
      aria-label={label}
      className='w-full shrink-0 overflow-y-auto border-l p-4 max-md:absolute max-md:inset-y-0 max-md:right-0 max-md:z-10 max-md:max-w-86 max-md:bg-card max-md:shadow-lg md:w-86'
    >
      {children}
    </aside>
  )
}

/** A label and its value in the "Properties" group of a sidebar. */
export function SidebarProperty({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className='flex min-h-8 items-center gap-2 text-xs'>
      <span className='flex w-36 shrink-0 items-center gap-1.5 text-muted-foreground'>
        {icon}
        {label}
      </span>
      <span className='flex min-w-0 flex-1 items-center gap-2'>{children}</span>
    </div>
  )
}

export const todayIso = () => new Date().toISOString().slice(0, 10)
