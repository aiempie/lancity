'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { linkto } from '@/data/linkto'
import { setCycleArchived } from '@/server/cycle/archive'
import {
  assignCycleIssues,
  createCycle,
  createCycleFavorite,
  deleteCycle,
  deleteCycleFavorite,
  removeCycleIssue,
  updateCycle
} from '@/server/cycle/service'
import { invalidInput, runAction } from '@/server/web/action'
import type { Actor } from '@/types/auth/schema'
import { idParamSchema, type ActionResult } from '@/types/common/schema'
import type { LancityDb } from '@/types/database/schema'
import { createCycleInputSchema, updateCycleInputSchema } from '@/types/planning/schema'

const scopeSchema = z.object({ slug: z.string().min(1).max(48), projectId: idParamSchema })
type Scope = { slug: string; projectId: number | string }

/** Run a cycle action; cycles show in the cycle pages, the issue layouts and the issue detail. */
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

const withCycle = (
  scope: Scope,
  cycleId: unknown,
  fn: (db: LancityDb, actor: Actor, slug: string, projectId: number, cycleId: number) => Promise<unknown>
) => {
  const id = idParamSchema.safeParse(cycleId)
  if (!id.success) return Promise.resolve(invalidInput)
  return inProject(scope, async (db, actor, slug, projectId) => {
    await fn(db, actor, slug, projectId, id.data)
    return undefined
  })
}

export async function createCycleAction(scope: Scope, input: unknown): Promise<ActionResult<number>> {
  const parsed = createCycleInputSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return inProject(
    scope,
    async (db, actor, slug, projectId) => (await createCycle(db, actor, slug, projectId, parsed.data)).id
  )
}

export async function updateCycleAction(scope: Scope, cycleId: unknown, input: unknown): Promise<ActionResult> {
  const parsed = updateCycleInputSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return withCycle(scope, cycleId, (db, actor, slug, projectId, id) =>
    updateCycle(db, actor, slug, projectId, id, parsed.data)
  )
}

export async function deleteCycleAction(scope: Scope, cycleId: unknown): Promise<ActionResult> {
  return withCycle(scope, cycleId, (db, actor, slug, projectId, id) => deleteCycle(db, actor, slug, projectId, id))
}

export async function setCycleFavoriteAction(scope: Scope, cycleId: unknown, favorite: boolean): Promise<ActionResult> {
  return withCycle(scope, cycleId, (db, actor, slug, projectId, id) =>
    (favorite ? createCycleFavorite : deleteCycleFavorite)(db, actor, slug, projectId, id)
  )
}

/** Like upstream, only a completed cycle can be archived. */
export async function setCycleArchivedAction(scope: Scope, cycleId: unknown, archived: boolean): Promise<ActionResult> {
  return withCycle(scope, cycleId, (db, actor, slug, projectId, id) =>
    setCycleArchived(db, actor, slug, projectId, id, Boolean(archived))
  )
}

/** Put work items into the cycle; items in another cycle move here. */
export async function addCycleIssuesAction(scope: Scope, cycleId: unknown, issueIds: unknown): Promise<ActionResult> {
  const ids = z.array(idParamSchema).min(1).max(500).safeParse(issueIds)
  if (!ids.success) return invalidInput
  return withCycle(scope, cycleId, (db, actor, slug, projectId, id) =>
    assignCycleIssues(db, actor, slug, projectId, id, ids.data)
  )
}

export async function removeCycleIssueAction(scope: Scope, cycleId: unknown, issueId: unknown): Promise<ActionResult> {
  const issue = idParamSchema.safeParse(issueId)
  if (!issue.success) return invalidInput
  return withCycle(scope, cycleId, (db, actor, slug, projectId, id) =>
    removeCycleIssue(db, actor, slug, projectId, id, issue.data)
  )
}
