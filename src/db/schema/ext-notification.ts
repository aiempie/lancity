import { sql } from 'drizzle-orm'
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
  type AnySQLiteColumn,
  type SQLiteTableExtraConfigValue
} from 'drizzle-orm/sqlite-core'
import type { JsonValue } from '@/types/database/schema'
import { user } from './auth'
import { auditTimestamps, auditUsers, notificationChannel, now, timestamp } from './columns'
import { workspaces } from './workspace'

/**
 * Expiring lock of one notification send (replaces upstream's Redis `SET NX EX` in `acquire_lock`). The key holds
 * the channel, issue, receiver and log ids, so a redelivered send job cannot deliver the same message twice.
 */
export const notificationEmailLocks = sqliteTable(
  'notification_email_locks',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    key: text('key', { length: 255 }).notNull(),
    expiresAt: integer('expires_at').notNull(),
    createdAt: now('created_at').notNull()
  },
  (table): SQLiteTableExtraConfigValue[] => [
    uniqueIndex('notification_email_locks_key_unique').on(table.key),
    index('notification_email_locks_expires_at_idx').on(table.expiresAt)
  ]
)

/**
 * Lancity: credentials of a delivery channel for one workspace, set by its admins in the workspace settings. For
 * Slack, `credentials` is the bot token encrypted with `encryptData` and `config` holds the Slack team and bot ids
 * read from `auth.test`.
 */
export const workspaceNotificationChannels = sqliteTable(
  'workspace_notification_channels',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    ...auditTimestamps(),
    ...auditUsers(),
    workspaceId: integer('workspace_id')
      .notNull()
      .references((): AnySQLiteColumn => workspaces.id, { onDelete: 'cascade' }),
    channel: notificationChannel().notNull(),
    credentials: text('credentials').notNull(),
    config: text('config', { mode: 'json' }).$type<JsonValue>().notNull().default({}),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true)
  },
  (table): SQLiteTableExtraConfigValue[] => [
    check('workspace_notification_channels_config_json', sql`json_valid(${table.config})`),
    uniqueIndex('workspace_notification_channels_workspace_id_channel_unique').on(table.workspaceId, table.channel),
    index('workspace_notification_channels_created_by_id_idx').on(table.createdById),
    index('workspace_notification_channels_updated_by_id_idx').on(table.updatedById)
  ]
)

/**
 * Lancity: the account of a user on a delivery channel, per workspace (each workspace has its own Slack team).
 * `externalId` is the Slack user id found by `users.lookupByEmail`; null means the lookup found nobody, and the
 * lookup is retried after a day. `lookupValue` is the email that was looked up (the Slack email of the profile, or
 * the Lancity email), so a change of either looks up again.
 */
export const userNotificationAccounts = sqliteTable(
  'user_notification_accounts',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    ...auditTimestamps(),
    userId: integer('user_id')
      .notNull()
      .references((): AnySQLiteColumn => user.id, { onDelete: 'cascade' }),
    workspaceId: integer('workspace_id')
      .notNull()
      .references((): AnySQLiteColumn => workspaces.id, { onDelete: 'cascade' }),
    channel: notificationChannel().notNull(),
    externalId: text('external_id', { length: 255 }),
    lookupValue: text('lookup_value', { length: 255 }).notNull(),
    checkedAt: timestamp('checked_at').notNull()
  },
  (table): SQLiteTableExtraConfigValue[] => [
    uniqueIndex('user_notification_accounts_user_id_workspace_id_channel_unique').on(
      table.userId,
      table.workspaceId,
      table.channel
    ),
    index('user_notification_accounts_workspace_id_idx').on(table.workspaceId)
  ]
)
