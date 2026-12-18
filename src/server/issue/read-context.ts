import type { IssueReadContext } from '@/types/issue/schema'
import type { Actor } from '@/types/auth/schema'
import type { LancityDb } from '@/types/database/schema'

/** A short-lived cache for one read-only issue detail assembly. Never reuse across writes. */
export function createIssueReadContext(
  db: LancityDb,
  actor: Actor,
  slug: string,
  projectId: number,
  issueId: number
): IssueReadContext {
  const values = new Map<string, Promise<unknown>>()
  return Object.freeze({
    issueId,
    read<T>(
      key: string,
      currentDb: LancityDb,
      currentActor: Actor,
      currentSlug: string,
      currentProjectId: number,
      currentIssueId: number,
      load: () => Promise<T>
    ): Promise<T> {
      if (
        db !== currentDb ||
        actor.userId !== currentActor.userId ||
        slug !== currentSlug ||
        projectId !== currentProjectId ||
        issueId !== currentIssueId
      )
        throw new Error('Issue read context scope mismatch')
      let value = values.get(key)
      if (!value) {
        value = load()
        values.set(key, value)
      }
      return value as Promise<T>
    }
  })
}
