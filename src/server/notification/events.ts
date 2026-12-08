/** Job types owned by the notification domain. Handlers live in `jobs/index.ts`. */
export const NOTIFICATION_JOB = {
  /** Sent by `issue.activity` when `notification: true` (upstream `notifications` task). */
  issue: 'notification.issue',
  /** Upstream `stack_email_notification`: group unprocessed logs and queue one email per receiver and issue. */
  emailStack: 'notification.email.stack',
  /** Upstream `send_email_notification`. */
  emailSend: 'notification.email.send'
} as const
