import { sql } from 'drizzle-orm'
import {
  check,
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
  type AnySQLiteColumn
} from 'drizzle-orm/sqlite-core'
import type { UIMessage } from 'ai'
import type {
  AiAgentMcpTools,
  AiApprovalMode,
  AiChatFileType,
  AiDocumentKind,
  AiMcpField,
  AiMcpStoredHeader,
  AiMcpOwnerScope,
  AiMcpScope,
  AiMcpTool,
  AiMcpTransport,
  AiPriceTier,
  AiProviderType,
  AiShareAudience,
  AiUsageStatus
} from '@/types/ai/schema'
import { user } from './auth'
import { issues } from './issue'
import { auditTimestamps, auditUsers, now, timestamp } from './columns'
import { projects, workspaces } from './workspace'

/**
 * AI providers (Lancity feature, not in upstream). One row per account at a provider: its type, API key and, for
 * OpenAI-compatible endpoints, the base URL. The API key is encrypted with `INSTANCE_ENCRYPTION_KEY` and never sent to
 * a client.
 */
export const aiProviders = sqliteTable('ai_providers', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  ...auditTimestamps(),
  ...auditUsers(),
  name: text('name', { length: 255 }).notNull(),
  type: text('type').$type<AiProviderType>().notNull(),
  apiKey: text('api_key').notNull().default(''),
  baseUrl: text('base_url'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0)
})

/**
 * Models of a provider. `model_id` is what the provider API expects, typed freely by the admin. Prices are USD per
 * million tokens as decimal strings with up to 8 places; a missing price counts as free.
 */
export const aiModels = sqliteTable(
  'ai_models',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    ...auditTimestamps(),
    ...auditUsers(),
    providerId: integer('provider_id')
      .notNull()
      .references((): AnySQLiteColumn => aiProviders.id, { onDelete: 'cascade' }),
    modelId: text('model_id', { length: 255 }).notNull(),
    label: text('label', { length: 255 }).notNull().default(''),
    inputPrice: text('input_price'),
    outputPrice: text('output_price'),
    cacheReadPrice: text('cache_read_price'),
    cacheWritePrice: text('cache_write_price'),
    pricingTiers: text('pricing_tiers', { mode: 'json' }).$type<AiPriceTier[]>().notNull().default([]),
    pricingSource: text('pricing_source'),
    pricingFetchedAt: timestamp('pricing_fetched_at'),
    supportsTools: integer('supports_tools', { mode: 'boolean' }).notNull().default(true),
    /**
     * The provider's own web search works with the model (OpenAI and OpenAI-compatible endpoints through the Responses
     * API, Anthropic, Google), so a chat can turn on web search.
     */
    supportsWebSearch: integer('supports_web_search', { mode: 'boolean' }).notNull().default(false),
    /** Input tokens the model accepts; null uses `AI_DEFAULT_CONTEXT_WINDOW`. */
    contextWindow: integer('context_window'),
    /** USD per generated image, for a model an agent uses to make images; null counts as free. */
    imagePrice: text('image_price'),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0)
  },
  table => [
    uniqueIndex('ai_models_provider_id_model_id_unique').on(table.providerId, table.modelId),
    check('ai_models_pricing_tiers_json', sql`json_valid(${table.pricingTiers})`)
  ]
)

/** Agents: a named job (chat, writing, summaries…) with its own prompt, settings and models. */
export const aiAgents = sqliteTable('ai_agents', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  ...auditTimestamps(),
  ...auditUsers(),
  name: text('name', { length: 255 }).notNull(),
  description: text('description').notNull().default(''),
  systemPrompt: text('system_prompt').notNull().default(''),
  temperature: real('temperature'),
  maxOutputTokens: integer('max_output_tokens'),
  /** Names of Lancity functions (`src/server/ai/functions`) the agent may call. */
  functions: text('functions', { mode: 'json' }).$type<string[]>().notNull().default([]),
  /** The model the agent makes images with in chat (`generate_image`); null means it cannot make images. */
  imageModelId: integer('image_model_id').references((): AnySQLiteColumn => aiModels.id, { onDelete: 'set null' }),
  /** Whether the agent also gets the MCP servers added in workspace, project and user settings. */
  allowCustomMcp: integer('allow_custom_mcp', { mode: 'boolean' }).notNull().default(false),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0)
})

