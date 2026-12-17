import { createInsertSchema, createSelectSchema } from 'drizzle-zod'
import { z } from 'zod'
import { NOTIFICATION_CHANNELS } from '@/db/schema/columns'
import {
  analyticViews,
  issueViews,
  notificationLogs,
  notifications,
  stickies,
  userFavorites,
  userNotificationPreferences,
  userRecentVisits
} from '@/db/schema/notification'
import { jsonValueSchema } from '@/types/database/schema'

const issueViewFields = {
  query: () => jsonValueSchema,
  access: () => z.literal([0, 1]),
  filters: () => jsonValueSchema,
  displayFilters: () => jsonValueSchema,
  displayProperties: () => jsonValueSchema,
  logoProps: () => jsonValueSchema,
  richFilters: () => jsonValueSchema
}
export const issueViewSchema = createSelectSchema(issueViews, issueViewFields).strict()
export const issueViewInsertSchema = createInsertSchema(issueViews, issueViewFields).omit({ id: true }).strict()
export type IssueView = z.infer<typeof issueViewSchema>
export type IssueViewInsert = z.infer<typeof issueViewInsertSchema>

const analyticViewFields = {
  query: () => jsonValueSchema,
  queryDict: () => jsonValueSchema
}
export const analyticViewSchema = createSelectSchema(analyticViews, analyticViewFields).strict()
export const analyticViewInsertSchema = createInsertSchema(analyticViews, analyticViewFields)
  .omit({ id: true })
  .strict()
export type AnalyticView = z.infer<typeof analyticViewSchema>
export type AnalyticViewInsert = z.infer<typeof analyticViewInsertSchema>

export const userFavoriteSchema = createSelectSchema(userFavorites).strict()
export const userFavoriteInsertSchema = createInsertSchema(userFavorites).omit({ id: true }).strict()
export type UserFavorite = z.infer<typeof userFavoriteSchema>
export type UserFavoriteInsert = z.infer<typeof userFavoriteInsertSchema>

export const userRecentVisitSchema = createSelectSchema(userRecentVisits).strict()
export const userRecentVisitInsertSchema = createInsertSchema(userRecentVisits).omit({ id: true }).strict()
export type UserRecentVisit = z.infer<typeof userRecentVisitSchema>
export type UserRecentVisitInsert = z.infer<typeof userRecentVisitInsertSchema>

const stickieFields = {
  description: () => jsonValueSchema,
  logoProps: () => jsonValueSchema
}
export const stickieSchema = createSelectSchema(stickies, stickieFields).strict()
export const stickieInsertSchema = createInsertSchema(stickies, stickieFields).omit({ id: true }).strict()
export type Stickie = z.infer<typeof stickieSchema>
export type StickieInsert = z.infer<typeof stickieInsertSchema>

const notificationFields = {
  data: () => jsonValueSchema,
  message: () => jsonValueSchema
}
export const notificationSchema = createSelectSchema(notifications, notificationFields).strict()
export const notificationInsertSchema = createInsertSchema(notifications, notificationFields)
  .omit({ id: true })
  .strict()
export type Notification = z.infer<typeof notificationSchema>
export type NotificationInsert = z.infer<typeof notificationInsertSchema>

export const userNotificationPreferenceSchema = createSelectSchema(userNotificationPreferences).strict()
export const userNotificationPreferenceInsertSchema = createInsertSchema(userNotificationPreferences)
  .omit({ id: true })
  .strict()
export type UserNotificationPreference = z.infer<typeof userNotificationPreferenceSchema>
export type UserNotificationPreferenceInsert = z.infer<typeof userNotificationPreferenceInsertSchema>

const notificationLogFields = {
  data: () => jsonValueSchema
}
export const notificationLogSchema = createSelectSchema(notificationLogs, notificationLogFields).strict()
export const notificationLogInsertSchema = createInsertSchema(notificationLogs, notificationLogFields)
  .omit({ id: true })
  .strict()
