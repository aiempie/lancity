'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { searchDetailIssues } from '@/server/issue/detail-search'
import { linkto } from '@/data/linkto'
import { ServiceError } from '@/server/common/errors'
import { createProjectBulkAsset } from '@/server/asset/v2'
import { assignCycleIssues, getCycleUserProperties, updateCycleUserProperties } from '@/server/cycle/service'
import { assignModuleIssues } from '@/server/module/issue'
import { getModuleUserProperties, updateModuleUserProperties } from '@/server/module/user-properties'
import { archiveIssue, unarchiveIssue } from '@/server/issue/archive'
import { getEnv } from '@/server/common/env'
import { deleteIssueAttachment } from '@/server/issue/attachment'
import {
  createCommentReaction,
  createIssueComment,
  listIssueCommentsPage,
  deleteCommentReaction,
  deleteIssueComment,
  updateIssueComment
} from '@/server/issue/comment'
import { listIssueHistory } from '@/server/issue/activity'
import { createIssueLink, deleteIssueLink, updateIssueLink } from '@/server/issue/link'
import { createIssueReaction, deleteIssueReaction } from '@/server/issue/reaction'
import { createIssueRelations, removeIssueRelation } from '@/server/issue/relation'
import { addIssueSubscriber, removeIssueSubscriber } from '@/server/issue/subscriber'
import { getDescriptionVersion, listIssueSnapshots } from '@/server/issue/version'
import { getIssueVotes, removeIssueVote, voteOnIssue } from '@/server/issue/vote'
import { createSubIssues } from '@/server/issue/sub-issue'
import { getProjectUserDisplayProperty, updateProjectUserDisplayProperty } from '@/server/issue/properties'
import { createIssue, deleteIssue, updateIssue } from '@/server/issue/service'
import { getIssueList } from '@/server/issue/list'
import { getIssueSearch } from '@/server/search/issue'
import { invalidInput, runAction } from '@/server/web/action'
import { loadIssueDetail, loadProjectIssues } from '@/server/web/context'
import type { Actor } from '@/types/auth/schema'
import { idParamSchema, type ActionResult } from '@/types/common/schema'
import type { LancityDb } from '@/types/database/schema'
import { issueRelationTypes, reactionCodeParamSchema } from '@/types/issue/collab-schema'
import {
  detailIssueSearchSchema,
  detailCommentCursorSchema,
  createIssueInputSchema,
  createIssueLinkSchema,
  projectUserPropertyInputSchema,
  updateIssueInputSchema,
  updateIssueLinkSchema
} from '@/types/issue/schema'
import type {
  IssueDetailData,
  IssueEmbedItem,
  IssueRow,
  IssueHistorySnapshotPage,
  IssueVotesView
} from '@/types/issue/view-schema'
import { issueSearchQuerySchema } from '@/types/reporting/view-schema'

/** The cycle or module page an issue view belongs to. */
const containerSchema = z.object({ kind: z.enum(['cycle', 'module']), id: idParamSchema })

const scopeSchema = z.object({ slug: z.string().min(1).max(48), projectId: idParamSchema })
type Scope = { slug: string; projectId: number | string }

/** Run an action on a project's issues, then re-render the project pages (issue layouts, detail, pages). */
async function inProject<T>(
  scope: Scope,
  fn: (db: LancityDb, actor: Actor, slug: string, projectId: number) => Promise<T>,
  revalidate = true
): Promise<ActionResult<T>> {
  const parsed = scopeSchema.safeParse(scope)
  if (!parsed.success) return invalidInput
  const { slug, projectId } = parsed.data
  const result = await runAction((db, actor) => fn(db, actor, slug, projectId))
  if (result.ok && revalidate) {
    revalidatePath(linkto.projectIssues(slug, projectId))
    revalidatePath(`${linkto.workspace(slug)}/browse`, 'layout')
  }
  return result
}

/** Asset ids of the images in editor HTML (`<image-component src="12">`). */
function imageAssetIds(html: string | undefined) {
  const found = new Set<number>()
  for (const match of (html ?? '').matchAll(/<image-component\b[^>]*\bsrc="([1-9]\d*)"/g)) found.add(Number(match[1]))
  return [...found].slice(0, 50)
}

/**
 * Images pasted before the issue or comment existed were uploaded without an entity. Bind them to it now, like
 * Upstream's bulk asset call after a create. Only the caller's own unbound uploads are touched.
 */
