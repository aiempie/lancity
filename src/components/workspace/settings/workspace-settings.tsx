'use client'

import { PlusIcon, TrashIcon, XIcon } from '@phosphor-icons/react'
import { usePathname } from 'next/navigation'
import { useFormatter, useTranslations } from 'next-intl'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { OptionPicker } from '@/components/issue/pickers'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/custom/confirm-dialog'
import { Link } from '@/components/ui/custom/link'
import { SelectField } from '@/components/ui/custom/select-field'
import { TableLayout } from '@/components/ui/custom/table-layout'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Item, ItemGroup } from '@/components/ui/item'
import { MemberAvatar } from '@/components/workspace/logos'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { cn } from '@/lib/utils'
import {
  deleteWorkspaceAction,
  deleteWorkspaceInvitationAction,
  inviteWorkspaceMembersAction,
  leaveWorkspaceAction,
  removeWorkspaceMemberAction,
  updateWorkspaceAction,
  updateWorkspaceInvitationAction,
  updateWorkspaceMemberRoleAction
} from '@/server/web/actions/workspace'
import type {
  WorkspaceGeneral,
  WorkspaceInvitationRow,
  WorkspaceMemberRow,
  WorkspaceSettingsTab
} from '@/types/issue/view-schema'
import { EUserRole } from '@/types/permission/schema'

/** Organization size options. */
const ORGANIZATION_SIZES = ['Just myself', '2-10', '11-50', '51-200', '201-500', '500+'] as const

export function WorkspaceSettingsNav({ slug, tabs }: { slug: string; tabs: WorkspaceSettingsTab[] }) {
  const t = useTranslations('workspaceSettings')
  const pathname = usePathname()
  return (
    <nav aria-label={t('title')} className='flex shrink-0 gap-1 overflow-x-auto md:w-48 md:flex-col'>
      {tabs.map(tab => {
        const href = linkto.workspaceSettings(slug, tab)
        return (
          <Link
            key={tab}
            href={href}
            aria-current={pathname === href ? 'page' : undefined}
            className={cn(
              'rounded-md px-2.5 py-1.5 text-sm whitespace-nowrap text-muted-foreground hover:bg-muted hover:text-foreground',
              pathname === href && 'bg-muted font-medium text-foreground'
            )}
          >
            {t(`tab.${tab}`)}
          </Link>
        )
      })}
    </nav>
  )
}

export function useRoleItems() {
  const t = useTranslations('workspaceSettings')
  return [
    { value: String(EUserRole.ADMIN), label: t('role.admin') },
    { value: String(EUserRole.MEMBER), label: t('role.member') },
    { value: String(EUserRole.GUEST), label: t('role.guest') }
  ]
}

