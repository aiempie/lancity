'use server'

import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { z } from 'zod'
import { linkto } from '@/data/linkto'
import { getEnv } from '@/server/common/env'
import { exportIssues } from '@/server/export/service'
import { createApiToken, deleteApiToken, updateApiToken } from '@/server/integration/api'
import { invalidInput, runAction } from '@/server/web/action'
import { createWebhook, deleteWebhook, rotateWebhookSecret, updateWebhook } from '@/server/webhook/service'
import { getWorkspace } from '@/server/workspace/service'
import type { Actor } from '@/types/auth/schema'
import { idParamSchema, type ActionResult } from '@/types/common/schema'
import type { LancityDb } from '@/types/database/schema'
import { webhookInputSchema } from '@/types/integration/schema'
import { apiTokenUpdateSchema, webhookPatchSchema } from '@/types/integration/integration-schema'
import { EUserRole } from '@/types/permission/schema'
import { exportProviderSchema } from '@/types/reporting/export-schema'

const slugSchema = z.string().min(1).max(48)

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

/** Options of the webhook URL checks: the deployment's allow lists and the host serving this request. */
async function webhookOptions() {
  const host = (await headers()).get('host') ?? ''
  return { env: getEnv(), requestHost: host.replace(/:\d+$/, '') }
}

const tokenCreateSchema = z
  .object({
    label: z.string().trim().min(1).max(255),
    description: z.string().max(5000).optional(),
    /** Days until it expires; null never expires (upstream's "Never expires"). */
    expiresInDays: z.union([z.literal(7), z.literal(30), z.literal(90), z.literal(365)]).nullable()
  })
  .strict()

/** Create a token for this workspace. The secret is returned once and never stored in clear. */
export async function createApiTokenAction(slug: unknown, input: unknown): Promise<ActionResult<string>> {
  const parsed = tokenCreateSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return onWorkspace(slug, async (db, actor, s) => {
    const { workspace } = await getWorkspace(db, actor, s, EUserRole.MEMBER)
    const { expiresInDays, ...rest } = parsed.data
    const created = await createApiToken(db, actor, {
      ...rest,
      workspaceId: workspace.id,
      expiredAt: expiresInDays === null ? null : new Date(Date.now() + expiresInDays * 86_400_000)
    })
    return String(created.token)
  })
}

export async function updateApiTokenAction(slug: unknown, tokenId: unknown, input: unknown): Promise<ActionResult> {
  const id = idParamSchema.safeParse(tokenId)
  const parsed = apiTokenUpdateSchema.safeParse(input)
  if (!id.success || !parsed.success) return invalidInput
  return onWorkspace(slug, async (db, actor) => {
    await updateApiToken(db, actor, id.data, parsed.data)
    return undefined
  })
}

export async function deleteApiTokenAction(slug: unknown, tokenId: unknown): Promise<ActionResult> {
  const id = idParamSchema.safeParse(tokenId)
  if (!id.success) return invalidInput
  return onWorkspace(slug, async (db, actor) => {
    await deleteApiToken(db, actor, id.data)
    return undefined
  })
}

/** Create a webhook (inactive, as in upstream); returns its signing secret, shown once. */
export async function createWebhookAction(slug: unknown, input: unknown): Promise<ActionResult<string>> {
  const parsed = webhookInputSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  const options = await webhookOptions()
  return onWorkspace(slug, async (db, actor, s) => {
    const created = (await createWebhook(db, actor, s, parsed.data, options)) as { secretKey?: string }
    return String(created.secretKey ?? '')
  })
}

export async function updateWebhookAction(slug: unknown, webhookId: unknown, input: unknown): Promise<ActionResult> {
  const id = idParamSchema.safeParse(webhookId)
  const parsed = webhookPatchSchema.safeParse(input)
  if (!id.success || !parsed.success) return invalidInput
  const options = await webhookOptions()
  return onWorkspace(slug, async (db, actor, s) => {
    await updateWebhook(db, actor, s, id.data, parsed.data, options)
    return undefined
  })
}

/** A new signing secret, shown once. */
export async function rotateWebhookSecretAction(slug: unknown, webhookId: unknown): Promise<ActionResult<string>> {
  const id = idParamSchema.safeParse(webhookId)
  if (!id.success) return invalidInput
  return onWorkspace(slug, async (db, actor, s) => {
    const row = (await rotateWebhookSecret(db, actor, s, id.data)) as { secretKey?: string }
    return String(row.secretKey ?? '')
  })
}

export async function deleteWebhookAction(slug: unknown, webhookId: unknown): Promise<ActionResult> {
  const id = idParamSchema.safeParse(webhookId)
  if (!id.success) return invalidInput
  return onWorkspace(slug, async (db, actor, s) => {
    await deleteWebhook(db, actor, s, id.data)
    return undefined
  })
}

const exportSchema = z
  .object({
    provider: exportProviderSchema,
    projectIds: z.array(idParamSchema).max(100),
    /** One file per project instead of a single file. */
    multiple: z.boolean()
  })
  .strict()

/** Queue an export of work items; it shows up in the history and is downloadable when done. */
export async function exportIssuesAction(slug: unknown, input: unknown): Promise<ActionResult> {
  const parsed = exportSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return onWorkspace(slug, async (db, actor, s) => {
    await exportIssues(db, actor, s, {
      provider: parsed.data.provider,
      project: parsed.data.projectIds,
      multiple: parsed.data.multiple
    })
    return undefined
  })
}