async function bindImages(
  db: LancityDb,
  actor: Actor,
  slug: string,
  projectId: number,
  entityId: number,
  html: string | undefined
) {
  const assetIds = imageAssetIds(html)
  if (!assetIds.length) return
  await createProjectBulkAsset(db, actor, slug, projectId, entityId, { asset_ids: assetIds }).catch(error => {
    if (!(error instanceof ServiceError)) throw error
  })
}

export async function createIssueAction(
  scope: Scope,
  input: unknown,
  /** Create the issue inside this cycle or module, like upstream's quick add on their pages. */
  container?: unknown
): Promise<ActionResult<{ id: number; sequenceId: number }>> {
  const parsed = createIssueInputSchema.safeParse(input)
  const box = container == null ? null : containerSchema.safeParse(container)
  if (!parsed.success || (box && !box.success)) return invalidInput
  return inProject(scope, async (db, actor, slug, projectId) => {
    const issue = await createIssue(db, actor, slug, projectId, parsed.data)
    await bindImages(db, actor, slug, projectId, issue.id, parsed.data.descriptionHtml)
    if (box?.success && box.data.kind === 'cycle')
      await assignCycleIssues(db, actor, slug, projectId, box.data.id, [issue.id])
    if (box?.success && box.data.kind === 'module')
      await assignModuleIssues(db, actor, slug, projectId, box.data.id, [issue.id])
    return { id: issue.id, sequenceId: issue.sequenceId }
  })
}

export async function updateIssueAction(scope: Scope, issueId: number, input: unknown): Promise<ActionResult> {
  const id = idParamSchema.safeParse(issueId)
  const parsed = updateIssueInputSchema.safeParse(input)
  if (!id.success || !parsed.success) return invalidInput
  return inProject(scope, async (db, actor, slug, projectId) => {
    await updateIssue(db, actor, slug, projectId, id.data, parsed.data)
    return undefined
  })
}

export async function deleteIssueAction(scope: Scope, issueId: number): Promise<ActionResult> {
  const id = idParamSchema.safeParse(issueId)
  if (!id.success) return invalidInput
  return inProject(scope, async (db, actor, slug, projectId) => {
    await deleteIssue(db, actor, slug, projectId, id.data)
    return undefined
  })
}

export async function archiveIssueAction(scope: Scope, issueId: number): Promise<ActionResult> {
  const id = idParamSchema.safeParse(issueId)
  if (!id.success) return invalidInput
  return inProject(scope, async (db, actor, slug, projectId) => {
    await archiveIssue(db, actor, slug, projectId, id.data)
    return undefined
  })
}

const viewPatchSchema = z
  .object({
    displayFilters: z.record(z.string(), z.json()).optional(),
    displayProperties: z.record(z.string(), z.boolean()).optional(),
    filters: z.record(z.string(), z.array(z.string()).nullable()).optional()
  })
  .strict()

/**
 * Save part of the user's display settings. Keys this client does not know (for example from mobile) are kept. The
 * page is not re-rendered: the client already shows the new settings.
 */
export async function saveIssueViewAction(
  scope: Scope,
  patch: unknown,
  /** Save the settings of a cycle or module page instead of the project's issue layouts. */
  container?: unknown
): Promise<ActionResult> {
  const parsed = viewPatchSchema.safeParse(patch)
  const box = container == null ? null : containerSchema.safeParse(container)
  if (!parsed.success || (box && !box.success)) return invalidInput
  if (box?.success)
    return inProject(
      scope,
      async (db, actor, slug, projectId) => {
        const { kind, id } = box.data
        const current =
          kind === 'cycle'
            ? await getCycleUserProperties(db, actor, slug, projectId, id)
            : await getModuleUserProperties(db, actor, slug, projectId, id)
        const merge = (stored: unknown, next?: Record<string, unknown>) =>
          next ? { ...(stored && typeof stored === 'object' ? stored : {}), ...next } : undefined
        const input = {
          display_filters: merge(current?.displayFilters, parsed.data.displayFilters),
          display_properties: merge(current?.displayProperties, parsed.data.displayProperties),
          filters: merge(current?.filters, parsed.data.filters)
        }
        if (kind === 'cycle') await updateCycleUserProperties(db, actor, slug, projectId, id, input)
        else await updateModuleUserProperties(db, actor, slug, projectId, id, input as never)
        return undefined
      },
      false
    )
  return inProject(
    scope,
    async (db, actor, slug, projectId) => {
      const current = await getProjectUserDisplayProperty(db, actor, slug, projectId)
      const merge = (stored: unknown, next?: Record<string, unknown>) =>
        next ? { ...(stored && typeof stored === 'object' ? stored : {}), ...next } : undefined
      const input = projectUserPropertyInputSchema.safeParse({
        displayFilters: merge(current.displayFilters, parsed.data.displayFilters),
        displayProperties: merge(current.displayProperties, parsed.data.displayProperties),
        filters: merge(current.filters, parsed.data.filters)
      })
      if (!input.success) throw new ServiceError(400, 'VALIDATION_ERROR', 'Invalid display settings')
      await updateProjectUserDisplayProperty(db, actor, slug, projectId, input.data)
      return undefined
    },
    false
  )
}