/** Name, URL, time zone and size; then leave or delete. Only admins can edit. */
export function WorkspaceGeneralForm({
  workspace,
  canEdit,
  timezones
}: {
  workspace: WorkspaceGeneral
  canEdit: boolean
  timezones: { value: string; label: string; keywords?: string[] }[]
}) {
  const t = useTranslations('workspaceSettings')
  const tc = useTranslations('common')
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [name, setName] = useState(workspace.name)
  const [slug, setSlug] = useState(workspace.slug)
  const [timezone, setTimezone] = useState(workspace.timezone)
  const [size, setSize] = useState(workspace.organizationSize ?? '')
  const [dialog, setDialog] = useState<'delete' | 'leave' | null>(null)
  const [confirmation, setConfirmation] = useState('')
  const zoneItems = useMemo(
    () =>
      timezones.some(zone => zone.value === timezone)
        ? timezones
        : [{ value: timezone, label: timezone }, ...timezones],
    [timezones, timezone]
  )
  const timezoneLabel = zoneItems.find(zone => zone.value === timezone)?.label ?? timezone

  return (
    <div className='space-y-10'>
      <form
        className='space-y-4'
        onSubmit={event => {
          event.preventDefault()
          const input = {
            ...(name.trim() !== workspace.name && { name: name.trim() }),
            ...(slug !== workspace.slug && { slug }),
            ...(timezone !== workspace.timezone && { timezone }),
            ...(size !== (workspace.organizationSize ?? '') && { organizationSize: size || null })
          }
          if (!Object.keys(input).length) return
          run(
            () => updateWorkspaceAction(workspace.slug, input),
            nextSlug => {
              toast.success(t('saved'))
              if (nextSlug !== workspace.slug) router.replace(linkto.workspaceSettings(nextSlug))
            }
          )
        }}
      >
        <h2 className='text-lg font-semibold'>{t('tab.general')}</h2>
        <div className='space-y-1.5'>
          <Label htmlFor='workspace-name'>{t('name')}</Label>
          <Input
            id='workspace-name'
            required
            maxLength={80}
            disabled={!canEdit}
            value={name}
            onChange={e => setName(e.target.value)}
          />
        </div>
        <div className='space-y-1.5'>
          <Label htmlFor='workspace-slug'>{t('url')}</Label>
          <div className='flex items-center gap-1 text-sm'>
            <span className='text-muted-foreground'>/</span>
            <Input
              id='workspace-slug'
              required
              maxLength={48}
              pattern='[a-zA-Z0-9_\-]+'
              disabled={!canEdit}
              value={slug}
              onChange={e => setSlug(e.target.value.replace(/[^a-zA-Z0-9_-]/g, '-'))}
            />
          </div>
          <p className='text-xs text-muted-foreground'>{t('urlHint')}</p>
        </div>
        <div className='grid gap-4 sm:grid-cols-2'>
          <div className='space-y-1.5'>
            <p className='text-sm font-medium'>{t('timezone')}</p>
            <OptionPicker
              appearance='field'
              label={`${t('timezone')}: ${timezoneLabel}`}
              searchPlaceholder={t('searchTimezone')}
              disabled={!canEdit}
              selected={[timezone]}
              items={zoneItems}
              onChange={([value]) => value && setTimezone(value)}
              trigger={<span className='truncate'>{timezoneLabel}</span>}
            />
          </div>
          <div className='space-y-1.5'>
            <Label htmlFor='workspace-size'>{t('size')}</Label>
            <SelectField
              id='workspace-size'
              disabled={!canEdit}
              value={size}
              onValueChange={setSize}
              items={[
                { value: '', label: tc('none') },
                ...ORGANIZATION_SIZES.map(value => ({ value, label: t(`sizes.${value}`) }))
              ]}
            />
          </div>
        </div>
        {canEdit && (
          <Button type='submit' disabled={pending || !name.trim() || !slug}>
            {tc('save')}
          </Button>
        )}
      </form>

      <section aria-labelledby='workspace-danger' className='space-y-3 rounded-lg border border-destructive/40 p-4'>
        <h2 id='workspace-danger' className='font-semibold'>
          {t('dangerZone')}
        </h2>
        {!workspace.isOwner && (
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <p className='text-sm text-muted-foreground'>{t('leaveDescription')}</p>
            <Button variant='destructive' onClick={() => setDialog('leave')}>
              {t('leave')}
            </Button>
          </div>
        )}
        {canEdit && (
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <p className='text-sm text-muted-foreground'>{t('deleteDescription')}</p>
            <Button
              variant='destructive'
              onClick={() => {
                setConfirmation('')
                setDialog('delete')
              }}
            >
              {t('delete')}
            </Button>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={dialog === 'leave'}
        onOpenChange={open => !open && setDialog(null)}
        title={t('leaveTitle', { name: workspace.name })}
        description={t('leaveDescription')}
        confirmLabel={t('leave')}
        pending={pending}
        onConfirm={() =>
          run(
            () => leaveWorkspaceAction(workspace.slug),
            () => router.push(linkto.home)
          )
        }
      />
      <Dialog open={dialog === 'delete'} onOpenChange={open => !open && setDialog(null)}>
        <DialogContent className='sm:max-w-md'>
          <form
            className='space-y-4'
            onSubmit={event => {
              event.preventDefault()
              run(
                () => deleteWorkspaceAction(workspace.slug, confirmation),
                () => router.push(linkto.home)
              )
            }}
          >
            <DialogHeader>
              <DialogTitle>{t('deleteTitle', { name: workspace.name })}</DialogTitle>
              <DialogDescription>{t('deleteWarning')}</DialogDescription>
            </DialogHeader>
            <div className='space-y-1.5'>
              <Label htmlFor='workspace-delete-confirm'>{t('deleteConfirm', { name: workspace.name })}</Label>
              <Input
                id='workspace-delete-confirm'
                autoComplete='off'
                value={confirmation}
                onChange={e => setConfirmation(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type='button' variant='secondary' onClick={() => setDialog(null)}>
                {tc('cancel')}
              </Button>
              <Button type='submit' variant='destructive' disabled={pending || confirmation !== workspace.name}>
                {t('delete')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

const PAGE_SIZE = 20

/** Members with their role, pending invitations, and the invite dialog. */
export function WorkspaceMembers({
  slug,
  currentUserId,
  currentRole,
  members,
  invitations
}: {
  slug: string
  currentUserId: number
  currentRole: number
  members: WorkspaceMemberRow[]
  invitations: WorkspaceInvitationRow[]
}) {
  const t = useTranslations('workspaceSettings')
  const tc = useTranslations('common')
  const format = useFormatter()
  const roles = useRoleItems()
  const { pending, run } = useServerAction()
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [inviting, setInviting] = useState(false)
  const [removing, setRemoving] = useState<WorkspaceMemberRow | null>(null)
  const isAdmin = currentRole === EUserRole.ADMIN
  // Nobody grants a role above their own.
  const grantable = roles.filter(role => Number(role.value) <= currentRole)

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return members.filter(member => !needle || `${member.name} ${member.email}`.toLowerCase().includes(needle))
  }, [members, query])
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const current = Math.min(page, pageCount)
  const rows = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)

  return (
    <div className='space-y-8'>
      <section aria-labelledby='workspace-members' className='space-y-4'>
        <h2 id='workspace-members' className='text-lg font-semibold'>
          {t('tab.members')}
        </h2>
        <TableLayout
          search={{
            value: query,
            onChange: value => {
              setQuery(value)
              setPage(1)
            },
            placeholder: t('searchMembers')
          }}
          actions={
            <Button onClick={() => setInviting(true)}>
              <PlusIcon />
              {t('invite')}
            </Button>
          }
          pagination={{ page: current, pageCount, onPageChange: setPage }}
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{tc('name')}</TableHead>
                <TableHead className='w-40'>{t('roleLabel')}</TableHead>
                <TableHead className='hidden w-36 sm:table-cell'>{t('joined')}</TableHead>
                {isAdmin && (
                  <TableHead className='w-12'>
                    <span className='sr-only'>{tc('more')}</span>
                  </TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(member => {
                const self = member.memberId === currentUserId
                return (
                  <TableRow key={member.id}>
                    <TableCell>
                      <div className='flex items-center gap-2'>
                        <MemberAvatar name={member.name} image={member.image} className='size-7 text-xs' />
                        <div className='min-w-0'>
                          <p className='truncate font-medium'>
                            {member.name}
                            {self && <span className='ml-1 text-xs text-muted-foreground'>({t('you')})</span>}
                          </p>
                          <p className='truncate text-xs text-muted-foreground'>{member.email}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      {isAdmin && !self ? (
                        <SelectField
                          aria-label={t('roleOf', { name: member.name })}
                          value={String(member.role)}
                          disabled={pending}
                          onValueChange={value =>
                            run(() => updateWorkspaceMemberRoleAction(slug, member.id, Number(value)))
                          }
                          items={roles}
                        />
                      ) : (
                        roles.find(role => role.value === String(member.role))?.label
                      )}
                    </TableCell>
                    <TableCell className='hidden text-sm text-muted-foreground sm:table-cell'>
                      {member.joinedAt && format.dateTime(new Date(member.joinedAt), { dateStyle: 'medium' })}
                    </TableCell>
                    {isAdmin && (
                      <TableCell>
                        {!self && (
                          <Button
                            size='icon-sm'
                            variant='destructive'
                            aria-label={t('removeMember', { name: member.name })}
                            onClick={() => setRemoving(member)}
                          >
                            <TrashIcon />
                          </Button>
                        )}
                      </TableCell>
                    )}
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </TableLayout>
      </section>

      <section aria-labelledby='workspace-invitations' className='space-y-3'>
        <h2 id='workspace-invitations' className='text-lg font-semibold'>
          {t('pendingInvitations')}
        </h2>
        {invitations.length === 0 ? (
          <p className='text-sm text-muted-foreground'>{t('noInvitations')}</p>
        ) : (
          <ItemGroup render={<ul />} className='gap-0 rounded-lg border'>
            {invitations.map(invite => (
              <Item render={<li />} variant='row' key={invite.id} className='gap-3 py-2'>
                <span className='min-w-0 flex-1 truncate text-sm'>{invite.email}</span>
                <span className='text-xs text-muted-foreground'>
                  {format.dateTime(new Date(invite.createdAt), { dateStyle: 'medium' })}
                </span>
                <SelectField
                  aria-label={t('roleOf', { name: invite.email })}
                  className='w-36'
                  value={String(invite.role)}
                  disabled={pending}
                  onValueChange={value => run(() => updateWorkspaceInvitationAction(slug, invite.id, Number(value)))}
                  items={grantable}
                />
                <Button
                  size='icon-sm'
                  variant='destructive'
                  aria-label={t('cancelInvitation', { email: invite.email })}
                  disabled={pending}
                  onClick={() => run(() => deleteWorkspaceInvitationAction(slug, invite.id))}
                >
                  <XIcon />
                </Button>
              </Item>
            ))}
          </ItemGroup>
        )}
      </section>

      {inviting && <InviteDialog slug={slug} roles={grantable} onClose={() => setInviting(false)} />}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={open => !open && setRemoving(null)}
        title={t('removeTitle', { name: removing?.name ?? '' })}
        description={t('removeDescription')}
        confirmLabel={tc('delete')}
        pending={pending}
        onConfirm={() =>
          removing &&
          run(
            () => removeWorkspaceMemberAction(slug, removing.id),
            () => setRemoving(null)
          )
        }
      />
    </div>
  )
}

/** Invite form: one row per address, each with its role. */
function InviteDialog({
  slug,
  roles,
  onClose
}: {
  slug: string
  roles: { value: string; label: string }[]
  onClose: () => void
}) {
  const t = useTranslations('workspaceSettings')
  const tc = useTranslations('common')
  const { pending, run } = useServerAction()
  const [rows, setRows] = useState([{ email: '', role: String(EUserRole.MEMBER) }])
  const valid = rows.filter(row => row.email.trim())
  const update = (index: number, patch: Partial<(typeof rows)[number]>) =>
    setRows(now => now.map((row, i) => (i === index ? { ...row, ...patch } : row)))
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className='sm:max-w-lg'>
        <form
          className='space-y-4'
          onSubmit={event => {
            event.preventDefault()
            run(
              () =>
                inviteWorkspaceMembersAction(slug, {
                  emails: valid.map(row => ({ email: row.email.trim().toLowerCase(), role: Number(row.role) }))
                }),
              () => {
                toast.success(t('invited', { count: valid.length }))
                onClose()
              }
            )
          }}
        >
          <DialogHeader>
            <DialogTitle>{t('invite')}</DialogTitle>
            <DialogDescription>{t('inviteDescription')}</DialogDescription>
          </DialogHeader>
          <ul className='space-y-2'>
            {rows.map((row, index) => (
              <li key={index} className='flex items-center gap-2'>
                <Input
                  type='email'
                  aria-label={t('emailN', { n: index + 1 })}
                  placeholder='name@company.com'
                  value={row.email}
                  autoFocus={index === rows.length - 1}
                  onChange={e => update(index, { email: e.target.value })}
                />
                <SelectField
                  aria-label={t('roleN', { n: index + 1 })}
                  className='w-32 shrink-0'
                  value={row.role}
                  onValueChange={role => update(index, { role })}
                  items={roles}
                />
                {rows.length > 1 && (
                  <Button
                    type='button'
                    size='icon-sm'
                    variant='ghost'
                    aria-label={t('removeRow', { n: index + 1 })}
                    onClick={() => setRows(now => now.filter((_, i) => i !== index))}
                  >
                    <XIcon />
                  </Button>
                )}
              </li>
            ))}
          </ul>
          <Button
            type='button'
            size='sm'
            variant='ghost'
            disabled={rows.length >= 20}
            onClick={() => setRows(now => [...now, { email: '', role: String(EUserRole.MEMBER) }])}
          >
            <PlusIcon />
            {t('addAnother')}
          </Button>
          <DialogFooter>
            <Button type='button' variant='secondary' onClick={onClose}>
              {tc('cancel')}
            </Button>
            <Button type='submit' disabled={pending || valid.length === 0}>
              {t('sendInvitations')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
