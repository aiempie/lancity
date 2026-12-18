import { and, asc, count, desc, eq, gt, isNotNull, isNull, like, lte, notLike, or, sql, type SQL } from 'drizzle-orm'
import { notifications, userNotificationPreferences } from '@/db/schema/notification'
import { ServiceError } from '@/server/common/errors'
import { OffsetPaginator, paginate } from '@/server/common/pagination'
import {
  loadNotificationDetails,
  notificationTypeFilter,
  queryNotification as notificationScope
} from '@/server/notification/queries'
import { defaultPreferenceFlags } from '@/server/notification/model-rules'
import { presentNotification } from '@/server/notification/presenters'
import { getWorkspace } from '@/server/workspace/service'
import type { Actor } from '@/types/auth/schema'
import type { LancityDb } from '@/types/database/schema'
import {
  NOTIFICATION_CHANNELS,
  type NotificationChannel,
  type NotificationListQuery,
  type NotificationMarkAll,
  type NotificationPreferencesUpdate,
  type NotificationSettings,
  type NotificationSettingsUpdate
} from '@/types/notification/schema'
import { EUserRole } from '@/types/permission/schema'

export async function requireReportingWorkspace(db: LancityDb, actor: Actor, slug: string) {
  return getWorkspace(db, actor, slug)
}

function listConditions(
  workspaceId: number,
  userId: number,
  guest: boolean,
  filter: Omit<NotificationListQuery, 'mentioned'> & { mentioned?: boolean },
  now: Date
): (SQL | undefined)[] {
  return [
    notificationScope(workspaceId, userId),
    eq(notifications.entityName, 'issue'),
    filter.archived ? isNotNull(notifications.archivedAt) : isNull(notifications.archivedAt),
    filter.snoozed
      ? gt(notifications.snoozedTill, now)
      : or(lte(notifications.snoozedTill, now), isNull(notifications.snoozedTill)),
    filter.read === undefined
      ? undefined
      : filter.read
        ? isNotNull(notifications.readAt)
        : isNull(notifications.readAt),
    filter.mentioned === undefined
      ? undefined
      : filter.mentioned
        ? like(notifications.sender, '%mentioned%')
        : notLike(notifications.sender, '%mentioned%'),
    notificationTypeFilter(filter.type, workspaceId, userId, guest)
  ]
}
export async function listNotifications(
  db: LancityDb,
  actor: Actor,
  slug: string,
  filter: NotificationListQuery,
  now = new Date()
) {
  const { workspace, membership } = await requireReportingWorkspace(db, actor, slug)
  return db
    .select()
    .from(notifications)
    .where(and(...listConditions(workspace.id, actor.userId, membership.role === EUserRole.GUEST, filter, now)))
    .orderBy(notifications.snoozedTill, desc(notifications.createdAt), desc(notifications.id))
    .limit(100)
}

type PageQuery = URLSearchParams | Record<string, string | undefined | null>
const queryParam = (query: PageQuery, name: string) =>
  (query instanceof URLSearchParams ? query.get(name) : query[name]) || undefined
/** Upstream `sanitize_order_by` with `NOTIFICATION_ORDER_BY_ALLOWLIST`. */
const NOTIFICATION_ORDER_BY = { created_at: notifications.createdAt, updated_at: notifications.updatedAt }

/** Attach `triggered_by_details` and the intake flags (upstream `NotificationSerializer`). */
export async function presentNotifications(db: LancityDb, rows: (typeof notifications.$inferSelect)[]) {
  if (!rows.length) return []
  const details = await loadNotificationDetails(db, rows[0].workspaceId, rows)
  return rows.map(row => presentNotification(row, details))
}

/**
 * NotificationViewSet.list (PD-0701, PD-0702): a plain array, or the paginated body when both `per_page` and
 * `cursor` are given. Without pagination the order is snooze time then newest first, as in upstream.
 */
export async function listNotificationItems(
  db: LancityDb,
  actor: Actor,
  slug: string,
  filter: NotificationListQuery,
  query: PageQuery = {}
) {
  if (!queryParam(query, 'per_page') || !queryParam(query, 'cursor')) {
    return presentNotifications(db, await listNotifications(db, actor, slug, filter))
  }
  return listNotificationPage(db, actor, slug, filter, query)
}