/** Models an agent may run on, from any provider, in display order. The user picks one when using the agent. */
export const aiAgentModels = sqliteTable(
  'ai_agent_models',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    agentId: integer('agent_id')
      .notNull()
      .references((): AnySQLiteColumn => aiAgents.id, { onDelete: 'cascade' }),
    modelId: integer('model_id')
      .notNull()
      .references((): AnySQLiteColumn => aiModels.id, { onDelete: 'cascade' }),
    sortOrder: integer('sort_order').notNull().default(0)
  },
  table => [uniqueIndex('ai_agent_models_agent_id_model_id_unique').on(table.agentId, table.modelId)]
)

/**
 * Agents a workspace may use. A workspace without rows cannot use AI. `monthly_budget_usd` (2 decimal places, null
 * for no limit) caps the cost of this agent in this workspace per calendar month (UTC). `default_model_id` is the
 * model used until a member picks another one.
 */
export const workspaceAiAgents = sqliteTable(
  'workspace_ai_agents',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    ...auditTimestamps(),
    ...auditUsers(),
    workspaceId: integer('workspace_id')
      .notNull()
      .references((): AnySQLiteColumn => workspaces.id, { onDelete: 'cascade' }),
    agentId: integer('agent_id')
      .notNull()
      .references((): AnySQLiteColumn => aiAgents.id, { onDelete: 'cascade' }),
    monthlyBudgetUsd: text('monthly_budget_usd'),
    defaultModelId: integer('default_model_id').references((): AnySQLiteColumn => aiModels.id, {
      onDelete: 'set null'
    })
  },
  table => [
    uniqueIndex('workspace_ai_agents_workspace_id_agent_id_unique').on(table.workspaceId, table.agentId),
    index('workspace_ai_agents_agent_id_idx').on(table.agentId)
  ]
)

/**
 * The agent and model a member chose for one place that uses AI (`slot`: chat, writer, issue-summary) in a
 * workspace. Kept in the database so the choice follows the user across devices.
 */
export const aiUserPreferences = sqliteTable(
  'ai_user_preferences',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    ...auditTimestamps(),
    userId: integer('user_id')
      .notNull()
      .references((): AnySQLiteColumn => user.id, { onDelete: 'cascade' }),
    workspaceId: integer('workspace_id')
      .notNull()
      .references((): AnySQLiteColumn => workspaces.id, { onDelete: 'cascade' }),
    slot: text('slot', { length: 50 }).notNull(),
    agentId: integer('agent_id')
      .notNull()
      .references((): AnySQLiteColumn => aiAgents.id, { onDelete: 'cascade' }),
    modelId: integer('model_id').references((): AnySQLiteColumn => aiModels.id, { onDelete: 'set null' })
  },
  table => [
    uniqueIndex('ai_user_preferences_user_workspace_slot_unique').on(table.userId, table.workspaceId, table.slot)
  ]
)

/**
 * One row per model call. A call is admitted as `pending` with a lease, then settled with the tokens the provider
 * reported and the cost from the price snapshot taken at admission. `cost_pico` is USD × 10^12. Rows keep their text
 * copies of the model and provider so history survives deleting the configuration.
 */
export const aiUsage = sqliteTable(
  'ai_usage',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    createdAt: now('created_at').notNull(),
    callId: text('call_id', { length: 64 }).notNull(),
    workspaceId: integer('workspace_id').references((): AnySQLiteColumn => workspaces.id, { onDelete: 'cascade' }),
    agentId: integer('agent_id').references((): AnySQLiteColumn => aiAgents.id, { onDelete: 'set null' }),
    modelDbId: integer('model_db_id').references((): AnySQLiteColumn => aiModels.id, { onDelete: 'set null' }),
    userId: integer('user_id').references((): AnySQLiteColumn => user.id, { onDelete: 'set null' }),
    slot: text('slot', { length: 50 }).notNull(),
    modelId: text('model_id', { length: 255 }).notNull(),
    providerType: text('provider_type').$type<AiProviderType>().notNull(),
    period: text('period', { length: 7 }).notNull(),
    status: text('status').$type<AiUsageStatus>().notNull().default('pending'),
    pricing: text('pricing', { mode: 'json' }).$type<Record<string, unknown>>().notNull().default({}),
    inputTokens: integer('input_tokens'),
    nonCacheInputTokens: integer('non_cache_input_tokens'),
    cacheReadTokens: integer('cache_read_tokens'),
    cacheWriteTokens: integer('cache_write_tokens'),
    outputTokens: integer('output_tokens'),
    costPico: integer('cost_pico').notNull().default(0),
    leaseExpiresAt: timestamp('lease_expires_at').notNull(),
    completedAt: timestamp('completed_at')
  },
  table => [
    uniqueIndex('ai_usage_call_id_unique').on(table.callId),
    index('ai_usage_workspace_agent_period_idx').on(table.workspaceId, table.agentId, table.period),
    check('ai_usage_pricing_json', sql`json_valid(${table.pricing})`),
    check('ai_usage_cost_nonnegative', sql`${table.costPico} >= 0`)
  ]
)

