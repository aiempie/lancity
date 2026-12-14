import { htmlToText, shownValues, type IssueEmailContext } from '@/server/notification/email'

/**
 * Slack Web API client and message rendering for notifications sent by a workspace's bot token. Requests go to
 * the fixed host slack.com, so they need no URL validation. Bot scopes: `chat:write` (DMs to a user id land in the
 * Messages tab of the app's App Home) and `users:read.email` (`users.lookupByEmail`).
 */

const SLACK_API = 'https://slack.com/api'
const REQUEST_TIMEOUT_MS = 15_000

/** Error codes that a retry cannot fix: the token or the recipient is wrong. */
const PERMANENT_ERRORS = new Set([
  'not_authed',
  'invalid_auth',
  'account_inactive',
  'token_revoked',
  'token_expired',
  'no_permission',
  'missing_scope',
  'not_allowed_token_type',
  'invalid_arguments',
  'invalid_blocks',
  'channel_not_found',
  'users_not_found',
  'user_not_found',
  'user_disabled',
  'cannot_dm_bot',
  'msg_too_long',
  'team_access_not_granted',
  'ekm_access_denied'
])
/** Errors meaning the token itself no longer works, so the workspace connection is marked inactive. */
export const SLACK_TOKEN_ERRORS: ReadonlySet<string> = new Set([
  'not_authed',
  'invalid_auth',
  'account_inactive',
  'token_revoked',
  'token_expired',
  'not_allowed_token_type',
  'team_access_not_granted'
])

export class SlackApiError extends Error {
  constructor(
    readonly code: string,
    /** Seconds to wait from a 429 `Retry-After` header. */
    readonly retryAfter?: number
  ) {
    super(`Slack API error: ${code}`)
  }
  get permanent() {
    return PERMANENT_ERRORS.has(this.code)
  }
}

export type SlackFetch = typeof fetch

type SlackResponse = { ok: boolean; error?: string } & Record<string, unknown>