export async function restoreIssueAction(scope: Scope, issueId: number): Promise<ActionResult> {
  const id = idParamSchema.safeParse(issueId)
  if (!id.success) return invalidInput
  return inProject(scope, async (db, actor, slug, projectId) => {
    await unarchiveIssue(db, actor, slug, projectId, id.data)
    return undefined
  })
}

const commentHtmlSchema = z.string().min(1).max(1_000_000)

export async function createCommentAction(scope: Scope, issueId: number, html: unknown): Promise<ActionResult> {
  const id = idParamSchema.safeParse(issueId)
  const parsed = commentHtmlSchema.safeParse(html)
  if (!id.success || !parsed.success) return invalidInput
  return inProject(scope, async (db, actor, slug, projectId) => {
    const comment = await createIssueComment(db, actor, slug, projectId, id.data, { comment_html: parsed.data })
    await bindImages(db, actor, slug, projectId, comment.id, parsed.data)
    return undefined
  })
}

export async function updateCommentAction(
  scope: Scope,
  issueId: number,
  commentId: number,
  html: unknown
): Promise<ActionResult> {
  const id = idParamSchema.safeParse(issueId)
  const comment = idParamSchema.safeParse(commentId)
  const parsed = commentHtmlSchema.safeParse(html)
  if (!id.success || !comment.success || !parsed.success) return invalidInput
  return inProject(scope, async (db, actor, slug, projectId) => {
    await updateIssueComment(db, actor, slug, projectId, id.data, comment.data, { comment_html: parsed.data })
    await bindImages(db, actor, slug, projectId, comment.data, parsed.data)
    return undefined
  })
}

export async function deleteCommentAction(scope: Scope, issueId: number, commentId: number): Promise<ActionResult> {
  const id = idParamSchema.safeParse(issueId)
  const comment = idParamSchema.safeParse(commentId)
  if (!id.success || !comment.success) return invalidInput
  return inProject(scope, async (db, actor, slug, projectId) => {
    await deleteIssueComment(db, actor, slug, projectId, id.data, comment.data)
    return undefined
  })
}

/** Make existing issues children of the issue. */
export async function addSubIssuesAction(scope: Scope, issueId: number, subIssueIds: unknown): Promise<ActionResult> {
  const id = idParamSchema.safeParse(issueId)
  const ids = z.array(idParamSchema).min(1).max(500).safeParse(subIssueIds)
  if (!id.success || !ids.success) return invalidInput
  return inProject(scope, async (db, actor, slug, projectId) => {
    await createSubIssues(db, actor, slug, projectId, id.data, { subIssueIds: ids.data })
    return undefined
  })
}

/** One action on an issue that only needs the issue id (and maybe another id), re-rendering the issue screens. */
function onIssue(
  scope: Scope,
  issueId: unknown,
  fn: (db: LancityDb, actor: Actor, slug: string, projectId: number, issueId: number) => Promise<unknown>
): Promise<ActionResult> {
  const id = idParamSchema.safeParse(issueId)
  if (!id.success) return Promise.resolve(invalidInput)
  return inProject(scope, async (db, actor, slug, projectId) => {
    await fn(db, actor, slug, projectId, id.data)
    return undefined
  })
}

