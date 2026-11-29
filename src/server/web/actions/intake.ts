'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { linkto } from '@/data/linkto'
import { createIntakeIssue, deleteIntakeIssue, updateIntakeIssue } from '@/server/intake/issue'
import { invalidInput, runAction } from '@/server/web/action'
import type { Actor } from '@/types/auth/schema'
import { idParamSchema, type ActionResult } from '@/types/common/schema'
import type { LancityDb } from '@/types/database/schema'
import { createIntakeIssueInputSchema, updateIntakeIssueInputSchema } from '@/types/planning/p2-intake-schema'

const scopeSchema = z.object({ slug: z.string().min(1).max(48), projectId: idParamSchema })
type Scope = { slug: string; projectId: number | string }

async function run<T>(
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

/** Submit a work item to the intake; returns the id of its work item. */
export async function createIntakeIssueAction(scope: Scope, input: unknown): Promise<ActionResult<number>> {
  const parsed = createIntakeIssueInputSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return run(scope, async (db, actor, slug, projectId) => {
    const row = await createIntakeIssue(db, actor, slug, projectId, parsed.data)
    return Number((row.issue as { id: number }).id)
  })
}

/** Accept, decline, snooze, mark as duplicate, or edit the submitted work item. */
export async function updateIntakeIssueAction(scope: Scope, issueId: unknown, input: unknown): Promise<ActionResult> {
  const id = idParamSchema.safeParse(issueId)
  const parsed = updateIntakeIssueInputSchema.safeParse(input)
  if (!id.success || !parsed.success) return invalidInput
  return run(scope, async (db, actor, slug, projectId) => {
    await updateIntakeIssue(db, actor, slug, projectId, id.data, parsed.data)
    return undefined
  })
}

export async function deleteIntakeIssueAction(scope: Scope, issueId: unknown): Promise<ActionResult> {
  const id = idParamSchema.safeParse(issueId)
  if (!id.success) return invalidInput
  return run(scope, async (db, actor, slug, projectId) => {
    await deleteIntakeIssue(db, actor, slug, projectId, id.data)
    return undefined
  })
}
