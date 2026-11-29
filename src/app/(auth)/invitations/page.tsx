import { Suspense } from 'react'
import { getTranslations } from 'next-intl/server'
import { ProjectInvitation, WorkspaceInvitations } from '@/components/invitation/invitations'
import { getDb } from '@/db/client'
import { ServiceError } from '@/server/common/errors'
import { getProjectJoin } from '@/server/project/invite'
import { requireWebActor } from '@/server/web/context'
import { listPendingWorkspaceInvitations } from '@/server/workspace/invite'
import { firstParam, idParamSchema } from '@/types/common/schema'

/**
 * Plane's `/invitations`: the workspace invitations sent to the user's email. The project invitation email also
 * links here, with `slug`, `project_id`, `invitation_id` and `token` in the query.
 */
async function InvitationsContent({ searchParams }: PageProps<'/invitations'>) {
  await requireWebActor()
  const [query, t] = await Promise.all([searchParams, getTranslations('invitation')])
  const slug = firstParam(query.slug)
  const projectId = idParamSchema.safeParse(firstParam(query.project_id))
  const invitationId = idParamSchema.safeParse(firstParam(query.invitation_id))
  const token = firstParam(query.token)
  const expected = (error: unknown) => {
    if (error instanceof ServiceError) return null
    throw error
  }

  if (slug || query.project_id || query.invitation_id || token) {
    const invitation =
      slug && token && projectId.success && invitationId.success
        ? await getProjectJoin(getDb(), slug, projectId.data, invitationId.data, token).catch(expected)
        : null
    return (
      <main className='mx-auto w-full max-w-md space-y-5 px-5 py-12'>
        <h1 className='text-2xl font-semibold'>{t('projectTitle')}</h1>
        {invitation && token ? (
          <ProjectInvitation
            invitation={{
              id: invitation.id,
              token,
              responded: Boolean(invitation.respondedAt),
              projectId: invitation.project.id,
              projectName: invitation.project.name,
              workspaceName: invitation.workspace.name,
              workspaceSlug: invitation.workspace.slug
            }}
          />
        ) : (
          <p role='alert' className='text-sm text-muted-foreground'>
            {t('notFound')}
          </p>
        )}
      </main>
    )
  }

  const actor = await requireWebActor()
  const pending = await listPendingWorkspaceInvitations(getDb(), actor).catch((error: unknown) => {
    if (error instanceof ServiceError && error.code === 'EMAIL_NOT_VERIFIED') return 'unverified' as const
    throw error
  })
  return (
    <main className='mx-auto w-full max-w-md space-y-5 px-5 py-12'>
      <div className='space-y-1'>
        <h1 className='text-2xl font-semibold'>{t('title')}</h1>
        <p className='text-sm text-muted-foreground'>{t('description')}</p>
      </div>
      {pending === 'unverified' ? (
        <p role='alert' className='text-sm text-destructive'>
          {t('unverified')}
        </p>
      ) : (
        <WorkspaceInvitations
          invitations={pending.map(item => ({
            id: item.id,
            workspaceName: item.workspaceName,
            workspaceSlug: item.workspaceSlug,
            role: item.role
          }))}
        />
      )}
    </main>
  )
}

export default function InvitationsPage(props: PageProps<'/invitations'>) {
  return (
    <Suspense>
      <InvitationsContent {...props} />
    </Suspense>
  )
}
