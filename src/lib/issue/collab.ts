import { apiV1Routes, linkto } from '@/data/linkto'

/** Upstream's quick reactions (`ISSUE_REACTION_EMOJI_CODES`): decimal code points, joined by `-` for sequences. */
export const REACTION_CODES = ['128077', '128078', '128516', '128165', '128533', '129505', '9992', '128064'] as const

/** The emoji of a stored reaction code; unknown codes render as they are. */
export function emojiFromCode(code: string) {
  const points = code.split('-').map(Number)
  if (!points.length || points.some(point => !Number.isInteger(point) || point < 0 || point > 0x10ffff)) return code
  return String.fromCodePoint(...points)
}

/** Reactions grouped by code, in first-use order, with who reacted. */
export function groupReactions(reactions: { code: string; actorId: number }[]) {
  const groups = new Map<string, number[]>()
  for (const { code, actorId } of reactions) groups.set(code, [...(groups.get(code) ?? []), actorId])
  return [...groups].map(([code, actorIds]) => ({ code, actorIds }))
}

/** Attachments larger than this are refused by the Worker (`FILE_SIZE_LIMIT`, default 5 MiB). */
export const ATTACHMENT_MAX_SIZE = 5 * 1024 * 1024

/** API path of an issue's attachments, or of one attachment (download, confirm, delete). */
export function attachmentApiPath(slug: string, projectId: number, issueId: number, attachmentId?: number) {
  const pattern = `${linkto.apiProject}${attachmentId === undefined ? apiV1Routes.attachments : apiV1Routes.attachment}`
  const values: Record<string, string> = {
    slug,
    projectId: String(projectId),
    issueId: String(issueId),
    attachmentId: String(attachmentId ?? '')
  }
  return `${linkto.apiV1}${pattern.replace(/:([A-Za-z]+)/g, (_, key: string) => encodeURIComponent(values[key] ?? ''))}`
}

/** Human file size: 980 B, 12.3 kB, 4.1 MB. */
export function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} kB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
