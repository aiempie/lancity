import { and, count, desc, eq, isNull } from 'drizzle-orm'
import { stickies } from '@/db/schema/notification'
import { ServiceError } from '@/server/common/errors'
import { OffsetPaginator, paginate } from '@/server/common/pagination'
import { requireReportingWorkspace } from '@/server/notification/service'
import {
  nextStickySortOrder,
  stickyDescriptionStripped,
  validateStickyBinary,
  validateStickyHtml
} from '@/server/sticky/model-rules'
import { presentSticky } from '@/server/sticky/presenters'
import { queryWorkspaceSticky, stickySearch } from '@/server/sticky/queries'
import type { Actor } from '@/types/auth/schema'
import type { LancityDb } from '@/types/database/schema'
import type { StickyApiInput } from '@/types/notification/notification-schema'
import type { StickyInput } from '@/types/reporting/schema'

/** Fields of `StickySerializer` beyond the original input schema. */
type StickyWrite = StickyInput &
  Pick<
    StickyApiInput,
    'description_binary' | 'logo_props' | 'sort_order' | 'is_locked' | 'is_pinned' | 'x' | 'y' | 'w' | 'h'
  >

/** Column values of one create or update, after the `StickySerializer.validate` checks. */
function stickyValues(input: StickyWrite) {
  const html = validateStickyHtml(input.description_html)
  const binary = validateStickyBinary(input.description_binary)
  return {
    name: input.name,
    description: input.description,
    descriptionHtml: html,
    // `Sticky.save` recomputes the search text on every save.
    ...(html === undefined ? {} : { descriptionStripped: stickyDescriptionStripped(html) }),
    descriptionBinary: binary === undefined || binary === null ? binary : Buffer.from(binary),
    logoProps: input.logo_props,
    color: input.color,
    backgroundColor: input.background_color,
    sortOrder: input.sort_order,
    isLocked: input.is_locked,
    isPinned: input.is_pinned,
    x: input.x,
    y: input.y,
    w: input.w,
    h: input.h
  }
}

export async function listStickies(db: LancityDb, actor: Actor, slug: string) {
  const { workspace } = await requireReportingWorkspace(db, actor, slug)
  // Upstream lists stickies by `-sort_order`; the stickies page reorders them by dragging.
  return db
    .select()
    .from(stickies)
    .where(queryWorkspaceSticky(workspace.id, actor.userId))
    .orderBy(desc(stickies.sortOrder), desc(stickies.createdAt))
    .limit(100)
}

type PageQuery = URLSearchParams | Record<string, string | undefined | null>

/** WorkspaceStickyViewSet.list (PD-0935, PD-0936): optional text search, newest sort order first, 20 per page. */
export async function listStickiesPage(
  db: LancityDb,
  actor: Actor,
  slug: string,
  search: string | undefined,
  query: PageQuery = {}
) {
  const { workspace } = await requireReportingWorkspace(db, actor, slug)
  const where = and(queryWorkspaceSticky(workspace.id, actor.userId), stickySearch(search))
  return paginate(query, {
    defaultPerPage: 20,
    paginator: new OffsetPaginator({
      orderBy: '-sort_order',
      fetch: (offset, limit) =>
        db
          .select()
          .from(stickies)
          .where(where)
          .orderBy(desc(stickies.sortOrder), desc(stickies.id))
          .limit(limit)
          .offset(offset),
      count: async () => (await db.select({ total: count() }).from(stickies).where(where))[0].total
    }),
    onResults: rows => rows.map(presentSticky) as never
  })
}

export async function getSticky(db: LancityDb, actor: Actor, slug: string, id: number) {
  const { workspace } = await requireReportingWorkspace(db, actor, slug)
  const [row] = await db
    .select()
    .from(stickies)
    .where(and(eq(stickies.id, id), queryWorkspaceSticky(workspace.id, actor.userId)))
  if (!row) throw new ServiceError(404, 'STICKY_NOT_FOUND', 'Sticky not found')
  return row
}

export async function createSticky(db: LancityDb, actor: Actor, slug: string, input: StickyWrite) {
  const { workspace } = await requireReportingWorkspace(db, actor, slug)
  const values = stickyValues(input)
  const [row] = await db
    .insert(stickies)
    .values({
      ...values,
      sortOrder: values.sortOrder ?? nextStickySortOrder(workspace.id),
      ownerId: actor.userId,
      workspaceId: workspace.id,
      createdById: actor.userId,
      updatedById: actor.userId
    })
    .returning()
  return row
}

/** Fields that hold a sticky's content in the clear; an encrypted sticky refuses them. */
const CONTENT_FIELDS = ['description_html', 'description', 'description_binary'] as const

