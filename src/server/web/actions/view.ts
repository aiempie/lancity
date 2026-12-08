'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { linkto } from '@/data/linkto'
import {
  createIssueViewFavorite,
  createProjectView,
  createView,
  deleteIssueViewFavorite,
  deleteProjectView,
  deleteView,
  updateProjectView,
  updateView
} from '@/server/view/service'
import { invalidInput, runAction } from '@/server/web/action'
import type { Actor } from '@/types/auth/schema'
import { idParamSchema, type ActionResult } from '@/types/common/schema'
import type { LancityDb } from '@/types/database/schema'
import { viewInputSchema, viewUpdateSchema } from '@/types/reporting/view-schema'

const slugSchema = z.string().min(1).max(48)
/** A view of a project when `projectId` is given, else a workspace view. */
const scopeSchema = z.object({ slug: slugSchema, projectId: idParamSchema.optional() })
type Scope = { slug: string; projectId?: number | string }

async function run<T>(
  scope: Scope,
  fn: (db: LancityDb, actor: Actor, slug: string, projectId: number | undefined) => Promise<T>
): Promise<ActionResult<T>> {
  const parsed = scopeSchema.safeParse(scope)
  if (!parsed.success) return invalidInput
  const { slug, projectId } = parsed.data
  const result = await runAction((db, actor) => fn(db, actor, slug, projectId))
  if (result.ok) revalidatePath(linkto.workspace(slug), 'layout')
  return result
}

export async function createViewAction(scope: Scope, input: unknown): Promise<ActionResult<number>> {
  const parsed = viewInputSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return run(scope, async (db, actor, slug, projectId) => {
    const row = projectId
      ? await createProjectView(db, actor, slug, projectId, parsed.data)
      : await createView(db, actor, slug, parsed.data)
    return (row as { id: number }).id
  })
}

/** Change a view's name, access, filters or display settings. Only its owner may, as in upstream. */
export async function updateViewAction(scope: Scope, viewId: unknown, input: unknown): Promise<ActionResult> {
  const id = idParamSchema.safeParse(viewId)
  const parsed = viewUpdateSchema.safeParse(input)
  if (!id.success || !parsed.success) return invalidInput
  return run(scope, async (db, actor, slug, projectId) => {
    if (projectId) await updateProjectView(db, actor, slug, projectId, id.data, parsed.data)
    else await updateView(db, actor, slug, id.data, parsed.data)
    return undefined
  })
}

export async function deleteViewAction(scope: Scope, viewId: unknown): Promise<ActionResult> {
  const id = idParamSchema.safeParse(viewId)
  if (!id.success) return invalidInput
  return run(scope, async (db, actor, slug, projectId) => {
    if (projectId) await deleteProjectView(db, actor, slug, projectId, id.data)
    else await deleteView(db, actor, slug, id.data)
    return undefined
  })
}

/** Upstream's favorite star on a project view (`IssueViewFavoriteViewSet`). Members and admins only. */
export async function setViewFavoriteAction(scope: Scope, viewId: unknown, favorite: boolean): Promise<ActionResult> {
  const id = idParamSchema.safeParse(viewId)
  if (!id.success || scope.projectId === undefined) return invalidInput
  return run(scope, async (db, actor, slug, projectId) => {
    if (projectId !== undefined)
      await (favorite ? createIssueViewFavorite : deleteIssueViewFavorite)(db, actor, slug, projectId, id.data)
    return undefined
  })
}
