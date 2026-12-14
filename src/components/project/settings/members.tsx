'use client'

import { PlusIcon, TrashIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { ConfirmDialog } from '@/components/ui/custom/confirm-dialog'
import { SelectField } from '@/components/ui/custom/select-field'
import { TableLayout } from '@/components/ui/custom/table-layout'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Label } from '@/components/ui/label'
import { MemberAvatar } from '@/components/workspace/logos'
import { useServerAction } from '@/hooks/use-server-action'
import {
  addProjectMembersAction,
  removeProjectMemberAction,
  updateProjectMemberRoleAction
} from '@/server/web/actions/project'
import { EUserRole } from '@/types/permission/schema'

export type ProjectMemberRow = {
  id: number
  memberId: number
  role: number
  name: string
  email: string
  image: string | null
}
export type WorkspaceMemberOption = { memberId: number; name: string; email: string; role: number }

const PAGE_SIZE = 20

export function ProjectMembers({
  slug,
  projectId,
  currentUserId,
  members,
  candidates,
  canManage
}: {
  slug: string
  projectId: number
  currentUserId: number
  members: ProjectMemberRow[]
  candidates: WorkspaceMemberOption[]
  canManage: boolean
}) {
  const t = useTranslations('projectSettings')
  const tc = useTranslations('common')
  const { pending, run } = useServerAction()
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<ProjectMemberRow | null>(null)
  const scope = { slug, projectId }
  const roles = [
    { value: String(EUserRole.ADMIN), label: t('roleAdmin') },
    { value: String(EUserRole.MEMBER), label: t('roleMember') },
    { value: String(EUserRole.GUEST), label: t('roleGuest') }
  ]

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return members.filter(member => !needle || `${member.name} ${member.email}`.toLowerCase().includes(needle))
  }, [members, query])
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const current = Math.min(page, pageCount)
  const rows = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)

  return (
    <div className='space-y-4'>
      <h2 className='text-lg font-semibold'>{t('members')}</h2>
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
          canManage && (
            <Button onClick={() => setAdding(true)} disabled={!candidates.length}>
              <PlusIcon />
              {t('addMembers')}
            </Button>
          )
        }
        pagination={{ page: current, pageCount, onPageChange: setPage }}
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{tc('name')}</TableHead>
              <TableHead className='w-40'>{t('role')}</TableHead>
              {canManage && (
                <TableHead className='w-12'>
                  <span className='sr-only'>{tc('more')}</span>
                </TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(member => (
              <TableRow key={member.id}>
                <TableCell>
                  <div className='flex items-center gap-2'>
                    <MemberAvatar name={member.name} image={member.image} className='size-7 text-xs' />
                    <div className='min-w-0'>
                      <p className='truncate font-medium'>{member.name}</p>
                      <p className='truncate text-xs text-muted-foreground'>{member.email}</p>
                    </div>
                  </div>
                </TableCell>
                <TableCell>
                  {canManage && member.memberId !== currentUserId ? (
                    <SelectField
                      aria-label={t('roleOf', { name: member.name })}
                      value={String(member.role)}
                      disabled={pending}
                      onValueChange={value => run(() => updateProjectMemberRoleAction(scope, member.id, Number(value)))}
                      items={roles}
                    />
                  ) : (
                    roles.find(role => role.value === String(member.role))?.label
                  )}
                </TableCell>
                {canManage && (
                  <TableCell>
                    {member.memberId !== currentUserId && (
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
            ))}
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={3} className='py-8 text-center text-muted-foreground'>
                  {tc('noResults')}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableLayout>
      <AddMembersDialog
        open={adding}
        onOpenChange={setAdding}
        candidates={candidates}
        roles={roles}
        pending={pending}
        onSubmit={members =>
          run(
            () => addProjectMembersAction(scope, { members }),
            () => setAdding(false)
          )
        }
      />
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={open => !open && setRemoving(null)}
        title={t('removeMember', { name: removing?.name ?? '' })}
        description={t('removeMemberDescription')}
        confirmLabel={tc('remove')}
        pending={pending}
        onConfirm={() =>
          removing &&
          run(
            () => removeProjectMemberAction(scope, removing.id),
            () => setRemoving(null)
          )
        }
      />
    </div>
  )
}

function AddMembersDialog({
  open,
  onOpenChange,
  candidates,
  roles,
  pending,
  onSubmit
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  candidates: WorkspaceMemberOption[]
  roles: { value: string; label: string }[]
  pending: boolean
  onSubmit: (members: { memberId: number; role: number }[]) => void
}) {
  const t = useTranslations('projectSettings')
  const tc = useTranslations('common')
  const [chosen, setChosen] = useState<Record<number, string>>({})
  const selected = Object.entries(chosen)

  return (
    <Dialog
      open={open}
      onOpenChange={next => {
        if (!next) setChosen({})
        onOpenChange(next)
      }}
    >
      <DialogContent className='sm:max-w-lg'>
        <DialogHeader>
          <DialogTitle>{t('addMembers')}</DialogTitle>
        </DialogHeader>
        <ul className='max-h-80 space-y-1 overflow-y-auto'>
          {candidates.map(candidate => {
            const checked = candidate.memberId in chosen
            // A guest of the workspace can only be a guest of the project.
            const options =
              candidate.role === EUserRole.GUEST ? roles.filter(role => role.value === String(EUserRole.GUEST)) : roles
            return (
              <li key={candidate.memberId} className='flex items-center gap-3 rounded-md px-1 py-1'>
                <Checkbox
                  id={`candidate-${candidate.memberId}`}
                  checked={checked}
                  onCheckedChange={value =>
                    setChosen(previous => {
                      const next = { ...previous }
                      if (value)
                        next[candidate.memberId] =
                          candidate.role === EUserRole.GUEST ? String(EUserRole.GUEST) : String(EUserRole.MEMBER)
                      else delete next[candidate.memberId]
                      return next
                    })
                  }
                />
                <Label
                  htmlFor={`candidate-${candidate.memberId}`}
                  className='min-w-0 flex-1 flex-col items-stretch gap-0 font-normal leading-normal'
                >
                  <span className='block truncate text-sm font-medium'>{candidate.name}</span>
                  <span className='block truncate text-xs text-muted-foreground'>{candidate.email}</span>
                </Label>
                {checked && (
                  <SelectField
                    aria-label={t('roleOf', { name: candidate.name })}
                    className='w-32'
                    value={chosen[candidate.memberId]}
                    onValueChange={value => setChosen(previous => ({ ...previous, [candidate.memberId]: value }))}
                    items={options}
                  />
                )}
              </li>
            )
          })}
        </ul>
        <DialogFooter>
          <Button variant='secondary' onClick={() => onOpenChange(false)}>
            {tc('cancel')}
          </Button>
          <Button
            disabled={pending || !selected.length}
            onClick={() =>
              onSubmit(selected.map(([memberId, role]) => ({ memberId: Number(memberId), role: Number(role) })))
            }
          >
            {tc('add')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
