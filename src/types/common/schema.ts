import { z } from 'zod'

/** A database id: a positive safe integer. */
export const positiveIdSchema = z.number().int().positive().safe()

/**
 * An id from a URL segment, a search param, a form field or a Server Action argument. URL and form values are
 * strings, so only canonical decimal strings are accepted ("12", not "012", "1e3" or " 12"); numbers pass through.
 */
export const idParamSchema = z
  .union([
    positiveIdSchema,
    z
      .string()
      .regex(/^[1-9]\d*$/)
      .transform(Number)
  ])
  .pipe(positiveIdSchema)

export const idListParamSchema = z.array(idParamSchema).max(100)

/** First value of a search param that may repeat. */
export function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

/**
 * Result of a Server Action of the web app. `error` is a key of the `errors` message group when the failure is
 * one the user can act on; anything else is reported as `actionFailed`.
 */
export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string }
export type WebPage<T> = { items: T[]; total: number; page: number; pageCount: number }
export type TablePaginationProps = Pick<WebPage<unknown>, 'page' | 'pageCount'> & {
  onPageChange: (page: number) => void
}
