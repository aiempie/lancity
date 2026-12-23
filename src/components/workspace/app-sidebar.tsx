'use client'

import {
  ArrowsClockwiseIcon,
  BellIcon,
  CaretDownIcon,
  ChartBarIcon,
  ChatsCircleIcon,
  CaretRightIcon,
  CheckIcon,
  CubeIcon,
  FileTextIcon,
  GearSixIcon,
  HouseIcon,
  KanbanIcon,
  NoteIcon,
  PlusIcon,
  SignOutIcon,
  SquaresFourIcon,
  StackIcon,
  TrayIcon,
  StarIcon,
  TranslateIcon,
  UserCircleIcon
} from '@phosphor-icons/react'
import { usePathname } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { useState, useTransition } from 'react'
import { saveLocale } from '@/components/i18n/language-switch'
import { CreateProjectDialog } from '@/components/project/create-project-dialog'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Link } from '@/components/ui/custom/link'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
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
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail
} from '@/components/ui/sidebar'
import { languages } from '@/data/i18n/config'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { authClient } from '@/lib/auth/auth-client'
import { forgetVaultOnSignOut } from '@/lib/vault/channel'
import { rememberWorkspaceAction } from '@/server/web/actions/workspace'
import type { Locale } from '@/types/i18n/schema'
import type { SidebarProject, SidebarUser, SidebarWorkspace } from '@/types/workspace/schema'
import { MemberAvatar, ProjectLogo, WorkspaceLogo } from './logos'
import { AccountSettingsDialog, type AccountSettingsTab } from '@/components/account/account-settings'

export function AppSidebar({
  workspace,
  workspaces,
  projects,
  user,
  canCreateProject,
  canViewAnalytics,
  aiEnabled,
  unreadNotifications
}: {
  workspace: SidebarWorkspace
  workspaces: SidebarWorkspace[]
  projects: SidebarProject[]
  user: SidebarUser
  canCreateProject: boolean
  /** Analytics is for workspace admins and members, not guests. */
  canViewAnalytics: boolean
  /** The workspace has an AI agent: shows the chat. */
  aiEnabled: boolean
  /** Unread notifications for the Inbox badge. */
  unreadNotifications: number
}) {
  const t = useTranslations('shell')
  const pathname = usePathname()
  const [creating, setCreating] = useState(false)
  const joined = projects.filter(project => project.memberRole !== null)
  const favorites = joined.filter(project => project.isFavorite)
  const others = joined.filter(project => !project.isFavorite)

  return (
    <Sidebar collapsible='icon'>
      <SidebarHeader>
        <WorkspaceSwitcher workspace={workspace} workspaces={workspaces} canOpenSettings={canViewAnalytics} />
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                tooltip={t('home')}
                isActive={pathname === linkto.workspace(workspace.slug)}
                render={<Link href={linkto.workspace(workspace.slug)} />}
              >
                <HouseIcon />
                <span>{t('home')}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                tooltip={t('inbox')}
                isActive={pathname === linkto.workspaceNotifications(workspace.slug)}
                render={<Link href={linkto.workspaceNotifications(workspace.slug)} />}
              >
                <BellIcon />
                <span>{t('inbox')}</span>
              </SidebarMenuButton>
              {unreadNotifications > 0 && (
                <SidebarMenuBadge aria-label={t('unreadCount', { count: unreadNotifications })}>
                  {unreadNotifications > 99 ? '99+' : unreadNotifications}
                </SidebarMenuBadge>
              )}
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                tooltip={t('myWork')}
                isActive={pathname.startsWith(`${linkto.workspace(workspace.slug)}/my-work/`)}
                render={<Link href={linkto.workspaceMyWork(workspace.slug)} />}
              >
                <UserCircleIcon />
                <span>{t('myWork')}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                tooltip={t('notes')}
                isActive={pathname === linkto.workspaceStickies(workspace.slug)}
                render={<Link href={linkto.workspaceStickies(workspace.slug)} />}
              >
                <NoteIcon />
                <span>{t('notes')}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                tooltip={t('projects')}
                isActive={pathname === linkto.workspaceProjects(workspace.slug)}
                render={<Link href={linkto.workspaceProjects(workspace.slug)} />}
              >
                <SquaresFourIcon />
                <span>{t('projects')}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                tooltip={t('views')}
                isActive={pathname.startsWith(linkto.workspaceViews(workspace.slug, ''))}
                render={<Link href={linkto.workspaceViews(workspace.slug)} />}
              >
                <StackIcon />
                <span>{t('views')}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
            {canViewAnalytics && (
              <SidebarMenuItem>
                <SidebarMenuButton
                  tooltip={t('analytics')}
                  isActive={pathname.startsWith(`${linkto.workspace(workspace.slug)}/analytics`)}
                  render={<Link href={linkto.workspaceAnalytics(workspace.slug)} />}
                >
                  <ChartBarIcon />
                  <span>{t('analytics')}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )}
            {aiEnabled && (
              <SidebarMenuItem>
                <SidebarMenuButton
                  tooltip={t('chat')}
                  isActive={pathname.startsWith(linkto.workspaceChat(workspace.slug))}
                  render={<Link href={linkto.workspaceChat(workspace.slug)} />}
                >
                  <ChatsCircleIcon />
                  <span>{t('chat')}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )}
          </SidebarMenu>
        </SidebarGroup>
        {favorites.length > 0 && (
          <ProjectGroup label={t('favorites')} slug={workspace.slug} projects={favorites} pathname={pathname} />
        )}
        <ProjectGroup
          label={t('yourProjects')}
          slug={workspace.slug}
          projects={others}
          pathname={pathname}
          action={
            canCreateProject ? (
              <SidebarGroupAction title={t('createProject')} onClick={() => setCreating(true)}>
                <PlusIcon />
                <span className='sr-only'>{t('createProject')}</span>
              </SidebarGroupAction>
            ) : null
          }
          empty={t('noProjects')}
        />
      </SidebarContent>
      <SidebarFooter>
        <UserMenu user={user} workspaceSlug={workspace.slug} />
      </SidebarFooter>
      <SidebarRail aria-label={t('resizeSidebar')} />
      {canCreateProject && <CreateProjectDialog slug={workspace.slug} open={creating} onOpenChange={setCreating} />}
    </Sidebar>
  )
}

