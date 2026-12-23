import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { apiTokens } from './integration'

export const mcpMutationRequests = sqliteTable(
  'mcp_mutation_requests',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    tokenId: integer('token_id')
      .notNull()
      .references(() => apiTokens.id, { onDelete: 'cascade' }),
    tool: text('tool').notNull(),
    requestId: text('request_id').notNull(),
    fingerprint: text('fingerprint').notNull(),
    // Keep the record even if the issue or comment is deleted, so a retry cannot recreate it.
    resourceId: integer('resource_id').notNull()
  },
  table => [uniqueIndex('mcp_mutation_requests_token_tool_request_key').on(table.tokenId, table.tool, table.requestId)]
)