export async function addRelationAction(
  scope: Scope,
  issueId: number,
  kind: unknown,
  relatedIds: unknown
): Promise<ActionResult> {
  const type = z.enum(issueRelationTypes).safeParse(kind)
  const ids = z.array(idParamSchema).min(1).max(50).safeParse(relatedIds)
  if (!type.success || !ids.success) return invalidInput
  return onIssue(scope, issueId, (db, actor, slug, projectId, id) =>
    createIssueRelations(db, actor, slug, projectId, id, { relation_type: type.data, issues: ids.data })
  )
}

export async function removeRelationAction(scope: Scope, issueId: number, relatedId: unknown): Promise<ActionResult> {
  const related = idParamSchema.safeParse(relatedId)
  if (!related.success) return invalidInput
  return onIssue(scope, issueId, (db, actor, slug, projectId, id) =>
    removeIssueRelation(db, actor, slug, projectId, id, related.data)
  )
}

export async function createLinkAction(scope: Scope, issueId: number, input: unknown): Promise<ActionResult> {
  const parsed = createIssueLinkSchema.safeParse(input)
  if (!parsed.success) return invalidInput
  return onIssue(scope, issueId, (db, actor, slug, projectId, id) =>
    createIssueLink(db, actor, slug, projectId, id, parsed.data)
  )
}

export async function updateLinkAction(
  scope: Scope,
  issueId: number,
  linkId: unknown,
  input: unknown
): Promise<ActionResult> {
  const link = idParamSchema.safeParse(linkId)
  const parsed = updateIssueLinkSchema.safeParse(input)
  if (!link.success || !parsed.success) return invalidInput
  return onIssue(scope, issueId, (db, actor, slug, projectId, id) =>
    updateIssueLink(db, actor, slug, projectId, id, link.data, parsed.data)
  )
}

export async function deleteLinkAction(scope: Scope, issueId: number, linkId: unknown): Promise<ActionResult> {
  const link = idParamSchema.safeParse(linkId)
  if (!link.success) return invalidInput
  return onIssue(scope, issueId, (db, actor, slug, projectId, id) =>
    deleteIssueLink(db, actor, slug, projectId, id, link.data)
  )
}

/** Attachments are uploaded through the API (the bytes go to R2 with progress); deleting is a plain action. */
export async function deleteAttachmentAction(
  scope: Scope,
  issueId: number,
  attachmentId: unknown
): Promise<ActionResult> {
  const attachment = idParamSchema.safeParse(attachmentId)
  if (!attachment.success) return invalidInput
  return onIssue(scope, issueId, (db, actor, slug, projectId, id) =>
    deleteIssueAttachment(db, getEnv().ASSET_BUCKET, actor, slug, projectId, id, attachment.data)
  )
}

/** Add or remove the user's reaction on the issue. */
export async function setIssueReactionAction(
  scope: Scope,
  issueId: number,
  code: unknown,
  on: boolean
): Promise<ActionResult> {
  const reaction = reactionCodeParamSchema.safeParse(code)
  if (!reaction.success) return invalidInput
  return onIssue(scope, issueId, (db, actor, slug, projectId, id) =>
    on
      ? createIssueReaction(db, actor, slug, projectId, id, { reaction: reaction.data })
      : deleteIssueReaction(db, actor, slug, projectId, id, reaction.data)
  )
}

/** Add or remove the user's reaction on a comment. */
export async function setCommentReactionAction(
  scope: Scope,
  commentId: unknown,
  code: unknown,
  on: boolean
): Promise<ActionResult> {
  const comment = idParamSchema.safeParse(commentId)
  const reaction = reactionCodeParamSchema.safeParse(code)
  if (!comment.success || !reaction.success) return invalidInput
  return inProject(scope, async (db, actor, slug, projectId) => {
    await (on
      ? createCommentReaction(db, actor, slug, projectId, comment.data, { reaction: reaction.data })
      : deleteCommentReaction(db, actor, slug, projectId, comment.data, reaction.data))
    return undefined
  })
}

/** Follow or stop following the issue (upstream "Subscribe"). */
export async function setSubscribedAction(scope: Scope, issueId: number, subscribed: boolean): Promise<ActionResult> {
  return onIssue(scope, issueId, (db, actor, slug, projectId, id) =>
    (subscribed ? addIssueSubscriber : removeIssueSubscriber)(db, actor, slug, projectId, id, actor.userId)
  )
}

