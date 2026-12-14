'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { linkto } from '@/data/linkto'
import { createLabel, deleteLabel, updateLabel } from '@/server/issue/label'
import { createState, deleteState, markAsDefaultState, updateState } from '@/server/issue/state'
import {
  createProjectMember,
  deleteProjectMember,
  joinProject,
  leaveProject,
  patchProjectMember
} from '@/server/project/member'
import {
  createProject,
  createProjectArchiveUnarchive,
  createProjectFavorites,
  deleteProject,
  deleteProjectArchiveUnarchive,
  deleteProjectFavorites,
  updateProject
} from '@/server/project/service'
import { invalidInput, runAction } from '@/server/web/action'
import type { Actor } from '@/types/auth/schema'
import { idParamSchema, type ActionResult } from '@/types/common/schema'
import {
  createLabelInputSchema,
  createStateInputSchema,
  updateLabelInputSchema,
  updateStateInputSchema
} from '@/types/issue/schema'
import type { LancityDb } from '@/types/database/schema'
import { EUserRole } from '@/types/permission/schema'
import { addProjectMembersSchema, createProjectSchema, updateProjectSchema } from '@/types/project/schema'

const slugSchema = z.string().min(1).max(48)
const scopeSchema = z.object({ slug: slugSchema, projectId: idParamSchema })
type Scope = { slug: string; projectId: number | string }

/** Re-render every page of the workspace, including the sidebar project list. */
function refreshWorkspace(slug: string) {
  revalidatePath(linkto.workspace(slug), 'layout')
}

async function inProject<T>(
  scope: Scope,
  fn: (db: LancityDb, actor: Actor, slug: string, projectId: number) => Promise<T>
): Promise<ActionResult<T>> {
  const parsed = scopeSchema.safeParse(scope)
  if (!parsed.success) return invalidInput
  const { slug, projectId } = parsed.data
  const result = await runAction((db, actor) => fn(db, actor, slug, projectId))
  if (result.ok) refreshWorkspace(slug)
  return result
}

export async function createProjectAction(slug: string, input: unknown): Promise<ActionResult<number>> {
  const parsedSlug = slugSchema.safeParse(slug)
  const parsed = createProjectSchema.safeParse(input)
  if (!parsedSlug.success || !parsed.success) return invalidInput
  const result = await runAction(async (db, actor) => (await createProject(db, actor, parsedSlug.data, parsed.data)).id)
  if (result.ok) refreshWorkspace(parsedSlug.data)
  return result
}

export async function updateProjectAction(scope: Scope, input: unknown): Promise<ActionResult> {
  const parsed = updateProjectSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return inProject(scope, async (db, actor, slug, projectId) => {
    await updateProject(db, actor, slug, projectId, parsed.data)
    return undefined
  })
}

export async function deleteProjectAction(scope: Scope): Promise<ActionResult> {
  return inProject(scope, async (db, actor, slug, projectId) => {
    await deleteProject(db, actor, slug, projectId)
    return undefined
  })
}

export async function setProjectFavoriteAction(scope: Scope, favorite: boolean): Promise<ActionResult> {
  return inProject(scope, async (db, actor, slug, projectId) => {
    await (favorite ? createProjectFavorites : deleteProjectFavorites)(db, actor, slug, projectId)
    return undefined
  })
}

export async function setProjectArchivedAction(scope: Scope, archived: boolean): Promise<ActionResult> {
  return inProject(scope, async (db, actor, slug, projectId) => {
    await (archived ? createProjectArchiveUnarchive : deleteProjectArchiveUnarchive)(db, actor, slug, projectId)
    return undefined
  })
}

export async function joinProjectAction(scope: Scope): Promise<ActionResult> {
  return inProject(scope, async (db, actor, slug, projectId) => {
    await joinProject(db, actor, slug, projectId)
    return undefined
  })
}