export async function listNotificationPage(
  db: LancityDb,
  actor: Actor,
  slug: string,
  filter: NotificationListQuery,
  query: PageQuery,
  now = new Date()
) {
  const { workspace, membership } = await requireReportingWorkspace(db, actor, slug)
  const where = and(...listConditions(workspace.id, actor.userId, membership.role === EUserRole.GUEST, filter, now))
  const requested = queryParam(query, 'order_by') ?? '-created_at'
  const key = requested.replace(/^-/, '')
  const orderBy = Object.hasOwn(NOTIFICATION_ORDER_BY, key) ? requested : '-created_at'
  const column = NOTIFICATION_ORDER_BY[orderBy.replace(/^-/, '') as keyof typeof NOTIFICATION_ORDER_BY]
  const direction = orderBy.startsWith('-') ? desc : asc
  return paginate(query, {
    paginator: new OffsetPaginator({
      orderBy,
      fetch: (offset, limit) =>
        db
          .select()
          .from(notifications)
          .where(where)
          .orderBy(direction(column), direction(notifications.id))
          .limit(limit)
          .offset(offset),
      count: async () => (await db.select({ total: count() }).from(notifications).where(where))[0].total
    }),
    onResults: rows => presentNotifications(db, rows) as never
  })
}

async function findNotification(db: LancityDb, workspaceId: number, userId: number, id: number) {
  const [row] = await db
    .select()
    .from(notifications)
    .where(and(eq(notifications.id, id), notificationScope(workspaceId, userId)))
  if (!row) throw new ServiceError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found')
  return row
}

/** NotificationViewSet.retrieve (PD-0699). */
export async function getNotification(db: LancityDb, actor: Actor, slug: string, id: number) {
  const { workspace } = await requireReportingWorkspace(db, actor, slug)
  return findNotification(db, workspace.id, actor.userId, id)
}

/** NotificationViewSet.destroy (PD-0698): soft delete of the receiver's own notification. */
export async function deleteNotification(db: LancityDb, actor: Actor, slug: string, id: number) {
  const { workspace } = await requireReportingWorkspace(db, actor, slug)
  await findNotification(db, workspace.id, actor.userId, id)
  await db
    .update(notifications)
    .set({ deletedAt: new Date(), updatedById: actor.userId })
    .where(and(eq(notifications.id, id), eq(notifications.receiverId, actor.userId), isNull(notifications.deletedAt)))
}
export async function snoozeNotification(db: LancityDb, actor: Actor, slug: string, id: number, until: Date | null) {
  const { workspace } = await requireReportingWorkspace(db, actor, slug)
  const [row] = await db
    .update(notifications)
    .set({ snoozedTill: until, updatedById: actor.userId })
    .where(and(eq(notifications.id, id), notificationScope(workspace.id, actor.userId)))
    .returning()
  if (!row) throw new ServiceError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found')
  return row
}
export async function setNotificationState(
  db: LancityDb,
  actor: Actor,
  slug: string,
  id: number,
  field: 'read' | 'archive',
  enabled: boolean
) {
  const { workspace } = await requireReportingWorkspace(db, actor, slug)
  const values =
    field === 'read' ? { readAt: enabled ? new Date() : null } : { archivedAt: enabled ? new Date() : null }
  const [row] = await db
    .update(notifications)
    .set({ ...values, updatedById: actor.userId })
    .where(and(eq(notifications.id, id), notificationScope(workspace.id, actor.userId)))
    .returning()
  if (!row) throw new ServiceError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found')
  return row
}
export async function unreadNotificationCounts(db: LancityDb, actor: Actor, slug: string, now = new Date()) {
  const { workspace, membership } = await requireReportingWorkspace(db, actor, slug)
  return unreadNotificationCountsForMember(db, actor, { workspace, role: membership.role }, now)
}