/** Vote the issue up (`1`) or down (`-1`), or withdraw the vote (`null`). Returns the new totals. */
export async function setIssueVoteAction(
  scope: Scope,
  issueId: number,
  vote: unknown
): Promise<ActionResult<IssueVotesView>> {
  const id = idParamSchema.safeParse(issueId)
  const value = z.union([z.literal(1), z.literal(-1), z.null()]).safeParse(vote)
  if (!id.success || !value.success) return invalidInput
  return inProject(scope, async (db, actor, slug, projectId) => {
    const totals =
      value.data === null
        ? (await removeIssueVote(db, actor, slug, projectId, id.data),
          await getIssueVotes(db, actor, slug, projectId, id.data))
        : await voteOnIssue(db, actor, slug, projectId, id.data, { vote: value.data })
    return {
      up: Number(totals.up),
      down: Number(totals.down),
      vote: totals.vote === 1 || totals.vote === -1 ? totals.vote : null
    }
  })
}

/** The HTML of one saved description version, for upstream's version history dialog. Read only, nothing is revalidated. */
export async function getDescriptionVersionAction(
  scope: Scope,
  issueId: number,
  versionId: unknown
): Promise<ActionResult<{ html: string }>> {
  const id = idParamSchema.safeParse(issueId)
  const version = idParamSchema.safeParse(versionId)
  if (!id.success || !version.success) return invalidInput
  return inProject(
    scope,
    async (db, actor, slug, projectId) => {
      const row = await getDescriptionVersion(db, actor, slug, projectId, id.data, version.data)
      return { html: row.descriptionHtml ?? '<p></p>' }
    },
    false
  )
}

/** The last 30 property snapshots of the issue, newest first, for the History tab. Read only. */
export async function listIssueHistoryAction(
  scope: Scope,
  issueId: number
): Promise<ActionResult<IssueHistorySnapshotPage>> {
  const id = idParamSchema.safeParse(issueId)
  if (!id.success) return invalidInput
  return inProject(
    scope,
    async (db, actor, slug, projectId) => {
      const rows = await listIssueSnapshots(db, actor, slug, projectId, id.data)
      const parentIds = [...new Set(rows.map(row => row.parent).filter((id): id is number => id !== null))]
      const parents = parentIds.length
        ? await getIssueList(db, actor, slug, projectId, { issues: parentIds.join(',') })
        : []
      return {
        parents: parents.map(row => ({
          id: Number(row.id),
          sequenceId: Number(row.sequenceId),
          name: String(row.name)
        })),
        versions: rows.map(row => ({
          id: row.id,
          ownedById: row.ownedById,
          savedAt: (row.lastSavedAt ?? row.createdAt).toISOString(),
          name: row.name,
          stateId: row.state,
          priority: row.priority ?? 'none',
          assigneeIds: row.assignees ?? [],
          labelIds: row.labels ?? [],
          cycleId: row.cycle,
          moduleIds: row.modules ?? [],
          parentId: row.parent,
          estimatePointId: row.estimatePoint,
          startDate: row.startDate,
          targetDate: row.targetDate
        }))
      }
    },
    false
  )
}

/**
 * The peek panel's data for one issue, loaded when a card is clicked (the URL is only replaced, so the page itself is
 * not rendered again). Read only. A missing or hidden issue is `notFound`.
 */
export async function getIssueDetailAction(
  scope: Scope,
  issueId: unknown
): Promise<ActionResult<{ detail: IssueDetailData }>> {
  const parsed = scopeSchema.safeParse(scope)
  const id = idParamSchema.safeParse(issueId)
  if (!parsed.success || !id.success) return invalidInput
  try {
    const detail = await loadIssueDetail(parsed.data.slug, parsed.data.projectId, id.data)
    return { ok: true, data: { detail } }
  } catch {
    // `loadIssueDetail` calls `notFound()` for a missing issue or a service error.
    return { ok: false, error: 'notFound' }
  }
}

/** Lightweight, authorized issue picker search. Hierarchy exclusions apply before the limit. */
export async function searchDetailIssuesAction(scope: Scope, issueId: unknown, kind: unknown, search: unknown) {
  const id = idParamSchema.safeParse(issueId)
  const parsed = detailIssueSearchSchema.safeParse({ kind, search })
  if (!id.success || !parsed.success) return invalidInput
  return inProject(
    scope,
    (db, actor, slug, projectId) => searchDetailIssues(db, actor, slug, projectId, id.data, parsed.data),
    false
  )
}

