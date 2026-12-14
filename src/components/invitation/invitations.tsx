'use client'

import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Link } from '@/components/ui/custom/link'
import { Label } from '@/components/ui/label'
import { Item, ItemGroup } from '@/components/ui/item'
import { WorkspaceLogo } from '@/components/workspace/logos'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import {
  acceptWorkspaceInvitationsAction,
  declineWorkspaceInvitationAction,
  respondProjectInvitationAction
} from '@/server/web/actions/invitation'
import { EUserRole } from '@/types/permission/schema'

type WorkspaceInvitation = { id: number; workspaceName: string; workspaceSlug: string; role: number }

/** Choose the workspaces to join. Declining one removes it from the list. */
export function WorkspaceInvitations({ invitations }: { invitations: WorkspaceInvitation[] }) {
  const t = useTranslations('invitation')
  const tp = useTranslations('projectSettings')
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [chosen, setChosen] = useState<Set<number>>(() => new Set(invitations.map(item => item.id)))
  const roleName = (role: number) =>
    role === EUserRole.ADMIN ? tp('roleAdmin') : role === EUserRole.MEMBER ? tp('roleMember') : tp('roleGuest')

  if (!invitations.length)
    return (
      <div className='space-y-3'>
        <p className='text-sm text-muted-foreground'>{t('none')}</p>
        <Button variant='secondary' nativeButton={false} render={<Link href={linkto.createWorkspace} />}>
          {t('createWorkspace')}
        </Button>
      </div>
    )

  return (
    <div className='space-y-4'>
      <ItemGroup render={<ul />} className='gap-0 rounded-lg border'>
        {invitations.map(item => (
          <Item render={<li />} variant='row' key={item.id} className='gap-3 py-2 flex-nowrap'>
            <Checkbox
              id={`invitation-${item.id}`}
              checked={chosen.has(item.id)}
              onCheckedChange={checked =>
                setChosen(previous => {
                  const next = new Set(previous)
                  if (checked) next.add(item.id)
                  else next.delete(item.id)
                  return next
                })
              }
            />
            <Label htmlFor={`invitation-${item.id}`} className='min-w-0 flex-1 font-normal leading-normal'>
              <WorkspaceLogo name={item.workspaceName} />
              <span className='min-w-0'>
                <span className='block truncate text-sm font-medium'>{item.workspaceName}</span>
                <span className='block text-xs text-muted-foreground'>{roleName(item.role)}</span>
              </span>
            </Label>
            <Button
              size='sm'
              variant='destructive'
              disabled={pending}
              onClick={() => run(() => declineWorkspaceInvitationAction(item.id))}
            >
              {t('decline')}
            </Button>
          </Item>
        ))}
      </ItemGroup>
      <Button
        disabled={pending || !chosen.size}
        onClick={() =>
          run(
            () => acceptWorkspaceInvitationsAction([...chosen]),
            () => router.push(linkto.home)
          )
        }
      >
        {t('accept', { count: chosen.size })}
      </Button>
    </div>
  )
}

export function ProjectInvitation({
  invitation
}: {
  invitation: {
    id: number
    token: string
    responded: boolean
    projectId: number
    projectName: string
    workspaceName: string
    workspaceSlug: string
  }
}) {
  const t = useTranslations('invitation')
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [declined, setDeclined] = useState(false)
  if (invitation.responded || declined)
    return <p className='text-sm text-muted-foreground'>{declined ? t('declined') : t('responded')}</p>
  const respond = (accepted: boolean) =>
    run(
      () =>
        respondProjectInvitationAction({
          slug: invitation.workspaceSlug,
          projectId: invitation.projectId,
          invitationId: invitation.id,
          token: invitation.token,
          accepted
        }),
      href => (href ? router.push(href) : setDeclined(true))
    )
  return (
    <div className='space-y-4'>
      <p className='text-sm'>
        {t.rich('projectQuestion', {
          project: invitation.projectName,
          workspace: invitation.workspaceName,
          b: chunks => <strong>{chunks}</strong>
        })}
      </p>
      <div className='flex gap-2'>
        <Button disabled={pending} onClick={() => respond(true)}>
          {t('join')}
        </Button>
        <Button variant='destructive' disabled={pending} onClick={() => respond(false)}>
          {t('decline')}
        </Button>
      </div>
    </div>
  )
}