export async function updateSticky(db: LancityDb, actor: Actor, slug: string, id: number, input: StickyWrite) {
  const row = await getSticky(db, actor, slug, id)
  // Lancity: writing plain content would overwrite (and lose) the ciphertext of an encrypted sticky.
  if (row.isEncrypted && CONTENT_FIELDS.some(field => input[field] !== undefined))
    throw new ServiceError(
      409,
      'STICKY_ENCRYPTED',
      'This sticky is encrypted; its content cannot be written in the clear'
    )
  const [updated] = await db
    .update(stickies)
    .set({ ...stickyValues(input), updatedById: actor.userId })
    .where(
      and(
        eq(stickies.id, id),
        eq(stickies.workspaceId, row.workspaceId),
        eq(stickies.ownerId, actor.userId),
        isNull(stickies.deletedAt)
      )
    )
    .returning()
  return updated
}

const ownLiveSticky = (id: number, workspaceId: number, actor: Actor) =>
  and(
    eq(stickies.id, id),
    eq(stickies.workspaceId, workspaceId),
    eq(stickies.ownerId, actor.userId),
    isNull(stickies.deletedAt)
  )

/** Nothing of the content left in the clear: the HTML, its search text, the JSON and the Yjs document. */
const NO_PLAIN_CONTENT = {
  descriptionHtml: '<p></p>',
  description: {},
  descriptionStripped: null,
  descriptionBinary: null
}

/**
 * Lancity: save an encrypted version of a sticky, encrypted or not until now. The ciphertext was made in the browser
 * for version `baseVersion + 1`; the save only goes through if the stored version is still `baseVersion`, so a save
 * from another tab is never overwritten (409). The plain content is wiped, which also clears its search index.
 */
export async function saveEncryptedSticky(
  db: LancityDb,
  actor: Actor,
  slug: string,
  id: number,
  input: { ciphertext: string; baseVersion: number },
  options: { requireEncrypted: boolean }
) {
  const row = await getSticky(db, actor, slug, id)
  if (options.requireEncrypted && !row.isEncrypted)
    throw new ServiceError(409, 'STICKY_NOT_ENCRYPTED', 'This sticky is not encrypted')
  const [updated] = await db
    .update(stickies)
    .set({
      ...NO_PLAIN_CONTENT,
      isEncrypted: true,
      ciphertext: input.ciphertext,
      cryptoVersion: 1,
      cipherVersion: input.baseVersion + 1,
      updatedById: actor.userId
    })
    .where(and(ownLiveSticky(id, row.workspaceId, actor), eq(stickies.cipherVersion, input.baseVersion)))
    .returning({ cipherVersion: stickies.cipherVersion })
  if (!updated) throw new ServiceError(409, 'STICKY_VERSION_CONFLICT', 'The sticky changed in the meantime')
  return updated
}

/** Lancity: turn encryption off for a sticky, with the HTML the browser decrypted from version `baseVersion`. */
export async function saveDecryptedSticky(
  db: LancityDb,
  actor: Actor,
  slug: string,
  id: number,
  input: { html: string; baseVersion: number }
) {
  const row = await getSticky(db, actor, slug, id)
  if (!row.isEncrypted) throw new ServiceError(409, 'STICKY_NOT_ENCRYPTED', 'This sticky is not encrypted')
  const html = validateStickyHtml(input.html) ?? '<p></p>'
  const [updated] = await db
    .update(stickies)
    .set({
      descriptionHtml: html,
      descriptionStripped: stickyDescriptionStripped(html),
      isEncrypted: false,
      ciphertext: null,
      cryptoVersion: null,
      // A later encryption starts above every version that ever existed, so no old ciphertext fits it.
      cipherVersion: input.baseVersion + 1,
      updatedById: actor.userId
    })
    .where(and(ownLiveSticky(id, row.workspaceId, actor), eq(stickies.cipherVersion, input.baseVersion)))
    .returning({ cipherVersion: stickies.cipherVersion })
  if (!updated) throw new ServiceError(409, 'STICKY_VERSION_CONFLICT', 'The sticky changed in the meantime')
  return updated
}

/**
 * Lancity: save the stickies page layout, the place, size and reading order of the caller's stickies. Ids that are
 * not the caller's live stickies of the workspace are skipped, as the update matches on the owner.
 */
export async function updateStickyLayout(
  db: LancityDb,
  actor: Actor,
  slug: string,
  items: { id: number; x: number; y: number; w: number; h: number; sort_order: number }[]
) {
  const { workspace } = await requireReportingWorkspace(db, actor, slug)
  for (const item of items) {
    await db
      .update(stickies)
      .set({ x: item.x, y: item.y, w: item.w, h: item.h, sortOrder: item.sort_order, updatedById: actor.userId })
      .where(
        and(
          eq(stickies.id, item.id),
          eq(stickies.workspaceId, workspace.id),
          eq(stickies.ownerId, actor.userId),
          isNull(stickies.deletedAt)
        )
      )
  }
}

export async function deleteSticky(db: LancityDb, actor: Actor, slug: string, id: number) {
  const row = await getSticky(db, actor, slug, id)
  await db
    .update(stickies)
    .set({ deletedAt: new Date(), updatedById: actor.userId })
    .where(
      and(
        eq(stickies.id, id),
        eq(stickies.workspaceId, row.workspaceId),
        eq(stickies.ownerId, actor.userId),
        isNull(stickies.deletedAt)
      )
    )
}
