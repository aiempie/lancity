import { and, eq, inArray, isNull } from 'drizzle-orm'
import { workspaceNotificationChannels } from '@/db/schema/ext-notification'
import { userNotificationPreferences } from '@/db/schema/notification'
import { enqueueJob } from '@/server/common/jobs'
import type { InfraEnv } from '@/server/common/env'
import { NOTIFICATION_JOB } from '@/server/notification/events'
import type { SlackMessage } from '@/server/notification/slack'
import type { LancityDb } from '@/types/database/schema'
import type { SlackDirectJob } from '@/types/notification/notification-schema'

/**
 * Slack side of the transactional emails (project added, export ready, webhook disabled). They have no preference
 * of their own, so like the email they ignore the flags, except that Slack only goes to users who turned on at
 * least one kind of Slack notification. Nothing is returned when the workspace has no active Slack connection.
 * This module has no `cloudflare:workers` import, so callers stay loadable in Node tests.
 */
export async function slackRecipients(db: LancityDb, workspaceId: number, userIds: number[]): Promise<number[]> {
  const ids = [...new Set(userIds)]
  if (!ids.length) return []
  const [connected] = await db
    .select({ id: workspaceNotificationChannels.id })
    .from(workspaceNotificationChannels)
    .where(
      and(
        eq(workspaceNotificationChannels.workspaceId, workspaceId),
        eq(workspaceNotificationChannels.channel, 'slack'),
        eq(workspaceNotificationChannels.isActive, true)
      )
    )
    .limit(1)
  if (!connected) return []
  const enabled = new Set<number>()
  for (let i = 0; i < ids.length; i += 80) {
    const rows = await db
      .select()
      .from(userNotificationPreferences)
      .where(
        and(
          inArray(userNotificationPreferences.userId, ids.slice(i, i + 80)),
          eq(userNotificationPreferences.channel, 'slack'),
          isNull(userNotificationPreferences.workspaceId),
          isNull(userNotificationPreferences.projectId),
          isNull(userNotificationPreferences.deletedAt)
        )
      )
    for (const row of rows)
      if (row.propertyChange || row.stateChange || row.issueCompleted || row.comment || row.mention)
        enabled.add(row.userId)
  }
  return ids.filter(id => enabled.has(id))
}

/** The `notification.slack.direct` job of one user. */
export const slackDirectJob = (workspaceId: number, userId: number, message: SlackMessage) => ({
  type: NOTIFICATION_JOB.slackDirect,
  payload: { workspaceId, userId, text: message.text, blocks: message.blocks } satisfies SlackDirectJob
})

/** Queue the Slack message for every recipient (see `slackRecipients`). Failures are the caller's to log. */
export async function queueSlackDirect(
  env: InfraEnv,
  db: LancityDb,
  workspaceId: number,
  userIds: number[],
  message: SlackMessage
) {
  for (const userId of await slackRecipients(db, workspaceId, userIds))
    await enqueueJob(env, slackDirectJob(workspaceId, userId, message))
}
