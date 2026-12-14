'use client'

import {
  BookOpenTextIcon,
  BuildingsIcon,
  ChartBarIcon,
  EnvelopeSimpleIcon,
  GearSixIcon,
  HouseIcon,
  ImageIcon,
  LockKeyIcon,
  PlugIcon,
  PlugsConnectedIcon,
  ShieldCheckIcon,
  SignOutIcon,
  SparkleIcon,
  TranslateIcon,
  type Icon
} from '@phosphor-icons/react'
import { usePathname } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { saveLocale } from '@/components/i18n/language-switch'
import { Link } from '@/components/ui/custom/link'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail
} from '@/components/ui/sidebar'
import { MemberAvatar } from '@/components/workspace/logos'
import { languages } from '@/data/i18n/config'
import { apiV1Routes, linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { forgetVaultOnSignOut } from '@/lib/vault/channel'
import type { Locale } from '@/types/i18n/schema'
import {
  ADMIN_AI_TABS,
  ADMIN_SETTINGS_TABS,
  type AdminAiTab,
  type AdminSettingsTab,
  type AdminSidebarUser
} from '@/types/instance/schema'

const tabIcons: Record<AdminSettingsTab, Icon> = {
  general: GearSixIcon,
  email: EnvelopeSimpleIcon,
  workspace: BuildingsIcon,
  authentication: LockKeyIcon,
  image: ImageIcon
}

const aiIcons: Record<AdminAiTab, Icon> = {
  providers: PlugsConnectedIcon,
  agents: SparkleIcon,
  skills: BookOpenTextIcon,
  mcp: PlugIcon,
  usage: ChartBarIcon
}

/** Sidebar of the instance admin console: the console pages, then the admin's menu at the bottom. */
export function AdminSidebar({ instanceName, user }: { instanceName: string; user: AdminSidebarUser }) {
  const t = useTranslations('admin')
  const pathname = usePathname()

  return (
    <Sidebar collapsible='icon'>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size='lg' render={<Link href={linkto.adminSettings()} />}>
              <span className='flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground'>
                <ShieldCheckIcon className='size-4' />
              </span>
              <span className='grid flex-1 text-left leading-tight'>
                <span className='truncate font-semibold'>{instanceName}</span>
                <span className='truncate text-xs text-muted-foreground'>{t('title')}</span>
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>{t('navLabel')}</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {ADMIN_SETTINGS_TABS.map(tab => {
                const href = linkto.adminSettings(tab)
                const TabIcon = tabIcons[tab]
                return (
                  <SidebarMenuItem key={tab}>
                    <SidebarMenuButton
                      tooltip={t(`nav.${tab}`)}
                      isActive={pathname === href || pathname.startsWith(`${href}/`)}
                      render={<Link href={href} />}
                    >
                      <TabIcon />
                      <span>{t(`nav.${tab}`)}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>{t('aiNavLabel')}</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {ADMIN_AI_TABS.map(tab => {
                const href = linkto.adminAi(tab)
                const TabIcon = aiIcons[tab]
                return (
                  <SidebarMenuItem key={tab}>
                    <SidebarMenuButton
                      tooltip={t(`aiNav.${tab}`)}
                      isActive={pathname === href || pathname.startsWith(`${href}/`)}
                      render={<Link href={href} />}
                    >
                      <TabIcon />
                      <span>{t(`aiNav.${tab}`)}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <AdminUserMenu user={user} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}

/**
 * POST /instances/admins/sign-out: records the logout like upstream, then ends the Better Auth session. The admin
 * console shares the app's session, so this signs the user out of Lancity too.
 */
async function signOutAdmin() {
  const response = await fetch(`${linkto.apiV1}${linkto.apiInstances}${apiV1Routes.instanceAdminSignOut}`, {
    method: 'POST'
  }).catch(() => null)
  return Boolean(response?.ok)
}

function AdminUserMenu({ user }: { user: AdminSidebarUser }) {
  const t = useTranslations()
  const locale = useLocale() as Locale
  const router = useRouter()

  async function signOut() {
    if (!(await signOutAdmin())) {
      toast.error(t('errors.signOutFailed'))
      return
    }
    forgetVaultOnSignOut()
    router.replace(linkto.adminLogin)
    router.refresh({ showProgress: false })
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton size='lg' aria-label={t('shell.userMenu')}>
                <MemberAvatar name={user.name} image={user.image} className='size-7 text-xs' />
                <span className='grid flex-1 text-left leading-tight'>
                  <span className='truncate font-medium'>{user.name}</span>
                  <span className='truncate text-xs text-muted-foreground'>{user.email}</span>
                </span>
              </SidebarMenuButton>
            }
          />
          <DropdownMenuContent className='w-56' side='top' align='start'>
            <DropdownMenuItem onClick={() => router.push(linkto.home)}>
              <HouseIcon />
              {t('admin.openApp')}
            </DropdownMenuItem>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <TranslateIcon />
                {t('language')}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuRadioGroup
                  value={locale}
                  onValueChange={value => {
                    saveLocale(value as Locale)
                    router.refresh()
                  }}
                >
                  {(Object.keys(languages) as Locale[]).map(code => (
                    <DropdownMenuRadioItem key={code} value={code} lang={code}>
                      {languages[code]}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant='destructive' onClick={() => void signOut()}>
              <SignOutIcon />
              {t('auth.signOut')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