/** POST one Web API method. Throws `SlackApiError` for `ok: false`, rate limits and HTTP failures. */
export async function callSlack(
  token: string,
  method: string,
  body: Record<string, unknown>,
  fetcher: SlackFetch = fetch
): Promise<SlackResponse> {
  let response: Response
  try {
    response = await fetcher(`${SLACK_API}/${method}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    })
  } catch {
    throw new SlackApiError('request_failed')
  }
  if (response.status === 429) {
    const retryAfter = Number(response.headers.get('retry-after'))
    throw new SlackApiError('ratelimited', Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined)
  }
  if (!response.ok) throw new SlackApiError(`http_${response.status}`)
  const data = (await response.json().catch(() => null)) as SlackResponse | null
  if (!data || typeof data.ok !== 'boolean') throw new SlackApiError('invalid_response')
  if (!data.ok) throw new SlackApiError(String(data.error ?? 'unknown_error'))
  return data
}

export type SlackTeam = { teamId: string; teamName: string; botUserId: string; url: string }

/** `auth.test`: checks a bot token and names its Slack team. */
export async function slackAuthTest(token: string, fetcher?: SlackFetch): Promise<SlackTeam> {
  const data = await callSlack(token, 'auth.test', {}, fetcher)
  return {
    teamId: String(data.team_id ?? ''),
    teamName: String(data.team ?? ''),
    botUserId: String(data.user_id ?? ''),
    url: String(data.url ?? '')
  }
}

export type SlackMember = { id: string; name: string }

/** `users.lookupByEmail` (form encoded, as the method documents). Null when no active member has that email. */
export async function slackLookupUserByEmail(
  token: string,
  email: string,
  fetcher: SlackFetch = fetch
): Promise<SlackMember | null> {
  let response: Response
  try {
    response = await fetcher(`${SLACK_API}/users.lookupByEmail`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ email }).toString(),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    })
  } catch {
    throw new SlackApiError('request_failed')
  }
  if (response.status === 429) {
    const retryAfter = Number(response.headers.get('retry-after'))
    throw new SlackApiError('ratelimited', Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined)
  }
  if (!response.ok) throw new SlackApiError(`http_${response.status}`)
  const data = (await response.json().catch(() => null)) as
    | (SlackResponse & {
        user?: {
          id?: string
          name?: string
          real_name?: string
          deleted?: boolean
          is_bot?: boolean
          profile?: { display_name?: string; real_name?: string }
        }
      })
    | null
  if (!data || typeof data.ok !== 'boolean') throw new SlackApiError('invalid_response')
  if (!data.ok) {
    if (data.error === 'users_not_found') return null
    throw new SlackApiError(String(data.error ?? 'unknown_error'))
  }
  const user = data.user
  if (!user?.id || user.deleted || user.is_bot) return null
  const name = user.profile?.display_name || user.profile?.real_name || user.real_name || user.name || user.id
  return { id: user.id, name }
}

export type SlackMessage = { text: string; blocks?: SlackBlock[] }
type SlackText = { type: 'mrkdwn' | 'plain_text'; text: string }
export type SlackBlock =
  | { type: 'section'; text: SlackText }
  | { type: 'context'; elements: SlackText[] }
  | { type: 'divider' }
  | { type: 'actions'; elements: { type: 'button'; text: SlackText; url: string; style?: 'primary' }[] }

/** `chat.postMessage` to a user id: opens the bot's DM with that user when needed. */
export async function slackPostMessage(token: string, channel: string, message: SlackMessage, fetcher?: SlackFetch) {
  await callSlack(token, 'chat.postMessage', { channel, unfurl_links: false, unfurl_media: false, ...message }, fetcher)
}

// ------------------------------------------------------------------ rendering

/** Slack mrkdwn control characters (https://docs.slack.dev/messaging/formatting-message-text). */
export const escapeMrkdwn = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
/** A link in mrkdwn. The URL cannot hold `|` or `>`, so they are percent-encoded. */
export const mrkdwnLink = (url: string, label: string) =>
  `<${url.replace(/\|/g, '%7C').replace(/>/g, '%3E')}|${escapeMrkdwn(label)}>`

/** Section text is limited to 3,000 characters, button labels to 75; a message to 50 blocks. */
const SECTION_LIMIT = 3000
const MAX_BLOCKS = 50
const clip = (text: string, limit: number) => (text.length > limit ? `${text.slice(0, limit - 1)}…` : text)
const section = (text: string): SlackBlock => ({
  type: 'section',
  text: { type: 'mrkdwn', text: clip(text, SECTION_LIMIT) }
})
const fieldLabel = (field: string) => {
  const label = field.replace(/_/g, ' ')
  return label.charAt(0).toUpperCase() + label.slice(1)
}

export type IssueSlackContext = Omit<IssueEmailContext, 'receiverEmail'>

/** Slack version of `renderIssueUpdatesEmail`: the same grouped updates and comments, then a button. */
export function renderIssueUpdatesSlack(ctx: IssueSlackContext): SlackMessage {
  const first = ctx.updates[0]?.actorName ?? ctx.comments[0]?.actorName ?? 'Someone'
  const others = ctx.actorsInvolved > 1 ? ' and others' : ''
  const blocks: SlackBlock[] = [
    section(`${mrkdwnLink(ctx.issueUrl, ctx.issueIdentifier)} ${escapeMrkdwn(ctx.issueName)}`),
    {
      type: 'context',
      elements: [
        { type: 'mrkdwn', text: `${escapeMrkdwn(ctx.workspace)} / ${mrkdwnLink(ctx.projectUrl, ctx.project)}` }
      ]
    },
    section(`${escapeMrkdwn(ctx.summary)} *${escapeMrkdwn(first)}*${others}.`)
  ]
  for (const update of ctx.updates) {
    const lines = Object.entries(update.changes).map(([field, change]) => {
      const removed = shownValues(change.old_value).map(value => `~${escapeMrkdwn(value)}~`)
      const added = shownValues(change.new_value).map(value => `*${escapeMrkdwn(value)}*`)
      const values =
        removed.length && added.length
          ? `${removed.join(', ')} → ${added.join(', ')}`
          : [...removed, ...added].join(', ')
      return `• ${escapeMrkdwn(fieldLabel(field))}: ${values || '–'}`
    })
    const time = update.activityTime ? `  _${escapeMrkdwn(update.activityTime)}_` : ''
    blocks.push(section(`*${escapeMrkdwn(update.actorName)}*${time}\n${lines.join('\n')}`))
  }
  for (const comment of ctx.comments) {
    const quoted = comment.values
      .map(value => htmlToText(value).trim())
      .filter(Boolean)
      .map(text => escapeMrkdwn(text).replace(/^/gm, '>'))
      .join('\n')
    if (quoted) blocks.push(section(`*${escapeMrkdwn(comment.actorName)}*\n${quoted}`))
  }
  const footer: SlackBlock[] = [
    {
      type: 'actions',
      elements: [
        {
          type: 'button',
          text: { type: 'plain_text', text: clip(`View ${ctx.entityType}`, 75) },
          url: ctx.issueUrl,
          style: 'primary'
        }
      ]
    },
    {
      type: 'context',
      elements: [{ type: 'mrkdwn', text: mrkdwnLink(ctx.preferenceUrl, 'Manage your notification preferences') }]
    }
  ]
  const body = blocks.slice(0, MAX_BLOCKS - footer.length)
  return {
    text: clip(`${ctx.issueIdentifier} ${ctx.issueName}: ${ctx.summary} ${first}${others}.`, SECTION_LIMIT),
    blocks: [...body, ...footer]
  }
}

/** Slack version of `linkEmail`: a heading, one paragraph and a button. */
export function linkSlackMessage(heading: string, paragraph: string, label: string, url: string): SlackMessage {
  return {
    text: clip(`${heading}: ${paragraph}`, SECTION_LIMIT),
    blocks: [
      section(`*${escapeMrkdwn(heading)}*\n${escapeMrkdwn(paragraph)}`),
      { type: 'actions', elements: [{ type: 'button', text: { type: 'plain_text', text: clip(label, 75) }, url }] }
    ]
  }
}