/** Caller must supply a workspace membership already checked for this actor. */
export async function unreadNotificationCountsForMember(
  db: LancityDb,
  actor: Actor,
  context: { workspace: { id: number }; role: number },
  now = new Date()
) {
  const [row] = await db
    .select({
      watching: sql<number>`count(*) filter (where ${notLike(notifications.sender, '%mentioned%')})`,
      mentioned: sql<number>`count(*) filter (where ${like(notifications.sender, '%mentioned%')})`
    })
    .from(notifications)
    .where(
      and(
        ...listConditions(
          context.workspace.id,
          actor.userId,
          context.role === EUserRole.GUEST,
          {
            archived: false,
            snoozed: false,
            read: false,
            type: ['all']
          },
          now
        )
      )
    )
  return { total_unread_notifications_count: row.watching, mention_unread_notifications_count: row.mentioned }
}
export async function markAllNotificationsRead(
  db: LancityDb,
  actor: Actor,
  slug: string,
  filter: NotificationMarkAll,
  now = new Date()
) {
  const { workspace, membership } = await requireReportingWorkspace(db, actor, slug)
  const type = Array.isArray(filter.type) ? filter.type : [filter.type]
  await db
    .update(notifications)
    .set({ readAt: now, updatedById: actor.userId })
    .where(
      and(
        ...listConditions(
          workspace.id,
          actor.userId,
          membership.role === EUserRole.GUEST,
          {
            ...filter,
            read: false,
            type
          },
          now
        )
      )
    )
}
const accountScope = (userId: number, channel: NotificationChannel) =>
  and(
    eq(userNotificationPreferences.userId, userId),
    eq(userNotificationPreferences.channel, channel),
    isNull(userNotificationPreferences.workspaceId),
    isNull(userNotificationPreferences.projectId),
    isNull(userNotificationPreferences.deletedAt)
  )

/**
 * The account-level preference row of one channel, created with the channel defaults when missing (Slack starts
 * off). The REST API (GET /users/me/notification-preferences) reads the email row, as upstream has no channels.
 */
export async function getNotificationPreferences(db: LancityDb, actor: Actor, channel: NotificationChannel = 'email') {
  const flag = (value: boolean) => (value ? 1 : 0)
  const flags = defaultPreferenceFlags(channel)
  await db.run(sql`insert or ignore into user_notification_preferences
    (user_id, created_by_id, updated_by_id, channel, property_change, state_change, comment, mention, issue_completed)
    select ${actor.userId}, ${actor.userId}, ${actor.userId}, ${channel}, ${flag(flags.propertyChange)},
      ${flag(flags.stateChange)}, ${flag(flags.comment)}, ${flag(flags.mention)}, ${flag(flags.issueCompleted)}
    where not exists (select 1 from user_notification_preferences where user_id = ${actor.userId} and channel = ${channel}
      and workspace_id is null and project_id is null and deleted_at is null)`)
  const [row] = await db.select().from(userNotificationPreferences).where(accountScope(actor.userId, channel)).limit(1)
  return row
}

export async function updateNotificationPreferences(
  db: LancityDb,
  actor: Actor,
  input: NotificationPreferencesUpdate,
  channel: NotificationChannel = 'email'
) {
  const preference = await getNotificationPreferences(db, actor, channel)
  const [row] = await db
    .update(userNotificationPreferences)
    .set({
      propertyChange: input.property_change,
      stateChange: input.state_change,
      comment: input.comment,
      mention: input.mention,
      issueCompleted: input.issue_completed,
      updatedById: actor.userId
    })
    .where(and(eq(userNotificationPreferences.id, preference.id), accountScope(actor.userId, channel)))
    .returning()
  return row
}

const flagsOf = (row: {
  propertyChange: boolean
  stateChange: boolean
  issueCompleted: boolean
  comment: boolean
  mention: boolean
}) => ({
  property_change: row.propertyChange,
  state_change: row.stateChange,
  issue_completed: row.issueCompleted,
  comment: row.comment,
  mention: row.mention
})

/** Lancity account settings: the flags of every channel. */
export async function getNotificationSettings(db: LancityDb, actor: Actor): Promise<NotificationSettings> {
  const entries = []
  for (const channel of NOTIFICATION_CHANNELS)
    entries.push([channel, flagsOf(await getNotificationPreferences(db, actor, channel))] as const)
  return Object.fromEntries(entries) as NotificationSettings
}

/** Save the flags of the given channels, then return every channel. */
export async function updateNotificationSettings(db: LancityDb, actor: Actor, input: NotificationSettingsUpdate) {
  for (const channel of NOTIFICATION_CHANNELS) {
    const flags = input[channel]
    if (flags) await updateNotificationPreferences(db, actor, flags, channel)
  }
  return getNotificationSettings(db, actor)
}