/**
 * Skills: named instructions in Markdown (like Agent Skills). An agent sees the name and description of its skills and
 * loads the full content with the `load_skill` tool when a task needs it.
 */
export const aiSkills = sqliteTable('ai_skills', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  ...auditTimestamps(),
  ...auditUsers(),
  name: text('name', { length: 100 }).notNull(),
  description: text('description').notNull().default(''),
  content: text('content').notNull().default(''),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true)
})

export const aiAgentSkills = sqliteTable(
  'ai_agent_skills',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    agentId: integer('agent_id')
      .notNull()
      .references((): AnySQLiteColumn => aiAgents.id, { onDelete: 'cascade' }),
    skillId: integer('skill_id')
      .notNull()
      .references((): AnySQLiteColumn => aiSkills.id, { onDelete: 'cascade' })
  },
  table => [uniqueIndex('ai_agent_skills_agent_id_skill_id_unique').on(table.agentId, table.skillId)]
)

/**
 * Remote MCP servers (Streamable HTTP or SSE). `url` and header values may hold `{{field}}` placeholders for the
 * fields the admin declares; their values come from `ai_mcp_values`. `tools` caches the server's tool list from the
 * last "load tools", for choosing tools per agent.
 *
 * `owner_scope` says who added the server: `instance` servers are added by instance admins and linked to agents;
 * `workspace`, `project` and `user` servers are added in those settings (owner in `workspace_id`, `project_id` with
 * its `workspace_id`, or `user_id`) and reach every agent that allows them.
 */
export const aiMcpServers = sqliteTable(
  'ai_mcp_servers',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    ...auditTimestamps(),
    ...auditUsers(),
    ownerScope: text('owner_scope').$type<AiMcpOwnerScope>().notNull().default('instance'),
    workspaceId: integer('workspace_id').references((): AnySQLiteColumn => workspaces.id, { onDelete: 'cascade' }),
    projectId: integer('project_id').references((): AnySQLiteColumn => projects.id, { onDelete: 'cascade' }),
    userId: integer('user_id').references((): AnySQLiteColumn => user.id, { onDelete: 'cascade' }),
    name: text('name', { length: 255 }).notNull(),
    description: text('description').notNull().default(''),
    transport: text('transport').$type<AiMcpTransport>().notNull().default('http'),
    url: text('url').notNull(),
    headers: text('headers', { mode: 'json' }).$type<AiMcpStoredHeader[]>().notNull().default([]),
    connectionRevision: text('connection_revision').notNull().default(''),
    fields: text('fields', { mode: 'json' }).$type<AiMcpField[]>().notNull().default([]),
    tools: text('tools', { mode: 'json' }).$type<AiMcpTool[]>().notNull().default([]),
    toolsFetchedAt: timestamp('tools_fetched_at'),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true)
  },
  table => [
    check('ai_mcp_servers_headers_json', sql`json_valid(${table.headers})`),
    check('ai_mcp_servers_fields_json', sql`json_valid(${table.fields})`),
    check('ai_mcp_servers_tools_json', sql`json_valid(${table.tools})`),
    index('ai_mcp_servers_owner_idx').on(table.ownerScope, table.workspaceId, table.projectId, table.userId)
  ]
)

/**
 * Values of an MCP server's fields at one level: `default` (scope_id 0), an `agent`, a `workspace`, a `project` or a
 * `user`. A call uses the most specific value: user, then project, then workspace, then agent, then default. Secret fields are encrypted
 * with `INSTANCE_ENCRYPTION_KEY`.
 */
export const aiMcpValues = sqliteTable(
  'ai_mcp_values',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    ...auditTimestamps(),
    ...auditUsers(),
    serverId: integer('server_id')
      .notNull()
      .references((): AnySQLiteColumn => aiMcpServers.id, { onDelete: 'cascade' }),
    scope: text('scope').$type<AiMcpScope>().notNull(),
    scopeId: integer('scope_id').notNull().default(0),
    key: text('key', { length: 100 }).notNull(),
    value: text('value').notNull().default(''),
    isEncrypted: integer('is_encrypted', { mode: 'boolean' }).notNull().default(false)
  },
  table => [
    uniqueIndex('ai_mcp_values_server_scope_key_unique').on(table.serverId, table.scope, table.scopeId, table.key),
    index('ai_mcp_values_scope_idx').on(table.scope, table.scopeId)
  ]
)

