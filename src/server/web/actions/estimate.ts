'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { linkto } from '@/data/linkto'
import {
  bulkCreateEstimate,
  bulkUpdateEstimate,
  createEstimatePoints,
  deleteEstimate,
  deleteEstimatePoint
} from '@/server/estimate/service'
import { updateProject } from '@/server/project/service'
import { invalidInput, runAction } from '@/server/web/action'
import type { Actor } from '@/types/auth/schema'
import { idParamSchema, type ActionResult } from '@/types/common/schema'
import type { LancityDb } from '@/types/database/schema'
import { bulkCreateEstimateInputSchema, bulkUpdateEstimateInputSchema } from '@/types/planning/p2-estimate-schema'
import { estimatePointInputSchema } from '@/types/planning/schema'

const scopeSchema = z.object({ slug: z.string().min(1).max(48), projectId: idParamSchema })
type Scope = { slug: string; projectId: number | string }

async function inProject(
  scope: Scope,
  fn: (slug: string, projectId: number) => (db: LancityDb, actor: Actor) => Promise<unknown>
): Promise<ActionResult> {
  const parsed = scopeSchema.safeParse(scope)
  if (!parsed.success) return invalidInput
  const { slug, projectId } = parsed.data
  const result = await runAction(async (db, actor) => {
    await fn(slug, projectId)(db, actor)
    return undefined
  })
  // Estimates change the settings page, the issue layouts and the issue detail.
  if (result.ok) revalidatePath(linkto.workspace(slug), 'layout')
  return result
}

/** Create an estimate system with its points and make it the one the project uses, like Plane's setup modal. */
export async function createEstimateAction(scope: Scope, input: unknown): Promise<ActionResult> {
  const parsed = bulkCreateEstimateInputSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return inProject(scope, (slug, projectId) => async (db, actor) => {
    const estimate = await bulkCreateEstimate(db, actor, slug, projectId, parsed.data)
    await updateProject(db, actor, slug, projectId, { estimateId: estimate.id })
  })
}

/** Rename the estimate or change the values of its points. */
export async function updateEstimateAction(scope: Scope, estimateId: unknown, input: unknown): Promise<ActionResult> {
  const id = idParamSchema.safeParse(estimateId)
  const parsed = bulkUpdateEstimateInputSchema.safeParse(input)
  if (!id.success || !parsed.success) return invalidInput
  return inProject(
    scope,
    (slug, projectId) => (db, actor) => bulkUpdateEstimate(db, actor, slug, projectId, id.data, parsed.data)
  )
}

/** Turn estimates on (with an existing system) or off for the project. */
export async function setProjectEstimateAction(scope: Scope, estimateId: unknown): Promise<ActionResult> {
  const id = idParamSchema.nullable().safeParse(estimateId)
  if (!id.success) return invalidInput
  return inProject(
    scope,
    (slug, projectId) => (db, actor) => updateProject(db, actor, slug, projectId, { estimateId: id.data })
  )
}

export async function deleteEstimateAction(scope: Scope, estimateId: unknown): Promise<ActionResult> {
  const id = idParamSchema.safeParse(estimateId)
  if (!id.success) return invalidInput
  return inProject(scope, (slug, projectId) => (db, actor) => deleteEstimate(db, actor, slug, projectId, id.data))
}

/** Delete a point; its work items move to `replacementId`, or lose their estimate when it is null. */
export async function deleteEstimatePointAction(
  scope: Scope,
  estimateId: unknown,
  pointId: unknown,
  replacementId: unknown
): Promise<ActionResult> {
  const estimate = idParamSchema.safeParse(estimateId)
  const point = idParamSchema.safeParse(pointId)
  const replacement = idParamSchema.nullable().safeParse(replacementId)
  if (!estimate.success || !point.success || !replacement.success) return invalidInput
  return inProject(
    scope,
    (slug, projectId) => (db, actor) =>
      deleteEstimatePoint(db, actor, slug, projectId, estimate.data, point.data, replacement.data)
  )
}

/** Add one point at the end of the estimate. */
export async function addEstimatePointAction(scope: Scope, estimateId: unknown, input: unknown): Promise<ActionResult> {
  const id = idParamSchema.safeParse(estimateId)
  const parsed = estimatePointInputSchema.safeParse(input)
  if (!id.success || !parsed.success) return invalidInput
  return inProject(
    scope,
    (slug, projectId) => (db, actor) => createEstimatePoints(db, actor, slug, projectId, id.data, [parsed.data])
  )
}
