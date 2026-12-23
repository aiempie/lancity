import { queryIssueAttachments } from '@/server/issue/attachment'
import { collabIssue, parsePage } from '@/server/issue/collab-access'
import { presentIssueReactions, queryIssueReactions } from '@/server/issue/reaction'
import { queryDescriptionVersions } from '@/server/issue/version'
import { presentIssueVotes, queryIssueVotes } from '@/server/issue/vote'
import type { Actor } from '@/types/auth/schema'
import type { LancityDb } from '@/types/database/schema'
import type { IssueReadContext } from '@/types/issue/schema'

/** One authorized, read-only batch for the metadata used by the web issue detail. */
export async function getIssueDetailMetadata(
  db: LancityDb,
  actor: Actor,
  slug: string,
  projectId: number,
  issueId: number,
  readContext?: IssueReadContext
) {
  // Attachment's hideFromGuest changes the error status only for guests who cannot view this issue;
  // those guests cannot view the other metadata either, so the common authorization rejects them.
  await collabIssue(db, actor, slug, projectId, issueId, { includeArchived: true, readContext })
  const [attachments, reactions, votes, versions] = await db.batch([
    queryIssueAttachments(db, projectId, issueId),
    queryIssueReactions(db, projectId, issueId),
    queryIssueVotes(db, actor, projectId, issueId),
    queryDescriptionVersions(db, projectId, issueId, { per_page: 50 })
  ])
  return {
    attachments,
    reactions: presentIssueReactions(reactions),
    votes: presentIssueVotes(votes),
    versions: parsePage(versions, 50)
  }
}
