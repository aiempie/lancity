import { z } from 'zod'
import { jsonValueSchema } from '@/types/database/schema'
import { STICKY_GRID } from '@/types/issue/view-schema'

const id = z.number().int().positive().safe()
const MAX_CONTENT_BYTES = 10 * 1024 * 1024

/**
 * Sticky input schema (PD-0047). `workspace` and `owner` are read only and unknown keys are ignored.
 * HTML sanitising and binary validation need no D1 and run in `src/server/sticky/model-rules.ts`.
 */
export const stickyApiInputSchema = z
  .object({
    name: z.string().nullable().optional(),
    description: jsonValueSchema.optional(),
    description_html: z.string().optional(),
    /** Base64 encoded Yjs document. */
    description_binary: z
      .string()
      .max(Math.ceil((MAX_CONTENT_BYTES * 4) / 3) + 4)
      .nullable()
      .optional(),
    logo_props: jsonValueSchema.optional(),
    color: z.string().max(255).nullable().optional(),
    background_color: z.string().max(255).nullable().optional(),
    sort_order: z.number().finite().optional(),
    /** Lancity: marked to avoid accidental edits. */
    is_locked: z.boolean().optional(),
    /** Lancity: pinned to its place on the stickies grid. */
    is_pinned: z.boolean().optional(),
    /** Lancity: place and size on the stickies grid, in cells; null lets the page place the card. */
    x: z
      .number()
      .int()
      .min(0)
      .max(STICKY_GRID.cols - 1)
      .nullable()
      .optional(),
    y: z.number().int().min(0).max(STICKY_GRID.maxY).nullable().optional(),
    w: z.number().int().min(1).max(STICKY_GRID.cols).nullable().optional(),
    h: z.number().int().min(1).max(STICKY_GRID.maxH).nullable().optional()
  })
  .strip()
export type StickyApiInput = z.output<typeof stickyApiInputSchema>

/** Query of the sticky list: `query` filters on the stripped description; pagination follows `paginate`. */
export const stickyListQuerySchema = z.object({ query: z.string().trim().max(200).optional() }).strip()
export type StickyListQuery = z.output<typeof stickyListQuerySchema>

const jsonObject = z.record(z.string(), z.unknown())

/** Payload of the `notification.issue` job, sent by `issue.activity`. */
export const notificationIssueJobSchema = z.object({
  type: z.string().min(1),
  issueId: id.nullable().optional(),
  actorId: id.nullable().optional(),
  projectId: id,
  subscriber: z.boolean().default(true),
  issueActivitiesCreated: z.array(jsonObject).nullable().optional(),
  truncated: z.boolean().default(false),
  requestedData: jsonObject.nullable().optional(),
  currentInstance: jsonObject.nullable().optional()
})
export type NotificationIssueJob = z.output<typeof notificationIssueJobSchema>

/** Payload of `notification.email.send` (`send_email_notification`). The data is reloaded from the logs. */
export const emailNotificationJobSchema = z.object({
  issueId: id,
  receiverId: id,
  emailNotificationIds: z.array(id).min(1).max(500)
})
export type EmailNotificationJob = z.output<typeof emailNotificationJobSchema>

/** Payload of `notification.slack.send`: the Slack logs of one receiver and issue (`notification_logs` ids). */
export const slackNotificationJobSchema = z.object({
  issueId: id,
  receiverId: id,
  notificationLogIds: z.array(id).min(1).max(500)
})
export type SlackNotificationJob = z.output<typeof slackNotificationJobSchema>

/** Payload of `notification.slack.direct`: a ready message for one user, sent through the workspace's bot. */
export const slackDirectJobSchema = z.object({
  workspaceId: id,
  userId: id,
  text: z.string().min(1).max(4000),
  blocks: z.array(jsonObject).max(50).optional()
})
export type SlackDirectJob = z.input<typeof slackDirectJobSchema>