function ProjectGroup({
  label,
  slug,
  projects,
  pathname,
  action,
  empty
}: {
  label: string
  slug: string
  projects: SidebarProject[]
  pathname: string
  action?: React.ReactNode
  empty?: string
}) {
  const t = useTranslations('shell')
  return (
    <SidebarGroup>
      <SidebarGroupLabel>{label}</SidebarGroupLabel>
      {action}
      <SidebarGroupContent>
        <SidebarMenu>
          {projects.length === 0 && empty && (
            <p className='px-2 py-1 text-xs text-muted-foreground group-data-[collapsible=icon]:hidden'>{empty}</p>
          )}
          {projects.map(project => {
            const base = `/${encodeURIComponent(slug)}/projects/${project.id}/`
            const inProject = pathname.startsWith(base) || pathname.startsWith(linkto.projectSettings(slug, project.id))
            const links = [
              { href: linkto.projectIssues(slug, project.id), label: t('workItems'), icon: <KanbanIcon /> },
              ...(project.features.cycles
                ? [{ href: linkto.projectCycles(slug, project.id), label: t('cycles'), icon: <ArrowsClockwiseIcon /> }]
                : []),
              ...(project.features.modules
                ? [{ href: linkto.projectModules(slug, project.id), label: t('modules'), icon: <CubeIcon /> }]
                : []),
              ...(project.features.views
                ? [{ href: linkto.projectViews(slug, project.id), label: t('views'), icon: <StackIcon /> }]
                : []),
              ...(project.features.intake
                ? [{ href: linkto.projectIntake(slug, project.id), label: t('intake'), icon: <TrayIcon /> }]
                : []),
              ...(project.features.pages
                ? [{ href: linkto.projectPages(slug, project.id), label: t('pages'), icon: <FileTextIcon /> }]
                : []),
              { href: linkto.projectSettings(slug, project.id), label: t('settings'), icon: <GearSixIcon /> }
            ]
            return (
              <ProjectCollapsible key={project.id} active={inProject}>
                <SidebarMenuItem>
                  <CollapsibleTrigger
                    render={
                      <SidebarMenuButton tooltip={project.name}>
                        <ProjectLogo logoProps={project.logoProps} identifier={project.identifier} />
                        <span className='truncate'>{project.name}</span>
                        <CaretRightIcon className='ml-auto transition-transform group-data-[open]/collapsible:rotate-90' />
                      </SidebarMenuButton>
                    }
                  />
                  <CollapsibleContent>
                    <SidebarMenuSub>
                      {links.map(link => (
                        <SidebarMenuSubItem key={link.href}>
                          <SidebarMenuSubButton
                            isActive={
                              pathname === link.href.split('?')[0] || pathname.startsWith(`${link.href.split('?')[0]}/`)
                            }
                            render={<Link href={link.href} />}
                          >
                            {link.icon}
                            <span>{link.label}</span>
                          </SidebarMenuSubButton>
                        </SidebarMenuSubItem>
                      ))}
                    </SidebarMenuSub>
                  </CollapsibleContent>
                </SidebarMenuItem>
              </ProjectCollapsible>
            )
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}

function WorkspaceSwitcher({
  workspace,
  workspaces,
  canOpenSettings
}: {
  workspace: SidebarWorkspace
  workspaces: SidebarWorkspace[]
  /** Settings are for workspace admins and members. */
  canOpenSettings: boolean
}) {
  const t = useTranslations('shell')
  const router = useRouter()
  const [, startTransition] = useTransition()

  function open(slug: string) {
    startTransition(async () => {
      await rememberWorkspaceAction(slug)
      router.push(linkto.workspace(slug))
    })
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton size='lg' aria-label={t('switchWorkspace')}>
                <WorkspaceLogo name={workspace.name} className='size-8' />
                <span className='grid flex-1 text-left leading-tight'>
                  <span className='truncate font-semibold'>{workspace.name}</span>
                  <span className='truncate text-xs text-muted-foreground'>{workspace.slug}</span>
                </span>
                <CaretDownIcon className='ml-auto' />
              </SidebarMenuButton>
            }
          />
          <DropdownMenuContent className='w-64' align='start'>
            <DropdownMenuGroup>
              <DropdownMenuLabel>{t('workspaces')}</DropdownMenuLabel>
              {workspaces.map(item => (
                <DropdownMenuItem key={item.id} onClick={() => item.slug !== workspace.slug && open(item.slug)}>
                  <WorkspaceLogo name={item.name} />
                  <span className='truncate'>{item.name}</span>
                  {item.slug === workspace.slug && <CheckIcon className='ml-auto' />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            {canOpenSettings && (
              <DropdownMenuItem onClick={() => router.push(linkto.workspaceSettings(workspace.slug))}>
                <GearSixIcon />
                {t('workspaceSettings')}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={() => router.push(linkto.createWorkspace)}>
              <PlusIcon />
              {t('createWorkspace')}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => router.push(linkto.invitations)}>
              <StarIcon />
              {t('invitations')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}

function UserMenu({ user, workspaceSlug }: { user: SidebarUser; workspaceSlug: string }) {
  const t = useTranslations()
  const locale = useLocale() as Locale
  const router = useRouter()
  const [settingsTab, setSettingsTab] = useState<AccountSettingsTab | null>(null)

  async function signOut() {
    const { error } = await authClient.signOut()
    if (error) return
    forgetVaultOnSignOut()
    router.replace(linkto.login)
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
            <DropdownMenuItem onClick={() => setSettingsTab('profile')}>
              <GearSixIcon />
              {t('accountSettings.open')}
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
        <AccountSettingsDialog
          user={user}
          tab={settingsTab}
          onTabChange={setSettingsTab}
          workspaceSlug={workspaceSlug}
        />
      </SidebarMenuItem>
    </SidebarMenu>
  )
}

/** A project's entries: opened when the user enters the project, then left as the user sets it. */
function ProjectCollapsible({ active, children }: { active: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(active)
  const [wasActive, setWasActive] = useState(active)
  if (active !== wasActive) {
    setWasActive(active)
    if (active) setOpen(true)
  }
  return (
    <Collapsible open={open} onOpenChange={setOpen} className='group/collapsible'>
      {children}
    </Collapsible>
  )
}