export type NotificationLog = z.infer<typeof notificationLogSchema>
export type NotificationLogInsert = z.infer<typeof notificationLogInsertSchema>

/** Delivery channels of notifications (`channel` of preferences, logs and workspace credentials). */
export { NOTIFICATION_CHANNELS, type NotificationChannel } from '@/db/schema/columns'
export const notificationChannelSchema = z.enum(NOTIFICATION_CHANNELS)

/** Kinds of update a user can turn on or off per channel, as the snake_case keys of the upstream API. */
export const NOTIFICATION_PREFERENCE_KEYS = [
  'property_change',
  'state_change',
  'issue_completed',
  'comment',
  'mention'
] as const
export type NotificationPreferenceKey = (typeof NOTIFICATION_PREFERENCE_KEYS)[number]
export type NotificationPreferenceFlags = Record<NotificationPreferenceKey, boolean>
/** The account notification settings: the flags of every channel. */
export type NotificationSettings = Record<(typeof NOTIFICATION_CHANNELS)[number], NotificationPreferenceFlags>

const queryBoolean = z.enum(['true', 'false']).transform(value => value === 'true')
export const notificationListQuerySchema = z
  .object({
    snoozed: queryBoolean.default(false),
    archived: queryBoolean.default(false),
    read: queryBoolean.optional(),
    mentioned: queryBoolean.default(false),
    type: z
      .string()
      .default('all')
      .transform(value => value.split(','))
      .refine(
        values =>
          values.length > 0 && values.every(value => ['all', 'subscribed', 'assigned', 'created'].includes(value))
      )
  })
  .strip()
export const notificationSnoozeSchema = z
  .object({
    snoozed_till: z.iso
      .datetime({ offset: true })
      .transform(value => new Date(value))
      .nullable()
  })
  .strict()
const notificationMarkTypeSchema = z.enum(['all', 'watching', 'subscribed', 'assigned', 'created'])
export const notificationMarkAllSchema = z
  .object({
    snoozed: z.boolean().default(false),
    archived: z.boolean().default(false),
    mentioned: z.boolean().optional(),
    type: z.union([notificationMarkTypeSchema, z.array(notificationMarkTypeSchema).min(1).max(5)]).default('all')
  })
  .strict()
export const notificationPreferencesUpdateSchema = z
  .object({
    property_change: z.boolean().optional(),
    state_change: z.boolean().optional(),
    comment: z.boolean().optional(),
    mention: z.boolean().optional(),
    issue_completed: z.boolean().optional()
  })
  .strict()
  .refine(value => Object.keys(value).length > 0)
export type NotificationListQuery = z.output<typeof notificationListQuerySchema>
export type NotificationMarkAll = z.output<typeof notificationMarkAllSchema>
export type NotificationPreferencesUpdate = z.output<typeof notificationPreferencesUpdateSchema>

const preferenceFlagsSchema = z
  .object(
    Object.fromEntries(NOTIFICATION_PREFERENCE_KEYS.map(key => [key, z.boolean()])) as Record<
      NotificationPreferenceKey,
      z.ZodBoolean
    >
  )
  .strict()
/** Save of the account notification settings: the full set of flags of one or more channels. */
export const notificationSettingsUpdateSchema = z
  .partialRecord(notificationChannelSchema, preferenceFlagsSchema)
  .refine(value => Object.keys(value).length > 0)
export type NotificationSettingsUpdate = z.output<typeof notificationSettingsUpdateSchema>

/** Slack connection of a workspace as its settings page shows it; the bot token is never sent to the browser. */
export type WorkspaceSlackConnection = {
  active: boolean
  teamId: string
  teamName: string
  botUserId: string
  updatedAt: string
}
/** A Slack bot token (`xoxb-…`), pasted by a workspace admin. */
export const slackBotTokenSchema = z
  .string()
  .trim()
  .max(255)
  .regex(/^xoxb-[\w-]+$/)
