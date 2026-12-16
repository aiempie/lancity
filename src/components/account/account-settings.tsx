'use client'

import {
  BellSimpleIcon,
  LockIcon,
  PlugsConnectedIcon,
  SlidersHorizontalIcon,
  SparkleIcon,
  UserCircleIcon
} from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useRef, type ReactNode } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { MemberAvatar } from '@/components/workspace/logos'
import { AiTab } from './ai-tab'
import { McpTab } from './mcp-tab'
import { NotificationsTab } from './notifications-tab'
import { PreferencesTab } from './preferences-tab'
import { ProfileTab } from './profile-tab'
import { SecurityTab } from './security-tab'
import type { SidebarUser } from '@/types/workspace/schema'

export const ACCOUNT_SETTINGS_TABS = ['profile', 'preferences', 'notifications', 'security', 'ai', 'mcp'] as const
export type AccountSettingsTab = (typeof ACCOUNT_SETTINGS_TABS)[number]

const TAB_ICONS: Record<AccountSettingsTab, ReactNode> = {
  profile: <UserCircleIcon />,
  preferences: <SlidersHorizontalIcon />,
  notifications: <BellSimpleIcon />,
  security: <LockIcon />,
  ai: <SparkleIcon />,
  mcp: <PlugsConnectedIcon />
}

/**
 * Profile settings modal: the user's own profile, preferences, notifications (email and Slack) and password. It replaces
 * the old `/account` page and opens over any workspace page from the user menu.
 */
export function AccountSettingsDialog({
  user,
  tab,
  onTabChange,
  workspaceSlug
}: {
  user: SidebarUser
  /** The workspace the dialog opened from; the AI and MCP tabs show its agents and servers. Without it they are hidden. */
  workspaceSlug?: string
  /** The open tab, or `null` while the dialog is closed. Kept in memory only: a reload closes it. */
  tab: AccountSettingsTab | null
  onTabChange: (tab: AccountSettingsTab | null) => void
}) {
  const t = useTranslations('accountSettings')
  const active = useRef<HTMLButtonElement>(null)
  const tabs = ACCOUNT_SETTINGS_TABS.filter(item => (item !== 'ai' && item !== 'mcp') || workspaceSlug)

  return (
    <Dialog open={tab !== null} onOpenChange={open => !open && onTabChange(null)}>
      <DialogContent
        initialFocus={active}
        className='flex h-[min(46rem,calc(100svh-2rem))] w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl md:flex-row'
      >
        <DialogTitle className='sr-only'>{t('title')}</DialogTitle>
        <DialogDescription className='sr-only'>{t('description')}</DialogDescription>
        <Tabs
          orientation='vertical'
          value={tab ?? 'profile'}
          onValueChange={value => onTabChange(value as AccountSettingsTab)}
          className='min-h-0 flex-1 flex-col gap-0 md:flex-row'
        >
          <div className='flex shrink-0 flex-col gap-4 border-b bg-muted/30 p-4 md:w-64 md:border-r md:border-b-0'>
            <div className='flex min-w-0 items-center gap-2.5'>
              <MemberAvatar name={user.name} image={user.image} className='size-9 text-sm' />
              <div className='min-w-0'>
                <p className='truncate text-sm font-semibold'>{user.name}</p>
                <p className='truncate text-xs text-muted-foreground'>{user.email}</p>
              </div>
            </div>
            <div className='space-y-1'>
              <p id='account-settings-tabs' className='px-2 text-xs font-medium text-muted-foreground'>
                {t('yourProfile')}
              </p>
              {/* A row that scrolls on small screens, a column from md up. The active tab is shown by its
                  background, so the line indicator, which sticks out 4px to the right, is hidden. */}
              <TabsList
                aria-labelledby='account-settings-tabs'
                className='w-full justify-start gap-1 bg-transparent p-0 max-md:overflow-x-auto max-md:group-data-vertical/tabs:flex-row'
              >
                {tabs.map(item => (
                  <TabsTrigger
                    key={item}
                    value={item}
                    ref={tab === item ? active : undefined}
                    className='h-8 flex-none justify-start px-2 font-normal after:hidden max-md:group-data-vertical/tabs:w-auto data-active:bg-muted data-active:font-medium group-data-[variant=default]/tabs-list:data-active:shadow-none'
                  >
                    {TAB_ICONS[item]}
                    {t(`tabs.${item}`)}
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>
          </div>
          {tabs.map(item => (
            <TabsContent
              key={item}
              value={item}
              className='scrollbar-sm min-h-0 min-w-0 overflow-y-auto [scrollbar-gutter:stable] p-6 md:p-8'
            >
              {item === 'profile' && <ProfileTab user={user} />}
              {item === 'preferences' && <PreferencesTab />}
              {item === 'notifications' && <NotificationsTab />}
              {item === 'security' && <SecurityTab />}
              {item === 'ai' && workspaceSlug && <AiTab workspaceSlug={workspaceSlug} />}
              {item === 'mcp' && workspaceSlug && <McpTab workspaceSlug={workspaceSlug} />}
            </TabsContent>
          ))}
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
