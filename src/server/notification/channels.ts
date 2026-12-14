import { and, eq } from 'drizzle-orm'
import { user } from '@/db/schema/auth'
import { userNotificationAccounts, workspaceNotificationChannels } from '@/db/schema/ext-notification'
import { profiles } from '@/db/schema/identity'
import { ServiceError } from '@/server/common/errors'
import { decryptData, encryptData } from '@/server/instance/encryption'
import {
  SLACK_TOKEN_ERRORS,
  SlackApiError,
  slackAuthTest,
  slackLookupUserByEmail,
  slackPostMessage,
  type SlackFetch,
  type SlackMessage
} from '@/server/notification/slack'
import { getWorkspace } from '@/server/workspace/service'
import type { Actor } from '@/types/auth/schema'
import type { LancityDb } from '@/types/database/schema'
import type { WorkspaceSlackConnection } from '@/types/notification/schema'
import { EUserRole } from '@/types/permission/schema'

/** A user whose email matched nobody on Slack is looked up again after this long. */
const NOT_FOUND_RETRY_MS = 24 * 60 * 60 * 1000

const logJson = (level: 'info' | 'warn', label: string, data: Record<string, unknown>) =>
  console[level === 'info' ? 'log' : 'warn'](JSON.stringify({ level, label, ...data }))

type SlackConfig = { teamId?: string; teamName?: string; botUserId?: string; url?: string }
export type WorkspaceSlack = { id: number; token: string; teamId: string }

/** The active Slack connection of a workspace with its decrypted bot token, or null. */
export async function loadWorkspaceSlack(db: LancityDb, workspaceId: number): Promise<WorkspaceSlack | null> {
  const [row] = await db
    .select()
    .from(workspaceNotificationChannels)
    .where(
      and(
        eq(workspaceNotificationChannels.workspaceId, workspaceId),
        eq(workspaceNotificationChannels.channel, 'slack'),
        eq(workspaceNotificationChannels.isActive, true)
      )
    )
    .limit(1)
  if (!row) return null
  const token = await decryptData(row.credentials)
  if (!token) return null
  return { id: row.id, token, teamId: String((row.config as SlackConfig).teamId ?? '') }
}

/** The email Slack knows the user by: the Slack email of their profile, or else their Lancity email. */
export async function slackEmailOf(db: LancityDb, userId: number): Promise<string | null> {
  const [row] = await db
    .select({ email: user.email, slackEmail: profiles.slackEmail })
    .from(user)
    .leftJoin(profiles, eq(profiles.userId, user.id))
    .where(eq(user.id, userId))
  return row ? row.slackEmail || row.email : null
}

/**
 * The Slack user id of a Lancity user in the workspace's Slack team, looked up by `email` (see `slackEmailOf`) once
 * and stored in `user_notification_accounts`. Null when no Slack member has that email.
 */
export async function resolveSlackUser(
  db: LancityDb,
  slack: WorkspaceSlack,
  workspaceId: number,
  userId: number,
  email: string,
  fetcher?: SlackFetch
): Promise<string | null> {
  const [account] = await db
    .select()
    .from(userNotificationAccounts)
    .where(
      and(
        eq(userNotificationAccounts.userId, userId),
        eq(userNotificationAccounts.workspaceId, workspaceId),
        eq(userNotificationAccounts.channel, 'slack')
      )
    )
    .limit(1)
  const sameEmail = account?.lookupValue === email
  if (account && sameEmail && account.externalId) return account.externalId
  if (account && sameEmail && Date.now() - account.checkedAt.getTime() < NOT_FOUND_RETRY_MS) return null
  const externalId = (await slackLookupUserByEmail(slack.token, email, fetcher))?.id ?? null
  const values = { externalId, lookupValue: email, checkedAt: new Date() }
  await db
    .insert(userNotificationAccounts)
    .values({ userId, workspaceId, channel: 'slack', ...values })
    .onConflictDoUpdate({
      target: [userNotificationAccounts.userId, userNotificationAccounts.workspaceId, userNotificationAccounts.channel],
      set: { ...values, updatedAt: new Date() }
    })
  return externalId
}

const slackAccountOf = (workspaceId: number, userId: number) =>
  and(
    eq(userNotificationAccounts.userId, userId),
    eq(userNotificationAccounts.workspaceId, workspaceId),
    eq(userNotificationAccounts.channel, 'slack')
  )

const forgetSlackUser = (db: LancityDb, workspaceId: number, userId: number) =>
  db.delete(userNotificationAccounts).where(slackAccountOf(workspaceId, userId))

/**
 * Send a DM through the workspace's bot. Returns false when nothing could be sent and a retry would not help (no
 * connection, no Slack account, revoked token); a revoked token also turns the connection off. Rate limits and
 * Slack outages throw, so the queue retries the job.
 */
export async function sendSlackToUser(
  db: LancityDb,
  workspaceId: number,
  userId: number,
  message: SlackMessage,
  fetcher?: SlackFetch
): Promise<boolean> {
  const slack = await loadWorkspaceSlack(db, workspaceId)
  if (!slack) return false
  const email = await slackEmailOf(db, userId)
  if (!email) return false
  try {
    const slackUserId = await resolveSlackUser(db, slack, workspaceId, userId, email, fetcher)
    if (!slackUserId) return false
    await slackPostMessage(slack.token, slackUserId, message, fetcher)
    return true
  } catch (error) {
    if (!(error instanceof SlackApiError) || !error.permanent) throw error
    if (SLACK_TOKEN_ERRORS.has(error.code)) {
      await db
        .update(workspaceNotificationChannels)
        .set({ isActive: false })
        .where(eq(workspaceNotificationChannels.id, slack.id))
      logJson('warn', 'notification.slack', {
        message: 'Slack token rejected, connection turned off',
        workspaceId,
        code: error.code
      })
    } else {
      // The stored member may have left the team: look the user up again next time.
      if (error.code === 'channel_not_found' || error.code === 'user_not_found')
        await forgetSlackUser(db, workspaceId, userId)
      logJson('warn', 'notification.slack', {
        message: 'Slack message not sent',
        workspaceId,
        userId,
        code: error.code
      })
    }
    return false
  }
}

