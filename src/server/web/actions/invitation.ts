'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { linkto } from '@/data/linkto'
import { createProjectJoin } from '@/server/project/invite'
import { invalidInput, runAction } from '@/server/web/action'
import { createUserWorkspaceInvitations, respondWorkspaceInvitation } from '@/server/workspace/invite'
import { idParamSchema, type ActionResult } from '@/types/common/schema'

/** Join the chosen workspaces. The last one becomes the workspace `/` opens. */
export async function acceptWorkspaceInvitationsAction(ids: unknown): Promise<ActionResult> {
  const parsed = z.array(idParamSchema).min(1).max(100).safeParse(ids)
  if (!parsed.success) return invalidInput
  const result = await runAction(async (db, actor) => {
    await createUserWorkspaceInvitations(db, actor, parsed.data)
    return undefined
  })
  if (result.ok) revalidatePath(linkto.home, 'layout')
  return result
}

export async function declineWorkspaceInvitationAction(id: unknown): Promise<ActionResult> {
  const parsed = idParamSchema.safeParse(id)
  if (!parsed.success) return invalidInput
  const result = await runAction(async (db, actor) => {
    await respondWorkspaceInvitation(db, actor, parsed.data, false)
    return undefined
  })
  if (result.ok) revalidatePath(linkto.invitations)
  return result
}

const projectInvitationSchema = z.object({
  slug: z.string().min(1).max(48),
  projectId: idParamSchema,
  invitationId: idParamSchema,
  token: z.string().min(1).max(255),
  accepted: z.boolean()
})

/** Accept or decline an emailed project invitation; resolves with the project page to open after accepting. */
export async function respondProjectInvitationAction(input: unknown): Promise<ActionResult<string | null>> {
  const parsed = projectInvitationSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  const { slug, projectId, invitationId, token, accepted } = parsed.data
  const result = await runAction(async (db, actor) => {
    await createProjectJoin(db, actor, slug, projectId, invitationId, { token, accepted })
    return accepted ? linkto.projectIssues(slug, projectId) : null
  })
  if (result.ok) revalidatePath(linkto.home, 'layout')
  return result
}
