'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { linkto } from '@/data/linkto'
import { createSticky, deleteSticky, updateSticky, updateStickyLayout } from '@/server/sticky/service'
import { invalidInput, runAction } from '@/server/web/action'
import { updateWorkspaceHomePreference } from '@/server/workspace/home'
import { updateStickyCompactType } from '@/server/workspace/user'
import { createQuickLink, deleteQuickLink, updateQuickLink } from '@/server/workspace/quick-link'
import type { Actor } from '@/types/auth/schema'
import { idParamSchema, type ActionResult } from '@/types/common/schema'
import type { LancityDb } from '@/types/database/schema'
import { HOME_WIDGETS, STICKY_COLORS, STICKY_COMPACT_TYPES, STICKY_GRID } from '@/types/issue/view-schema'
import {
  createQuickLinkSchema,
  updateQuickLinkSchema,
  updateWorkspaceHomePreferenceSchema
} from '@/types/workspace/schema'

const slugSchema = z.string().min(1).max(48)
/** What the home sticky editor writes: the HTML and upstream's background key. */
const stickyWriteSchema = z
  .object({
    description_html: z.string().max(100_000).optional(),
    background_color: z.enum(STICKY_COLORS).optional(),
    sort_order: z.number().finite().optional(),
    is_locked: z.boolean().optional(),
    is_pinned: z.boolean().optional(),
    // A sticky dropped on the stickies grid is created where it was dropped.
    x: z
      .number()
      .int()
      .min(0)
      .max(STICKY_GRID.cols - 1)
      .optional(),
    y: z.number().int().min(0).max(STICKY_GRID.maxY).optional(),
    w: z.number().int().min(1).max(STICKY_GRID.cols).optional(),
    h: z.number().int().min(1).max(STICKY_GRID.maxH).optional()
  })
  .strict()
/** One card of a stickies page layout: its place and size in grid cells, and its reading order. */
const stickyLayoutSchema = z
  .array(
    z
      .object({
        id: z.number().int().positive(),
        x: z
          .number()
          .int()
          .min(0)
          .max(STICKY_GRID.cols - 1),
        y: z.number().int().min(0).max(STICKY_GRID.maxY),
        w: z.number().int().min(1).max(STICKY_GRID.cols),
        h: z.number().int().min(1).max(STICKY_GRID.maxH),
        sort_order: z.number().finite()
      })
      .strict()
  )
  .min(1)
  .max(100)

async function run<T>(
  slug: unknown,
  fn: (db: LancityDb, actor: Actor, slug: string) => Promise<T>
): Promise<ActionResult<T>> {
  const parsed = slugSchema.safeParse(slug)
  if (!parsed.success) return invalidInput
  const result = await runAction((db, actor) => fn(db, actor, parsed.data))
  if (result.ok) revalidatePath(linkto.workspace(parsed.data), 'layout')
  return result
}
const done = async (work: Promise<unknown>) => {
  await work
  return undefined
}

/** Show or hide a home widget. */
export async function setHomeWidgetAction(slug: unknown, key: unknown, input: unknown): Promise<ActionResult> {
  const widget = z.enum(HOME_WIDGETS).safeParse(key)
  const parsed = updateWorkspaceHomePreferenceSchema.safeParse(input)
  if (!widget.success || !parsed.success) return invalidInput
  return run(slug, (db, actor, s) => done(updateWorkspaceHomePreference(db, actor, s, widget.data, parsed.data)))
}

export async function createQuickLinkAction(slug: unknown, input: unknown): Promise<ActionResult> {
  const parsed = createQuickLinkSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return run(slug, (db, actor, s) => done(createQuickLink(db, actor, s, parsed.data)))
}

export async function updateQuickLinkAction(slug: unknown, linkId: unknown, input: unknown): Promise<ActionResult> {
  const id = idParamSchema.safeParse(linkId)
  const parsed = updateQuickLinkSchema.safeParse(input)
  if (!id.success || !parsed.success) return invalidInput
  return run(slug, (db, actor, s) => done(updateQuickLink(db, actor, s, id.data, parsed.data)))
}

export async function deleteQuickLinkAction(slug: unknown, linkId: unknown): Promise<ActionResult> {
  const id = idParamSchema.safeParse(linkId)
  if (!id.success) return invalidInput
  return run(slug, (db, actor, s) => done(deleteQuickLink(db, actor, s, id.data)))
}

/** Create a sticky; returns its id so the editor can open on it. */
export async function createStickyAction(slug: unknown, input: unknown): Promise<ActionResult<number>> {
  const parsed = stickyWriteSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return run(slug, async (db, actor, s) => (await createSticky(db, actor, s, parsed.data)).id)
}

/** Save a sticky's text or color. The page is not refreshed, so typing is not interrupted. */
export async function updateStickyAction(slug: unknown, stickyId: unknown, input: unknown): Promise<ActionResult> {
  const id = idParamSchema.safeParse(stickyId)
  const parsed = stickyWriteSchema.safeParse(input)
  const s = slugSchema.safeParse(slug)
  if (!id.success || !parsed.success || !s.success) return invalidInput
  return runAction(async (db, actor) => {
    await updateSticky(db, actor, s.data, id.data, parsed.data)
    return undefined
  })
}

/** Save how the stickies page packs its cards. The page is not refreshed: it already shows the choice. */
export async function setStickyCompactTypeAction(slug: unknown, value: unknown): Promise<ActionResult> {
  const s = slugSchema.safeParse(slug)
  const parsed = z.enum(STICKY_COMPACT_TYPES).safeParse(value)
  if (!s.success || !parsed.success) return invalidInput
  return runAction(async (db, actor) => {
    await updateStickyCompactType(db, actor, s.data, parsed.data)
    return undefined
  })
}

/** Save where the cards of the stickies page are after a drag or a resize. The page is not refreshed. */
export async function saveStickyLayoutAction(slug: unknown, items: unknown): Promise<ActionResult> {
  const s = slugSchema.safeParse(slug)
  const parsed = stickyLayoutSchema.safeParse(items)
  if (!s.success || !parsed.success) return invalidInput
  return runAction(async (db, actor) => {
    await updateStickyLayout(db, actor, s.data, parsed.data)
    return undefined
  })
}

export async function deleteStickyAction(slug: unknown, stickyId: unknown): Promise<ActionResult> {
  const id = idParamSchema.safeParse(stickyId)
  if (!id.success) return invalidInput
  return run(slug, (db, actor, s) => done(deleteSticky(db, actor, s, id.data)))
}