// ------------------------------------------------------------------ workspace settings (admins)

/** The Slack connection shown in the workspace settings, without the token. */
export async function getSlackConnection(
  db: LancityDb,
  actor: Actor,
  slug: string
): Promise<WorkspaceSlackConnection | null> {
  const { workspace } = await getWorkspace(db, actor, slug, EUserRole.ADMIN)
  const [row] = await db
    .select()
    .from(workspaceNotificationChannels)
    .where(
      and(
        eq(workspaceNotificationChannels.workspaceId, workspace.id),
        eq(workspaceNotificationChannels.channel, 'slack')
      )
    )
    .limit(1)
  if (!row) return null
  const config = row.config as SlackConfig
  return {
    active: row.isActive,
    teamId: String(config.teamId ?? ''),
    teamName: String(config.teamName ?? ''),
    botUserId: String(config.botUserId ?? ''),
    updatedAt: row.updatedAt.toISOString()
  }
}

/**
 * Store a bot token after `auth.test` accepts it. A token of another Slack team drops the stored Slack user ids,
 * since they belong to the old team.
 */
export async function connectSlack(db: LancityDb, actor: Actor, slug: string, token: string, fetcher?: SlackFetch) {
  const { workspace } = await getWorkspace(db, actor, slug, EUserRole.ADMIN)
  let team
  try {
    team = await slackAuthTest(token, fetcher)
  } catch (error) {
    if (error instanceof SlackApiError && error.permanent)
      throw new ServiceError(400, 'SLACK_TOKEN_INVALID', 'Slack did not accept the bot token')
    throw new ServiceError(502, 'SLACK_REQUEST_FAILED', 'Slack could not be reached')
  }
  const credentials = await encryptData(token)
  const config = { teamId: team.teamId, teamName: team.teamName, botUserId: team.botUserId, url: team.url }
  const [previous] = await db
    .select({ config: workspaceNotificationChannels.config })
    .from(workspaceNotificationChannels)
    .where(
      and(
        eq(workspaceNotificationChannels.workspaceId, workspace.id),
        eq(workspaceNotificationChannels.channel, 'slack')
      )
    )
  await db
    .insert(workspaceNotificationChannels)
    .values({
      workspaceId: workspace.id,
      channel: 'slack',
      credentials,
      config,
      isActive: true,
      createdById: actor.userId,
      updatedById: actor.userId
    })
    .onConflictDoUpdate({
      target: [workspaceNotificationChannels.workspaceId, workspaceNotificationChannels.channel],
      set: { credentials, config, isActive: true, updatedById: actor.userId, updatedAt: new Date() }
    })
  if (previous && (previous.config as SlackConfig).teamId !== team.teamId) await forgetSlackTeam(db, workspace.id)
  return getSlackConnection(db, actor, slug)
}

const forgetSlackTeam = (db: LancityDb, workspaceId: number) =>
  db
    .delete(userNotificationAccounts)
    .where(and(eq(userNotificationAccounts.workspaceId, workspaceId), eq(userNotificationAccounts.channel, 'slack')))

/** Remove the token and the stored Slack user ids. Logs not yet sent to Slack are dropped by the send job. */
export async function disconnectSlack(db: LancityDb, actor: Actor, slug: string) {
  const { workspace } = await getWorkspace(db, actor, slug, EUserRole.ADMIN)
  await db
    .delete(workspaceNotificationChannels)
    .where(
      and(
        eq(workspaceNotificationChannels.workspaceId, workspace.id),
        eq(workspaceNotificationChannels.channel, 'slack')
      )
    )
  await forgetSlackTeam(db, workspace.id)
}

/** Send a sample DM to the admin who asks, to check the token and the email match. Ignores preferences. */
export async function sendSlackTest(
  db: LancityDb,
  actor: Actor,
  slug: string,
  message: SlackMessage,
  fetcher?: SlackFetch
) {
  const { workspace } = await getWorkspace(db, actor, slug, EUserRole.ADMIN)
  const slack = await loadWorkspaceSlack(db, workspace.id)
  if (!slack) throw new ServiceError(400, 'SLACK_NOT_CONNECTED', 'Slack is not connected to this workspace')
  const email = (await slackEmailOf(db, actor.userId)) ?? ''
  try {
    // The test always looks the user up again, so a fixed email shows at once.
    await forgetSlackUser(db, workspace.id, actor.userId)
    const slackUserId = await resolveSlackUser(db, slack, workspace.id, actor.userId, email, fetcher)
    if (!slackUserId) throw new ServiceError(400, 'SLACK_USER_NOT_FOUND', 'No Slack member has your email address')
    await slackPostMessage(slack.token, slackUserId, message, fetcher)
  } catch (error) {
    if (error instanceof ServiceError) throw error
    if (error instanceof SlackApiError && SLACK_TOKEN_ERRORS.has(error.code))
      throw new ServiceError(400, 'SLACK_TOKEN_INVALID', 'Slack did not accept the bot token')
    throw new ServiceError(502, 'SLACK_REQUEST_FAILED', 'Slack could not be reached')
  }
}
