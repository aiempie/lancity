'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { linkto } from '@/data/linkto'
import { updateProfile } from '@/server/identity/service'
import { ServiceError } from '@/server/common/errors'
import { invalidInput, runAction } from '@/server/web/action'
import {
  createWorkspaceInvitations,
  deleteWorkspaceInvitation,
  updateWorkspaceInvitation
} from '@/server/workspace/invite'
import { leaveWorkspaceMember, removeWorkspaceMember, updateWorkspaceMember } from '@/server/workspace/member'
import { enqueueWorkspaceInvitationEmails, enqueueWorkspaceSeed } from '@/server/workspace/jobs'
import { createWorkspaceWithSeed } from '@/server/workspace/seed'
import { deleteWorkspace, getWorkspace, updateWorkspace } from '@/server/workspace/service'
import type { Actor } from '@/types/auth/schema'
import { idParamSchema, type ActionResult } from '@/types/common/schema'
import type { LancityDb } from '@/types/database/schema'
import { EUserRole } from '@/types/permission/schema'
import {
  createWorkspaceInputSchema,
  createWorkspaceInvitationsBulkSchema,
  updateWorkspaceInputSchema
} from '@/types/workspace/schema'

export async function createWorkspaceAction(input: { name: string; slug: string }): Promise<ActionResult<string>> {
  const parsed = createWorkspaceInputSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  const result = await runAction(async (db, actor) => {
    const workspace = await createWorkspaceWithSeed(db, actor, parsed.data, enqueueWorkspaceSeed)
    await updateProfile(actor, { last_workspace_id: workspace.id })
    return workspace.slug
  })
  if (result.ok) revalidatePath(linkto.home, 'layout')
  return result
}

/** Remember the workspace the user switched to, so `/` opens it next time. */
export async function rememberWorkspaceAction(slug: string): Promise<ActionResult> {
  if (typeof slug !== 'string' || !slug) return invalidInput
  return runAction(async (db, actor) => {
    const { workspace } = await getWorkspace(db, actor, slug)
    await updateProfile(actor, { last_workspace_id: workspace.id })
    return undefined
  })
}

const slugSchema = z.string().min(1).max(48)
const roleSchema = z.literal([EUserRole.GUEST, EUserRole.MEMBER, EUserRole.ADMIN])

async function onWorkspace<T>(
  slug: unknown,
  fn: (db: LancityDb, actor: Actor, slug: string) => Promise<T>
): Promise<ActionResult<T>> {
  const parsed = slugSchema.safeParse(slug)
  if (!parsed.success) return invalidInput
  const result = await runAction((db, actor) => fn(db, actor, parsed.data))
  if (result.ok) revalidatePath(linkto.workspace(parsed.data), 'layout')
  return result
}

/** Rename the workspace or change its URL, time zone or size; returns the slug it now has. */
export async function updateWorkspaceAction(slug: unknown, input: unknown): Promise<ActionResult<string>> {
  const parsed = updateWorkspaceInputSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  const result = await onWorkspace(
    slug,
    async (db, actor, s) => (await updateWorkspace(db, actor, s, parsed.data)).slug
  )
  if (result.ok) revalidatePath(linkto.home, 'layout')
  return result
}

/** Delete the workspace after the user typed its name, as upstream asks. */
export async function deleteWorkspaceAction(slug: unknown, confirmation: unknown): Promise<ActionResult> {
  return onWorkspace(slug, async (db, actor, s) => {
    const { workspace } = await getWorkspace(db, actor, s, EUserRole.ADMIN)
    if (confirmation !== workspace.name) throw new ServiceError(400, 'VALIDATION_ERROR', 'Confirmation does not match')
    await deleteWorkspace(db, actor, s)
    return undefined
  })
}

export async function updateWorkspaceMemberRoleAction(
  slug: unknown,
  memberId: unknown,
  role: unknown
): Promise<ActionResult> {
  const id = idParamSchema.safeParse(memberId)
  const parsedRole = roleSchema.safeParse(role)
  if (!id.success || !parsedRole.success) return invalidInput
  return onWorkspace(slug, async (db, actor, s) => {
    await updateWorkspaceMember(db, actor, s, id.data, parsedRole.data)
    return undefined
  })
}

export async function removeWorkspaceMemberAction(slug: unknown, memberId: unknown): Promise<ActionResult> {
  const id = idParamSchema.safeParse(memberId)
  if (!id.success) return invalidInput
  return onWorkspace(slug, async (db, actor, s) => {
    await removeWorkspaceMember(db, actor, s, id.data)
    return undefined
  })
}

/** Leave the workspace. The service refuses the owner, the last admin and a project's sole admin. */
export async function leaveWorkspaceAction(slug: unknown): Promise<ActionResult> {
  const result = await onWorkspace(slug, async (db, actor, s) => {
    await leaveWorkspaceMember(db, actor, s)
    return undefined
  })
  if (result.ok) revalidatePath(linkto.home, 'layout')
  return result
}

/** Invite people by e-mail; the invitation mails go out as background jobs like the API. */
export async function inviteWorkspaceMembersAction(slug: unknown, input: unknown): Promise<ActionResult> {
  const parsed = createWorkspaceInvitationsBulkSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return onWorkspace(slug, async (db, actor, s) => {
    const created = await createWorkspaceInvitations(db, actor, s, parsed.data)
    await enqueueWorkspaceInvitationEmails(
      created.map(invite => invite.id),
      actor.userId
    )
    return undefined
  })
}

export async function updateWorkspaceInvitationAction(
  slug: unknown,
  invitationId: unknown,
  role: unknown
): Promise<ActionResult> {
  const id = idParamSchema.safeParse(invitationId)
  const parsedRole = roleSchema.safeParse(role)
  if (!id.success || !parsedRole.success) return invalidInput
  return onWorkspace(slug, async (db, actor, s) => {
    await updateWorkspaceInvitation(db, actor, s, id.data, parsedRole.data)
    return undefined
  })
}

export async function deleteWorkspaceInvitationAction(slug: unknown, invitationId: unknown): Promise<ActionResult> {
  const id = idParamSchema.safeParse(invitationId)
  if (!id.success) return invalidInput
  return onWorkspace(slug, async (db, actor, s) => {
    await deleteWorkspaceInvitation(db, actor, s, id.data)
    return undefined
  })
}