export async function leaveProjectAction(scope: Scope): Promise<ActionResult> {
  return inProject(scope, async (db, actor, slug, projectId) => {
    await leaveProject(db, actor, slug, projectId)
    return undefined
  })
}

export async function addProjectMembersAction(scope: Scope, input: unknown): Promise<ActionResult> {
  const parsed = addProjectMembersSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return inProject(scope, async (db, actor, slug, projectId) => {
    await createProjectMember(db, actor, slug, projectId, parsed.data.members)
    return undefined
  })
}

const roleSchema = z.literal([EUserRole.GUEST, EUserRole.MEMBER, EUserRole.ADMIN])

export async function updateProjectMemberRoleAction(
  scope: Scope,
  memberRowId: number,
  role: number
): Promise<ActionResult> {
  const id = idParamSchema.safeParse(memberRowId)
  const parsedRole = roleSchema.safeParse(role)
  if (!id.success || !parsedRole.success) return invalidInput
  return inProject(scope, async (db, actor, slug, projectId) => {
    await patchProjectMember(db, actor, slug, projectId, id.data, { role: parsedRole.data })
    return undefined
  })
}

export async function removeProjectMemberAction(scope: Scope, memberRowId: number): Promise<ActionResult> {
  const id = idParamSchema.safeParse(memberRowId)
  if (!id.success) return invalidInput
  return inProject(scope, async (db, actor, slug, projectId) => {
    await deleteProjectMember(db, actor, slug, projectId, id.data)
    return undefined
  })
}

export async function createStateAction(scope: Scope, input: unknown): Promise<ActionResult> {
  const parsed = createStateInputSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return inProject(scope, async (db, actor, slug, projectId) => {
    await createState(db, actor, slug, projectId, parsed.data)
    return undefined
  })
}

export async function updateStateAction(scope: Scope, stateId: number, input: unknown): Promise<ActionResult> {
  const id = idParamSchema.safeParse(stateId)
  const parsed = updateStateInputSchema.safeParse(input)
  if (!id.success || !parsed.success) return invalidInput
  return inProject(scope, async (db, actor, slug, projectId) => {
    await updateState(db, actor, slug, projectId, id.data, parsed.data)
    return undefined
  })
}

export async function setDefaultStateAction(scope: Scope, stateId: number): Promise<ActionResult> {
  const id = idParamSchema.safeParse(stateId)
  if (!id.success) return invalidInput
  return inProject(scope, async (db, actor, slug, projectId) => {
    await markAsDefaultState(db, actor, slug, projectId, id.data)
    return undefined
  })
}

export async function deleteStateAction(scope: Scope, stateId: number): Promise<ActionResult> {
  const id = idParamSchema.safeParse(stateId)
  if (!id.success) return invalidInput
  return inProject(scope, async (db, actor, slug, projectId) => {
    await deleteState(db, actor, slug, projectId, id.data)
    return undefined
  })
}

export async function createLabelAction(scope: Scope, input: unknown): Promise<ActionResult<number>> {
  const parsed = createLabelInputSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return inProject(
    scope,
    async (db, actor, slug, projectId) => (await createLabel(db, actor, slug, projectId, parsed.data)).id
  )
}

export async function updateLabelAction(scope: Scope, labelId: number, input: unknown): Promise<ActionResult> {
  const id = idParamSchema.safeParse(labelId)
  const parsed = updateLabelInputSchema.safeParse(input)
  if (!id.success || !parsed.success) return invalidInput
  return inProject(scope, async (db, actor, slug, projectId) => {
    await updateLabel(db, actor, slug, projectId, id.data, parsed.data)
    return undefined
  })
}

export async function deleteLabelAction(scope: Scope, labelId: number): Promise<ActionResult> {
  const id = idParamSchema.safeParse(labelId)
  if (!id.success) return invalidInput
  return inProject(scope, async (db, actor, slug, projectId) => {
    await deleteLabel(db, actor, slug, projectId, id.data)
    return undefined
  })
}
