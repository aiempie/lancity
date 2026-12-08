'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { linkto } from '@/data/linkto'
import {
  createPage,
  createPageFavorite,
  getPage,
  deletePage,
  deletePageFavorite,
  setPageAccess,
  setPageArchived,
  setPageLocked
} from '@/server/page/service'
import { invalidInput, runAction } from '@/server/web/action'
import type { Actor } from '@/types/auth/schema'
import { idParamSchema, type ActionResult } from '@/types/common/schema'
import type { LancityDb } from '@/types/database/schema'

const scopeSchema = z.object({ slug: z.string().min(1).max(48), projectId: idParamSchema, pageId: idParamSchema })
type PageScope = { slug: string; projectId: number | string; pageId: number | string }

/** Run an action on one page, then re-render the page list and the page itself. */
async function onPage(
  scope: PageScope,
  fn: (db: LancityDb, actor: Actor, slug: string, projectId: number, pageId: number) => Promise<unknown>
): Promise<ActionResult> {
  const parsed = scopeSchema.safeParse(scope)
  if (!parsed.success) return invalidInput
  const { slug, projectId, pageId } = parsed.data
  const result = await runAction(async (db, actor) => {
    await fn(db, actor, slug, projectId, pageId)
    return undefined
  })
  if (result.ok) {
    revalidatePath(linkto.projectPages(slug, projectId))
    revalidatePath(linkto.projectPage(slug, projectId, pageId))
  }
  return result
}

const createSchema = z.object({ name: z.string().trim().max(255), access: z.literal([0, 1]) }).strict()

export async function createPageAction(
  scope: { slug: string; projectId: number | string },
  input: unknown
): Promise<ActionResult<number>> {
  const parsedScope = scopeSchema.omit({ pageId: true }).safeParse(scope)
  const parsed = createSchema.safeParse(input)
  if (!parsedScope.success || !parsed.success) return invalidInput
  const { slug, projectId } = parsedScope.data
  const result = await runAction(async (db, actor) => (await createPage(db, actor, slug, projectId, parsed.data)).id)
  if (result.ok) revalidatePath(linkto.projectPages(slug, projectId))
  return result
}

export async function setPageAccessAction(scope: PageScope, access: unknown): Promise<ActionResult> {
  const parsed = z.literal([0, 1]).safeParse(access)
  if (!parsed.success) return invalidInput
  return onPage(scope, (db, actor, slug, projectId, pageId) =>
    setPageAccess(db, actor, slug, projectId, pageId, parsed.data)
  )
}

export async function setPageLockedAction(scope: PageScope, locked: boolean): Promise<ActionResult> {
  return onPage(scope, (db, actor, slug, projectId, pageId) =>
    setPageLocked(db, actor, slug, projectId, pageId, Boolean(locked))
  )
}

export async function setPageArchivedAction(scope: PageScope, archived: boolean): Promise<ActionResult> {
  return onPage(scope, (db, actor, slug, projectId, pageId) =>
    setPageArchived(db, actor, slug, projectId, pageId, Boolean(archived))
  )
}

export async function setPageFavoriteAction(scope: PageScope, favorite: boolean): Promise<ActionResult> {
  return onPage(scope, (db, actor, slug, projectId, pageId) =>
    (favorite ? createPageFavorite : deletePageFavorite)(db, actor, slug, projectId, pageId)
  )
}

/** Like upstream, only an archived page can be deleted. */
export async function deletePageAction(scope: PageScope): Promise<ActionResult> {
  return onPage(scope, (db, actor, slug, projectId, pageId) =>
    deletePage(db, actor, slug, projectId, pageId, { requireArchived: true })
  )
}

const childSchema = z.object({ name: z.string().trim().max(255) }).strict()

/**
 * Lancity: create a sub page of the page in `scope` (upstream `parent`). The service checks that the parent is a live
 * page of the project and that the user may create pages. The sub page gets the parent's access, so a sub page of a
 * private page is private too.
 */
export async function createChildPageAction(scope: PageScope, input: unknown): Promise<ActionResult<number>> {
  const parsedScope = scopeSchema.safeParse(scope)
  const parsed = childSchema.safeParse(input)
  if (!parsedScope.success || !parsed.success) return invalidInput
  const { slug, projectId, pageId } = parsedScope.data
  const result = await runAction(async (db, actor) => {
    const parent = (await getPage(db, actor, slug, projectId, pageId)) as { access: number }
    const access = parent.access === 1 ? 1 : 0
    return (await createPage(db, actor, slug, projectId, { name: parsed.data.name, access, parent: pageId })).id
  })
  if (result.ok) {
    revalidatePath(linkto.projectPages(slug, projectId))
    revalidatePath(linkto.projectPage(slug, projectId, pageId))
  }
  return result
}