/** MCP servers an agent may use, and which of their tools: all of them (new ones included) or the listed names. */
export const aiAgentMcpServers = sqliteTable(
  'ai_agent_mcp_servers',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    agentId: integer('agent_id')
      .notNull()
      .references((): AnySQLiteColumn => aiAgents.id, { onDelete: 'cascade' }),
    serverId: integer('server_id')
      .notNull()
      .references((): AnySQLiteColumn => aiMcpServers.id, { onDelete: 'cascade' }),
    tools: text('tools', { mode: 'json' }).$type<AiAgentMcpTools>().notNull().default({ all: true, names: [] })
  },
  table => [
    uniqueIndex('ai_agent_mcp_servers_agent_id_server_id_unique').on(table.agentId, table.serverId),
    check('ai_agent_mcp_servers_tools_json', sql`json_valid(${table.tools})`)
  ]
)

/**
 * A member's AI chat in a workspace (private to them). `project_id` is the project the chat works in, given to the
 * agent's functions; `agent_id`/`model_id` are the last pick, used for the next reply.
 */
export const aiChats = sqliteTable(
  'ai_chats',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    ...auditTimestamps(),
    userId: integer('user_id')
      .notNull()
      .references((): AnySQLiteColumn => user.id, { onDelete: 'cascade' }),
    workspaceId: integer('workspace_id')
      .notNull()
      .references((): AnySQLiteColumn => workspaces.id, { onDelete: 'cascade' }),
    projectId: integer('project_id').references((): AnySQLiteColumn => projects.id, { onDelete: 'set null' }),
    title: text('title', { length: 255 }).notNull().default(''),
    agentId: integer('agent_id').references((): AnySQLiteColumn => aiAgents.id, { onDelete: 'set null' }),
    modelId: integer('model_id').references((): AnySQLiteColumn => aiModels.id, { onDelete: 'set null' }),
    /** Time of the last message, for "recent" ordering (renaming does not move a chat). */
    lastMessageAt: now('last_message_at').notNull(),
    /** UI message id of the last message of the branch the member last viewed (messages form a tree, see below). */
    leafMessageId: text('leaf_message_id', { length: 100 }),
    /** The chat and message this chat was branched from ("branch in new chat"). */
    branchedFromChatId: integer('branched_from_chat_id').references((): AnySQLiteColumn => aiChats.id, {
      onDelete: 'set null'
    }),
    branchedFromMessageId: text('branched_from_message_id', { length: 100 }),
    /** When the chat asks before a function or tool runs (`AI_APPROVAL_MODES`). */
    approvalMode: text('approval_mode', { length: 20 }).$type<AiApprovalMode>().notNull().default('auto'),
    /** Compact the history before a reply once the context reaches this percent of the model's context window. */
    autoCompactPercent: integer('auto_compact_percent').notNull().default(95),
    /** Replies may search the web, when the model supports it (`ai_models.supports_web_search`). */
    webSearch: integer('web_search', { mode: 'boolean' }).notNull().default(false),
    /**
     * While a reply runs, until when it counts as running (renewed as it streams). A page opened meanwhile follows the
     * saved reply instead of the stream; a reply that died without ending stops counting once this passes.
     */
    replyUntil: timestamp('reply_until'),
    /** Pinned chats come first in the history list. */
    pinnedAt: timestamp('pinned_at'),
    /** Archived chats leave the history list (they open from the archive); a new message brings one back. */
    archivedAt: timestamp('archived_at'),
    /** A temporary chat is never listed and is deleted a day after its last message. */
    temporary: integer('temporary', { mode: 'boolean' }).notNull().default(false)
  },
  table => [index('ai_chats_user_workspace_last_message').on(table.userId, table.workspaceId, table.lastMessageAt)]
)

/**
 * Messages of a chat in the AI SDK `UIMessage` format. `message_id` is the UI message id. Messages form a tree through
 * `parent_message_id` (null for the first one): editing a message adds a sibling, a version the member can switch to.
 */
export const aiChatMessages = sqliteTable(
  'ai_chat_messages',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    ...auditTimestamps(),
    chatId: integer('chat_id')
      .notNull()
      .references((): AnySQLiteColumn => aiChats.id, { onDelete: 'cascade' }),
    messageId: text('message_id', { length: 100 }).notNull(),
    parentMessageId: text('parent_message_id', { length: 100 }),
    role: text('role', { length: 20 }).$type<UIMessage['role']>().notNull(),
    // Text, not a JSON column type, keeps the key order the provider's prompt cache depends on.
    message: text('message', { mode: 'json' }).$type<UIMessage>().notNull()
  },
  table => [
    uniqueIndex('ai_chat_messages_chat_message_unique').on(table.chatId, table.messageId),
    index('ai_chat_messages_chat_parent').on(table.chatId, table.parentMessageId),
    check('ai_chat_messages_message_json', sql`json_valid(${table.message})`)
  ]
)

