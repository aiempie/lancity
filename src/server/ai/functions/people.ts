import { inArray } from 'drizzle-orm'
import { user } from '@/db/schema/auth'
import type { AiFunctionContext } from './types'

/** Display names of members by id, for function results the model reads (ids alone mean nothing in a report). */
export async function memberNames(context: AiFunctionContext, ids: (number | null | undefined)[]) {
  const unique = [...new Set(ids.filter((id): id is number => typeof id === 'number'))]
  if (!unique.length) return new Map<number, string>()
  const rows = await context.db.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, unique))
  return new Map(rows.map(row => [row.id, row.name]))
}

/** Done of the work items that count: cancelled ones are left out, like the progress of cycles and modules. */
export const percentDone = (counts: { totalIssues: number; completedIssues: number; cancelledIssues: number }) => {
  const counted = counts.totalIssues - counts.cancelledIssues
  return counted > 0 ? Math.round((counts.completedIssues / counted) * 100) : 0
}
