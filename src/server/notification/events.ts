/** Job types owned by the notification domain. Handlers live in `jobs/index.ts`. */
export const NOTIFICATION_JOB = {
  /** Sent by `issue.activity` when `notification: true` (upstream `notifications` task). */
  issue: 'notification.issue',
  /**
   * Upstream `stack_email_notification`: group unprocessed logs and queue one message per channel, receiver and
   * issue. The name predates the other channels and is kept for queued messages.
   */
  emailStack: 'notification.email.stack',
  /** Upstream `send_email_notification`. */
  emailSend: 'notification.email.send',
  /** Lancity: the Slack DM of `send_email_notification`, through the workspace's bot token. */
  slackSend: 'notification.slack.send',
  /** Lancity: a ready Slack DM to one user (the Slack side of transactional emails). */
  slackDirect: 'notification.slack.direct'
} as const
