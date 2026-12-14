import type { NotificationChannel } from '@/types/notification/schema'

/** Upstream `get_default_preference` (PD-1455): legacy JSON default of the preference model, kept for reference. */
export function getDefaultPreference() {
  return {
    property_change: { email: true },
    state: { email: true },
    comment: { email: true },
    mentions: { email: true }
  }
}

/** Column defaults of `user_notification_preferences`: every kind of email is on until the user changes it. */
export const DEFAULT_NOTIFICATION_PREFERENCE = {
  propertyChange: true,
  stateChange: true,
  comment: true,
  mention: true,
  issueCompleted: true
} as const

/** Lancity: Slack messages are off until the user turns them on. */
const SLACK_DEFAULT_PREFERENCE = {
  propertyChange: false,
  stateChange: false,
  comment: false,
  mention: false,
  issueCompleted: false
} as const

export type PreferenceFlags = { [K in keyof typeof DEFAULT_NOTIFICATION_PREFERENCE]: boolean }

/** Flags of a user without a stored row for `channel`, and of the row created for a new user. */
export const defaultPreferenceFlags = (channel: NotificationChannel): PreferenceFlags =>
  channel === 'email' ? DEFAULT_NOTIFICATION_PREFERENCE : SLACK_DEFAULT_PREFERENCE