/** Load older comments without changing the legacy unpaginated API. */
export async function getIssueCommentsPageAction(scope: Scope, issueId: unknown, cursor: unknown) {
  const id = idParamSchema.safeParse(issueId)
  const parsed = detailCommentCursorSchema.safeParse(cursor)
  if (!id.success || !parsed.success) return invalidInput
  return inProject(
    scope,
    async (db, actor, slug, projectId) => {
      const page = await listIssueCommentsPage(db, actor, slug, projectId, id.data, {
        id: parsed.data.id,
        createdAt: new Date(parsed.data.createdAt)
      })
      return {
        hasMore: page.hasMore,
        comments: page.comments.map(comment => ({
          id: comment.id,
          html: comment.commentHtml ?? '<p></p>',
          actor: comment.actorDetail?.id
            ? {
                id: comment.actorDetail.id,
                name: comment.actorDetail.name ?? '',
                image: comment.actorDetail.image ?? null
              }
            : null,
          createdAt: comment.createdAt.toISOString(),
          editedAt: comment.editedAt?.toISOString() ?? null,
          reactions: comment.commentReactions.map(item => ({ code: item.reaction, actorId: Number(item.actorId) }))
        }))
      }
    },
    false
  )
}

/** Property activity is loaded only when its feed or transition tab is viewed. */
export async function getIssuePropertyActivityAction(scope: Scope, issueId: unknown) {
  const id = idParamSchema.safeParse(issueId)
  if (!id.success) return invalidInput
  return inProject(
    scope,
    async (db, actor, slug, projectId) => {
      const rows = await listIssueHistory(db, actor, slug, projectId, id.data, { activity_type: 'issue-property' })
      return rows.map(raw => {
        const entry = raw as Record<string, unknown>
        const person = entry.actorDetail as { id?: number; name?: string | null; image?: string | null } | null
        return {
          id: Number(entry.id),
          verb: String(entry.verb ?? ''),
          field: entry.field == null ? null : String(entry.field),
          oldValue: entry.oldValue == null ? null : String(entry.oldValue),
          newValue: entry.newValue == null ? null : String(entry.newValue),
          oldIdentifier: entry.oldIdentifier == null ? null : Number(entry.oldIdentifier),
          newIdentifier: entry.newIdentifier == null ? null : Number(entry.newIdentifier),
          actor: person?.id ? { id: person.id, name: person.name ?? '', image: person.image ?? null } : null,
          createdAt: (entry.createdAt as Date).toISOString()
        }
      })
    },
    false
  )
}

/** Load the project-wide candidates only when a planning picker is opened. */
export async function getProjectIssuesAction(scope: Scope): Promise<ActionResult<IssueRow[]>> {
  const parsed = scopeSchema.safeParse(scope)
  if (!parsed.success) return invalidInput
  try {
    return { ok: true, data: await loadProjectIssues(parsed.data.slug, parsed.data.projectId) }
  } catch {
    return { ok: false, error: 'notFound' }
  }
}

export async function searchIssueEmbedsAction(scope: Scope, search: unknown) {
  const parsed = issueSearchQuerySchema.safeParse({ search })
  if (!parsed.success) return invalidInput
  return inProject(
    scope,
    async (db, actor, slug, projectId) => {
      const rows = await getIssueSearch(db, actor, slug, projectId, { search: parsed.data.search?.trim() }, 20)
      return rows.map(row => ({
        id: Number(row.id),
        name: String(row.name),
        sequenceId: Number(row.sequenceId)
      }))
    },
    false
  )
}

export async function getIssueEmbedAction(
  scope: Scope,
  issueId: unknown
): Promise<ActionResult<IssueEmbedItem | null>> {
  const id = idParamSchema.safeParse(issueId)
  if (!id.success) return invalidInput
  return inProject(
    scope,
    async (db, actor, slug, projectId) => {
      const [row] = await getIssueList(db, actor, slug, projectId, { issues: String(id.data) })
      return row
        ? {
            id: Number(row.id),
            name: String(row.name),
            sequenceId: Number(row.sequenceId),
            stateId: row.stateId == null ? null : Number(row.stateId)
          }
        : null
    },
    false
  )
}
