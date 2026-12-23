import { and, eq, sql, type SQL } from 'drizzle-orm'
import { mcpMutationRequests } from '@/db/schema/mcp'
import { ServiceError } from '@/server/common/errors'
import { sha256Hex } from '@/server/common/rate-limit'
import type { LancityDb } from '@/types/database/schema'
import type { McpIdempotencyInput } from '@/types/mcp/schema'

export async function prepareMcpMutation(
  db: LancityDb,
  { tokenId, requestId }: McpIdempotencyInput,
  tool: 'create_issue' | 'add_issue_comment',
  input: unknown
) {
  const fingerprint = await sha256Hex(JSON.stringify(input))

  return {
    async replayId() {
      const [row] = await db
        .select({ fingerprint: mcpMutationRequests.fingerprint, resourceId: mcpMutationRequests.resourceId })
        .from(mcpMutationRequests)
        .where(
          and(
            eq(mcpMutationRequests.tokenId, tokenId),
            eq(mcpMutationRequests.tool, tool),
            eq(mcpMutationRequests.requestId, requestId)
          )
        )
      if (row && row.fingerprint !== fingerprint)
        throw new ServiceError(
          409,
          'MCP_REQUEST_ID_CONFLICT',
          'This request ID has already been used with different arguments'
        )
      return row?.resourceId
    },

    /** A concurrent retry loses the unique insert and rolls back its entire mutation batch. */
    record(resourceId: SQL<number>) {
      return db.insert(mcpMutationRequests)
        .select(sql`select null, ${tokenId}, ${tool}, ${requestId}, ${fingerprint}, result.id
        from (select ${resourceId} as id) result where result.id is not null`)
    }
  }
}