/**
 * What a member tells the AI about themselves and how they want replies (custom instructions), one row per member,
 * used in every workspace. Chat replies add it to the agent's prompt while `enabled`.
 */
export const aiUserInstructions = sqliteTable('ai_user_instructions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  ...auditTimestamps(),
  userId: integer('user_id')
    .notNull()
    .unique()
    .references((): AnySQLiteColumn => user.id, { onDelete: 'cascade' }),
  about: text('about').notNull().default(''),
  style: text('style').notNull().default(''),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true)
})

/**
 * Files a member attached to chat messages, kept in the asset bucket under `key`. A file belongs to its member and
 * workspace; `chat_id` is the chat it was uploaded in (null once that chat is deleted while a branch still shows the
 * file). Messages point at a file by its id in their file parts.
 */
export const aiChatFiles = sqliteTable(
  'ai_chat_files',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    createdAt: now('created_at').notNull(),
    userId: integer('user_id')
      .notNull()
      .references((): AnySQLiteColumn => user.id, { onDelete: 'cascade' }),
    workspaceId: integer('workspace_id')
      .notNull()
      .references((): AnySQLiteColumn => workspaces.id, { onDelete: 'cascade' }),
    chatId: integer('chat_id').references((): AnySQLiteColumn => aiChats.id, { onDelete: 'set null' }),
    key: text('key', { length: 255 }).notNull(),
    name: text('name', { length: 255 }).notNull(),
    mediaType: text('media_type', { length: 100 }).$type<AiChatFileType>().notNull(),
    size: integer('size').notNull()
  },
  table => [index('ai_chat_files_chat_id').on(table.chatId), index('ai_chat_files_user_id').on(table.userId)]
)

/**
 * Chat documents shared by link: a copy of one version, so the link keeps showing it while the chat goes on (the
 * member updates it to a newer version), and it can outlive the chat (`chat_id` is null then). `token` is the random
 * part of the link. `audience` is who may open it: members of the chat's project, of the workspace, or anyone.
 */
export const aiDocumentShares = sqliteTable(
  'ai_document_shares',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    ...auditTimestamps(),
    token: text('token', { length: 64 }).notNull().unique(),
    userId: integer('user_id')
      .notNull()
      .references((): AnySQLiteColumn => user.id, { onDelete: 'cascade' }),
    workspaceId: integer('workspace_id')
      .notNull()
      .references((): AnySQLiteColumn => workspaces.id, { onDelete: 'cascade' }),
    projectId: integer('project_id').references((): AnySQLiteColumn => projects.id, { onDelete: 'cascade' }),
    chatId: integer('chat_id').references((): AnySQLiteColumn => aiChats.id, { onDelete: 'set null' }),
    documentId: text('document_id', { length: 40 }).notNull(),
    version: integer('version').notNull(),
    title: text('title', { length: 255 }).notNull(),
    kind: text('kind', { length: 20 }).$type<AiDocumentKind>().notNull(),
    language: text('language', { length: 40 }),
    content: text('content').notNull(),
    audience: text('audience', { length: 20 }).$type<AiShareAudience>().notNull(),
    expiresAt: timestamp('expires_at')
  },
  table => [
    index('ai_document_shares_workspace_id').on(table.workspaceId),
    uniqueIndex('ai_document_shares_chat_document').on(table.chatId, table.documentId),
    check('ai_document_shares_audience', sql`${table.audience} in ('project', 'workspace', 'public')`),
    check('ai_document_shares_project', sql`${table.audience} <> 'project' or ${table.projectId} is not null`)
  ]
)

/**
 * The last AI summary of a work item per member and language. `fingerprint` is a hash of the text the summary was
 * made from, so it is made again only after the work item (fields, description or comments) changes.
 */
export const aiIssueSummaries = sqliteTable(
  'ai_issue_summaries',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    ...auditTimestamps(),
    issueId: integer('issue_id')
      .notNull()
      .references((): AnySQLiteColumn => issues.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references((): AnySQLiteColumn => user.id, { onDelete: 'cascade' }),
    locale: text('locale', { length: 10 }).notNull(),
    fingerprint: text('fingerprint', { length: 64 }).notNull(),
    summary: text('summary').notNull()
  },
  table => [uniqueIndex('ai_issue_summaries_issue_user_locale_unique').on(table.issueId, table.userId, table.locale)]
)
