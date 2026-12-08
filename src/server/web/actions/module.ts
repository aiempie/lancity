'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { linkto } from '@/data/linkto'
import { setModuleArchived } from '@/server/module/archive'
import { createModuleFavorite, deleteModuleFavorite } from '@/server/module/favorite'
import { assignModuleIssues, removeModuleIssue } from '@/server/module/issue'
import { createModuleLink, deleteModuleLink, updateModuleLink } from '@/server/module/link'
import { createModule, deleteModule, updateModule } from '@/server/module/service'
import { invalidInput, runAction } from '@/server/web/action'
import type { Actor } from '@/types/auth/schema'
import { idParamSchema, type ActionResult } from '@/types/common/schema'
import type { LancityDb } from '@/types/database/schema'
import {
  moduleLinkInputSchema,
  moduleLinkUpdateInputSchema,
  moduleUpdateInputSchema,
  moduleWriteInputSchema
} from '@/types/planning/module-schema'

const scopeSchema = z.object({ slug: z.string().min(1).max(48), projectId: idParamSchema })
type Scope = { slug: string; projectId: number | string }

async function inProject<T>(
  scope: Scope,
  fn: (db: LancityDb, actor: Actor, slug: string, projectId: number) => Promise<T>
): Promise<ActionResult<T>> {
  const parsed = scopeSchema.safeParse(scope)
  if (!parsed.success) return invalidInput
  const { slug, projectId } = parsed.data
  const result = await runAction((db, actor) => fn(db, actor, slug, projectId))
  if (result.ok) revalidatePath(linkto.workspace(slug), 'layout')
  return result
}

const withModule = (
  scope: Scope,
  moduleId: unknown,
  fn: (db: LancityDb, actor: Actor, slug: string, projectId: number, moduleId: number) => Promise<unknown>
) => {
  const id = idParamSchema.safeParse(moduleId)
  if (!id.success) return Promise.resolve(invalidInput)
  return inProject(scope, async (db, actor, slug, projectId) => {
    await fn(db, actor, slug, projectId, id.data)
    return undefined
  })
}

export async function createModuleAction(scope: Scope, input: unknown): Promise<ActionResult<number>> {
  const parsed = moduleWriteInputSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return inProject(scope, async (db, actor, slug, projectId) => {
    const created = (await createModule(db, actor, slug, projectId, parsed.data)) as { id: number }
    return created.id
  })
}

export async function updateModuleAction(scope: Scope, moduleId: unknown, input: unknown): Promise<ActionResult> {
  const parsed = moduleUpdateInputSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return withModule(scope, moduleId, (db, actor, slug, projectId, id) =>
    updateModule(db, actor, slug, projectId, id, parsed.data)
  )
}

export async function deleteModuleAction(scope: Scope, moduleId: unknown): Promise<ActionResult> {
  return withModule(scope, moduleId, (db, actor, slug, projectId, id) => deleteModule(db, actor, slug, projectId, id))
}

export async function setModuleFavoriteAction(
  scope: Scope,
  moduleId: unknown,
  favorite: boolean
): Promise<ActionResult> {
  return withModule(scope, moduleId, (db, actor, slug, projectId, id) =>
    (favorite ? createModuleFavorite : deleteModuleFavorite)(db, actor, slug, projectId, id)
  )
}

/** Like upstream, only a completed or cancelled module can be archived. */
export async function setModuleArchivedAction(
  scope: Scope,
  moduleId: unknown,
  archived: boolean
): Promise<ActionResult> {
  return withModule(scope, moduleId, (db, actor, slug, projectId, id) =>
    setModuleArchived(db, actor, slug, projectId, id, Boolean(archived))
  )
}

export async function addModuleIssuesAction(scope: Scope, moduleId: unknown, issueIds: unknown): Promise<ActionResult> {
  const ids = z.array(idParamSchema).min(1).max(500).safeParse(issueIds)
  if (!ids.success) return invalidInput
  return withModule(scope, moduleId, (db, actor, slug, projectId, id) =>
    assignModuleIssues(db, actor, slug, projectId, id, ids.data)
  )
}

export async function removeModuleIssueAction(
  scope: Scope,
  moduleId: unknown,
  issueId: unknown
): Promise<ActionResult> {
  const issue = idParamSchema.safeParse(issueId)
  if (!issue.success) return invalidInput
  return withModule(scope, moduleId, (db, actor, slug, projectId, id) =>
    removeModuleIssue(db, actor, slug, projectId, id, issue.data)
  )
}

/** Upstream's module sidebar "Add link": a URL and an optional title. Members and admins only. */
export async function createModuleLinkAction(scope: Scope, moduleId: unknown, input: unknown): Promise<ActionResult> {
  const parsed = moduleLinkInputSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return withModule(scope, moduleId, (db, actor, slug, projectId, id) =>
    createModuleLink(db, actor, slug, projectId, id, parsed.data)
  )
}

export async function updateModuleLinkAction(
  scope: Scope,
  moduleId: unknown,
  linkId: unknown,
  input: unknown
): Promise<ActionResult> {
  const link = idParamSchema.safeParse(linkId)
  const parsed = moduleLinkUpdateInputSchema.safeParse(input)
  if (!link.success || !parsed.success) return invalidInput
  return withModule(scope, moduleId, (db, actor, slug, projectId, id) =>
    updateModuleLink(db, actor, slug, projectId, id, link.data, parsed.data)
  )
}

export async function deleteModuleLinkAction(scope: Scope, moduleId: unknown, linkId: unknown): Promise<ActionResult> {
  const link = idParamSchema.safeParse(linkId)
  if (!link.success) return invalidInput
  return withModule(scope, moduleId, (db, actor, slug, projectId, id) =>
    deleteModuleLink(db, actor, slug, projectId, id, link.data)
  )
}
