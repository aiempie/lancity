import type { UIMessage } from 'ai'
import { z } from 'zod'

// ---------------------------------------------------------------- providers

/** Provider types. `openai_compatible` is any endpoint that speaks the OpenAI API at its own base URL. */
export const AI_PROVIDER_TYPES = ['openai', 'anthropic', 'google', 'openai_compatible'] as const
export type AiProviderType = (typeof AI_PROVIDER_TYPES)[number]
export const AI_PROVIDER_LABELS: Record<AiProviderType, string> = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  google: 'Google AI',
  openai_compatible: 'OpenAI-compatible'
}

/** Places in Lancity that use AI. Each member picks an agent and model per place and workspace. */
export const AI_SLOTS = ['chat', 'writer', 'issue-summary', 'planner'] as const
export type AiSlot = (typeof AI_SLOTS)[number]
export const aiSlotSchema = z.enum(AI_SLOTS)

export type AiUsageStatus = 'pending' | 'completed' | 'error' | 'aborted' | 'unknown'

const idSchema = z.coerce.number().int().positive().safe()
export const aiIdSchema = idSchema

const httpUrl = z
  .string()
  .trim()
  .max(2000)
  .refine(value => {
    try {
      return ['http:', 'https:'].includes(new URL(value).protocol)
    } catch {
      return false
    }
  }, 'invalidUrl')

/** Write-only API key: blank on update keeps the stored key. */
export const aiProviderFormSchema = z
  .object({
    name: z.string().trim().min(1).max(255),
    type: z.enum(AI_PROVIDER_TYPES),
    apiKey: z.string().trim().max(10_000).optional(),
    baseUrl: z.union([httpUrl, z.literal('')]).optional(),
    isActive: z.boolean()
  })
  .strict()
  .refine(input => input.type !== 'openai_compatible' || Boolean(input.baseUrl), {
    message: 'baseUrlRequired',
    path: ['baseUrl']
  })
export type AiProviderFormValues = z.infer<typeof aiProviderFormSchema>

export type AiProviderView = {
  id: number
  name: string
  type: AiProviderType
  /** Masked key such as `sk-…cdef`, or '' when none is stored. */
  apiKeyPreview: string
  hasApiKey: boolean
  baseUrl: string
  isActive: boolean
  modelCount: number
}

// ---------------------------------------------------------------- models and prices

/** USD per million tokens: non-negative, up to 8 decimal places. */
export const aiPriceSchema = z
  .string()
  .trim()
  .regex(/^(0|[1-9]\d{0,11})(\.\d{1,8})?$/, 'invalidPrice')
const optionalPrice = z.union([aiPriceSchema, z.literal('')]).optional()

export const AI_PRICE_FIELDS = ['inputPrice', 'outputPrice', 'cacheReadPrice', 'cacheWritePrice'] as const
export type AiPriceField = (typeof AI_PRICE_FIELDS)[number]
export type AiPrices = Partial<Record<AiPriceField, string | null>>

/** Prices that apply from `inputTokens` input tokens up (long-context pricing). Missing prices fall back to the base. */
export type AiPriceTier = AiPrices & { inputTokens: number }
export const aiPriceTierSchema = z
  .object({
    inputTokens: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    inputPrice: optionalPrice,
    outputPrice: optionalPrice,
    cacheReadPrice: optionalPrice,
    cacheWritePrice: optionalPrice
  })
  .strict()

export const aiModelFormSchema = z
  .object({
    providerId: idSchema,
    modelId: z.string().trim().min(1).max(255),
    label: z.string().trim().max(255),
    inputPrice: optionalPrice,
    outputPrice: optionalPrice,
    cacheReadPrice: optionalPrice,
    cacheWritePrice: optionalPrice,
    pricingTiers: z.array(aiPriceTierSchema).max(20),
    supportsTools: z.boolean(),
    supportsWebSearch: z.boolean(),
    /** Input tokens the model accepts; null uses `AI_DEFAULT_CONTEXT_WINDOW`. */
    contextWindow: z.number().int().min(1000).max(100_000_000).nullable(),
    /** USD per image, for a model agents make images with; blank is free. */
    imagePrice: optionalPrice,
    isActive: z.boolean()
  })
  .strict()
export type AiModelFormValues = z.infer<typeof aiModelFormSchema>

export type AiModelView = {
  id: number
  providerId: number
  modelId: string
  label: string
  inputPrice: string | null
  outputPrice: string | null
  cacheReadPrice: string | null
  cacheWritePrice: string | null
  pricingTiers: AiPriceTier[]
  pricingSource: string | null
  pricingFetchedAt: string | null
  supportsTools: boolean
  supportsWebSearch: boolean
  contextWindow: number | null
  imagePrice: string | null
  isActive: boolean
}

/** A model listed by the provider's `/models` API, offered when adding models. */
export type AiRemoteModel = { modelId: string; label: string }
/**
 * Prices found in the public catalog for the provider's models, keyed by `model_id`, with the input tokens the model
 * accepts when the catalog lists them.
 */
export type AiCatalogPrices = Record<string, AiPrices & { pricingTiers: AiPriceTier[]; contextWindow: number | null }>

/** Context window used for a model without one. */
export const AI_DEFAULT_CONTEXT_WINDOW = 128_000

// ---------------------------------------------------------------- agents

/** Tools of one MCP server an agent may use: all of them (new ones included), or only the listed names. */
export type AiAgentMcpTools = { all: boolean; names: string[] }
const agentMcpToolsSchema = z.object({ all: z.boolean(), names: z.array(z.string().min(1).max(200)).max(500) }).strict()

export const aiAgentFormSchema = z
  .object({
    name: z.string().trim().min(1).max(255),
    description: z.string().trim().max(2000),
    systemPrompt: z.string().max(100_000),
    temperature: z.number().min(0).max(2).nullable(),
    maxOutputTokens: z.number().int().positive().max(1_000_000).nullable(),
    modelIds: z.array(idSchema).max(50),
    skillIds: z.array(idSchema).max(100),
    mcpServers: z.array(z.object({ serverId: idSchema, tools: agentMcpToolsSchema }).strict()).max(50),
    functions: z.array(z.string().min(1).max(100)).max(100),
    /** The model the agent makes images with in chat; null for none. */
    imageModelId: idSchema.nullable(),
    /** Whether the agent also gets the MCP servers added in workspace, project and user settings. */
    allowCustomMcp: z.boolean(),
    isActive: z.boolean()
  })
  .strict()
export type AiAgentFormValues = z.infer<typeof aiAgentFormSchema>

export type AiAgentModelOption = {
  id: number
  modelId: string
  label: string
  providerName: string
  providerType: AiProviderType
}
export type AiAgentView = {
  id: number
  name: string
  description: string
  systemPrompt: string
  temperature: number | null
  maxOutputTokens: number | null
  isActive: boolean
  models: AiAgentModelOption[]
  skillIds: number[]
  mcpServers: { serverId: number; tools: AiAgentMcpTools }[]
  functions: string[]
  imageModelId: number | null
  allowCustomMcp: boolean
  workspaceCount: number
}

// ---------------------------------------------------------------- workspaces

/** Monthly budget in USD with up to 2 decimal places; '' means no limit. */
export const aiBudgetSchema = z.union([
  z
    .string()
    .trim()
    .regex(/^(0|[1-9]\d{0,11})(\.\d{1,2})?$/, 'invalidBudget'),
  z.literal('')
])

export const workspaceAiAgentsSchema = z
  .object({
    workspaceId: idSchema,
    agents: z
      .array(
        z.object({ agentId: idSchema, monthlyBudgetUsd: aiBudgetSchema, defaultModelId: idSchema.nullable() }).strict()
      )
      .max(100)
  })
  .strict()
export type WorkspaceAiAgentsInput = z.infer<typeof workspaceAiAgentsSchema>

/** One agent assigned to a workspace, with this month's spend. Costs are USD decimal strings. */
export type WorkspaceAiAgentView = {
  agentId: number
  agentName: string
  monthlyBudgetUsd: string | null
  defaultModelId: number | null
  usedUsd: string
}

// ---------------------------------------------------------------- members' choices

export const aiPreferenceSchema = z
  .object({ workspaceSlug: z.string().min(1).max(48), slot: aiSlotSchema, agentId: idSchema, modelId: idSchema })
  .strict()
export type AiPreferenceInput = z.infer<typeof aiPreferenceSchema>

/** What a member can choose from in a workspace, and what each place uses now. */
export type AiSlotChoice = { agentId: number; modelId: number } | null
export type AiMemberOptions = {
  agents: {
    id: number
    name: string
    description: string
    defaultModelId: number | null
    /** `contextWindow` is the model's, or `AI_DEFAULT_CONTEXT_WINDOW`. */
    models: (AiAgentModelOption & { contextWindow: number; supportsWebSearch: boolean })[]
    /** The agent's skills, which the member can run as `/command`. */
    skills: { name: string; command: string; description: string }[]
  }[]
  slots: Record<AiSlot, AiSlotChoice>
}

/** Characters each custom instruction may have. */
export const AI_INSTRUCTIONS_MAX = 1500
/** What a member tells the AI about themselves and how to reply, used in every chat of theirs while enabled. */
export const aiUserInstructionsSchema = z
  .object({
    about: z.string().trim().max(AI_INSTRUCTIONS_MAX),
    style: z.string().trim().max(AI_INSTRUCTIONS_MAX),
    enabled: z.boolean()
  })
  .strict()
export type AiUserInstructions = z.infer<typeof aiUserInstructionsSchema>

// ---------------------------------------------------------------- usage

export type AiUsageRow = {
  workspaceId: number
  workspaceName: string
  workspaceSlug: string
  agentId: number | null
  agentName: string
  calls: number
  inputTokens: number
  outputTokens: number
  usedUsd: string
  monthlyBudgetUsd: string | null
}
export const aiUsageQuerySchema = z.object({
  period: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .catch(() => new Date().toISOString().slice(0, 7))
})

// ---------------------------------------------------------------- skills

export const aiSkillFormSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    description: z.string().trim().min(1).max(1000),
    content: z.string().max(200_000),
    isActive: z.boolean()
  })
  .strict()
export type AiSkillFormValues = z.infer<typeof aiSkillFormSchema>
export type AiSkillView = AiSkillFormValues & { id: number; agentCount: number }

// ---------------------------------------------------------------- MCP servers

export const AI_MCP_TRANSPORTS = ['http', 'sse'] as const
export type AiMcpTransport = (typeof AI_MCP_TRANSPORTS)[number]

/**
 * Levels an MCP field value can be set at, most specific last. A call uses user > project > workspace > agent >
 * default.
 */
export const AI_MCP_SCOPES = ['default', 'agent', 'workspace', 'project', 'user'] as const
export type AiMcpScope = (typeof AI_MCP_SCOPES)[number]

/** Who added an MCP server: an instance admin, or someone in workspace, project or user settings. */
export const AI_MCP_OWNER_SCOPES = ['instance', 'workspace', 'project', 'user'] as const
export type AiMcpOwnerScope = (typeof AI_MCP_OWNER_SCOPES)[number]

/**
 * Where MCP servers are added outside the admin console. The user level is reached from the account AI tab of a
 * workspace; its servers follow the user into every workspace where they are a member.
 */
export const aiMcpOwnerSchema = z.discriminatedUnion('scope', [
  z.object({ scope: z.literal('workspace'), workspaceSlug: z.string().min(1).max(48) }).strict(),
  z.object({ scope: z.literal('project'), workspaceSlug: z.string().min(1).max(48), projectId: idSchema }).strict(),
  z.object({ scope: z.literal('user'), workspaceSlug: z.string().min(1).max(48) }).strict()
])
export type AiMcpOwner = z.infer<typeof aiMcpOwnerSchema>

/** A setting the admin declares for an MCP server, used as `{{key}}` in its URL and headers. */
export type AiMcpField = { key: string; label: string; type: 'text' | 'secret'; required: boolean; description: string }
export type AiMcpHeader = { name: string; value: string }
export type AiMcpStoredHeader = AiMcpHeader & { encrypted?: true }
export type AiMcpHeaderView = AiMcpHeader & { isSet: boolean }
export const aiMcpConnectionRevisionSchema = z.union([z.literal(''), z.uuid()])
/** A tool from the server's last tool list. `readOnly` is the server's `readOnlyHint`; other tools need approval. */
export type AiMcpTool = { name: string; description: string; readOnly: boolean }

const fieldKey = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9_]{0,49}$/, 'invalidFieldKey')
const placeholders = (text: string) => [...text.matchAll(/\{\{\s*([a-z][a-z0-9_]*)\s*\}\}/g)].map(match => match[1])

export const aiMcpServerFormSchema = z
  .object({
    name: z.string().trim().min(1).max(255),
    description: z.string().trim().max(2000),
    transport: z.enum(AI_MCP_TRANSPORTS),
    url: z.string().trim().min(1).max(2000),
    connectionRevision: aiMcpConnectionRevisionSchema.optional(),
    headers: z
      .array(
        z
          .object({
            name: z
              .string()
              .trim()
              .regex(/^[A-Za-z0-9-]{1,100}$/, 'invalidHeader'),
            value: z.string().max(4000)
          })
          .strict()
      )
      .max(30),
    fields: z
      .array(
        z
          .object({
            key: fieldKey,
            label: z.string().trim().min(1).max(100),
            type: z.enum(['text', 'secret']),
            required: z.boolean(),
            description: z.string().trim().max(500)
          })
          .strict()
      )
      .max(30),
    isActive: z.boolean()
  })
  .strict()
  .superRefine((input, ctx) => {
    const keys = input.fields.map(field => field.key)
    if (new Set(keys).size !== keys.length)
      ctx.addIssue({ code: 'custom', message: 'duplicateFieldKey', path: ['fields'] })
    // Every placeholder must be a declared field, and the URL must be http(s) once filled in.
    const used = [input.url, ...input.headers.map(header => header.value)].flatMap(placeholders)
    if (used.some(key => !keys.includes(key)))
      ctx.addIssue({ code: 'custom', message: 'unknownPlaceholder', path: ['url'] })
    if (!/^https?:\/\//.test(input.url)) ctx.addIssue({ code: 'custom', message: 'invalidUrl', path: ['url'] })
  })
export type AiMcpServerFormValues = z.infer<typeof aiMcpServerFormSchema>

/** Ready-made MCP server setups an admin can start a new server from. */
export const AI_MCP_PRESET_IDS = [
  'github',
  'linear',
  'atlassian',
  'notion',
  'slack',
  'supabase',
  'cloudflare',
  'render',
  'stripe',
  'context7',
  'exa',
  'firecrawl',
  'tinyfish',
  'wix',
  'metricool',
  'windsor',
  'vidiq'
] as const
export type AiMcpPresetId = (typeof AI_MCP_PRESET_IDS)[number]
/** Message key under `ai.mcp.presets.fields` with the field's `label` and `description`. */
export type AiMcpPresetFieldText =
  | 'githubToken'
  | 'githubToolsets'
  | 'githubReadonly'
  | 'linearKey'
  | 'atlassianAuth'
  | 'notionToken'
  | 'slackToken'
  | 'supabaseToken'
  | 'cloudflareToken'
  | 'renderKey'
  | 'stripeKey'
  | 'context7Key'
  | 'exaKey'
  | 'firecrawlKey'
  | 'tinyfishKey'
  | 'wixKey'
  | 'wixAccountId'
  | 'metricoolKey'
  | 'windsorKey'
  | 'vidiqKey'
export type AiMcpPreset = {
  id: AiMcpPresetId
  name: string
  transport: AiMcpTransport
  url: string
  headers: AiMcpHeader[]
  fields: (Pick<AiMcpField, 'key' | 'type' | 'required'> & { text: AiMcpPresetFieldText })[]
  docsUrl: string
}

/** A field value as shown to an editor: secrets are never sent back, only whether one is set. */
export type AiMcpFieldValue = { value: string; isSet: boolean }
export type AiMcpServerView = {
  id: number
  name: string
  description: string
  transport: AiMcpTransport
  url: string
  headers: AiMcpHeaderView[]
  connectionRevision: string
  fields: AiMcpField[]
  tools: AiMcpTool[]
  toolsFetchedAt: string | null
  isActive: boolean
  agentCount: number
}

/**
 * Field values to store at one level. A key set to '' clears that level's value (the next level applies); a secret
 * key left out keeps its stored value.
 */
export const aiMcpValuesSchema = z
  .object({
    serverId: idSchema,
    connectionRevision: aiMcpConnectionRevisionSchema,
    scope: z.enum(AI_MCP_SCOPES),
    /** Agent id for `agent`; ignored for `default`. Workspace and user come from the request. */
    agentId: idSchema.optional(),
    workspaceSlug: z.string().min(1).max(48).optional(),
    /** Project id for `project`. */
    projectId: idSchema.optional(),
    values: z.record(fieldKey, z.string().max(10_000))
  })
  .strict()
export type AiMcpValuesInput = z.infer<typeof aiMcpValuesSchema>

/** MCP servers a member or workspace admin can fill in, with the values stored at their level. */
export type AiMcpValueEditor = {
  serverId: number
  serverName: string
  connectionRevision: string
  fields: AiMcpField[]
  values: Record<string, AiMcpFieldValue>
  /** Whether a less specific level (or this one) already sets the field, so leaving it blank still works. */
  inherited: Record<string, boolean>
}

/** MCP servers added at one place (workspace, project or user settings), with their values at that place. */
export type AiMcpOwnedServers = {
  /** Instance admins can turn adding servers outside the admin console off. */
  enabled: boolean
  canEdit: boolean
  servers: AiMcpServerView[]
  editors: AiMcpValueEditor[]
}

// ---------------------------------------------------------------- functions

/** A Lancity function an agent can call. `write` functions always wait for the member's approval. */
export type AiFunctionView = { name: string; kind: 'read' | 'write' }

// ---------------------------------------------------------------- chat

/**
 * When a chat asks the member before a function or MCP tool runs: `ask` before every call, `auto` only before calls
 * that change data (Lancity write functions, MCP tools not marked read-only), `yolo` never.
 */
export const AI_APPROVAL_MODES = ['ask', 'auto', 'yolo'] as const
export type AiApprovalMode = (typeof AI_APPROVAL_MODES)[number]
export const aiApprovalModeSchema = z.enum(AI_APPROVAL_MODES)

/** Percent of the context window at which a chat compacts its history before the next reply. */
export const AI_AUTO_COMPACT_DEFAULT = 95
export const aiAutoCompactPercentSchema = z.number().int().min(10).max(100)

// ---------------------------------------------------------------- chat files

/**
 * Files a chat message can carry: images and PDFs go to the model as files; text files, Word documents and Excel
 * workbooks as their text (workbooks as CSV per sheet).
 */
export const AI_CHAT_FILE_TYPES = {
  'image/png': 'image',
  'image/jpeg': 'image',
  'image/webp': 'image',
  'image/gif': 'image',
  'application/pdf': 'document',
  'text/plain': 'text',
  'text/markdown': 'text',
  'text/csv': 'text',
  'application/json': 'text',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'word',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'sheet'
} as const satisfies Record<string, 'image' | 'document' | 'text' | 'word' | 'sheet'>
export type AiChatFileType = keyof typeof AI_CHAT_FILE_TYPES
/** Extensions accepted when the browser reports no usable type, with the type they stand for. */
export const AI_CHAT_FILE_EXTENSIONS: Record<string, AiChatFileType> = {
  md: 'text/markdown',
  markdown: 'text/markdown',
  txt: 'text/plain',
  csv: 'text/csv',
  json: 'application/json',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
}
export const AI_CHAT_FILE_MAX_BYTES = 10 * 1024 * 1024
export const AI_CHAT_FILES_PER_MESSAGE = 5

/** A file uploaded to a chat, as the prompt shows it before sending. `url` reads it back. */
export type AiChatFile = { id: number; name: string; mediaType: AiChatFileType; size: number; url: string }

/** One request to the chat: a new user message, or the member's answers to the pending tool approvals. */
export const aiChatRequestSchema = z.union([
  z
    .object({
      /**
       * The UI message id the client gave the user message. When the message is already stored (on the same parent),
       * the request asks for a new answer to it and its text and files are not used.
       */
      messageId: z.string().trim().min(1).max(100),
      /** The message it answers: the end of the branch shown, or for an edit the one before the edited message. */
      parentId: z.string().trim().min(1).max(100).nullable(),
      text: z.string().trim().max(20000),
      /** Files uploaded to this chat for the message. */
      fileIds: z.array(idSchema).max(AI_CHAT_FILES_PER_MESSAGE).default([])
    })
    .strict()
    .refine(input => input.text.length > 0 || input.fileIds.length > 0, { path: ['text'] }),
  z
    .object({
      approvals: z
        .array(
          z
            .object({
              id: z.string().min(1).max(200),
              approved: z.boolean(),
              reason: z.string().trim().max(500).optional()
            })
            .strict()
        )
        .min(1)
        .max(50)
    })
    .strict()
])
export type AiChatRequest = z.infer<typeof aiChatRequestSchema>
/** The request as the client sends it (`fileIds` may be left out). */
export type AiChatRequestBody = z.input<typeof aiChatRequestSchema>

export const aiChatCreateSchema = z
  .object({
    workspaceSlug: z.string().min(1).max(48),
    projectId: idSchema.nullable(),
    agentId: idSchema.optional(),
    modelId: idSchema.optional(),
    approvalMode: aiApprovalModeSchema.optional(),
    autoCompactPercent: aiAutoCompactPercentSchema.optional(),
    webSearch: z.boolean().optional(),
    temporary: z.boolean().optional()
  })
  .strict()
export type AiChatCreateInput = z.infer<typeof aiChatCreateSchema>
export const aiChatUpdateSchema = z
  .object({
    workspaceSlug: z.string().min(1).max(48),
    chatId: idSchema,
    title: z.string().trim().min(1).max(255).optional(),
    agentId: idSchema.optional(),
    modelId: idSchema.optional(),
    approvalMode: aiApprovalModeSchema.optional(),
    autoCompactPercent: aiAutoCompactPercentSchema.optional(),
    webSearch: z.boolean().optional(),
    pinned: z.boolean().optional(),
    archived: z.boolean().optional()
  })
  .strict()
export type AiChatUpdateInput = z.infer<typeof aiChatUpdateSchema>
/** A message of a chat: the version to show, or the answer to branch from. */
export const aiChatMessageRefSchema = z
  .object({ workspaceSlug: z.string().min(1).max(48), chatId: idSchema, messageId: z.string().min(1).max(100) })
  .strict()
export type AiChatMessageRef = z.infer<typeof aiChatMessageRefSchema>
/** Compact the shown branch of a chat now, optionally with what the summary should keep. */
export const aiChatCompactSchema = z
  .object({
    workspaceSlug: z.string().min(1).max(48),
    chatId: idSchema,
    instructions: z.string().trim().max(2000).optional()
  })
  .strict()
export type AiChatCompactInput = z.infer<typeof aiChatCompactSchema>

/** Tokens of the last model call of a reply. `contextTokens` (input + output) is the context the next call starts from. */
export type AiChatUsage = {
  contextTokens: number
  inputTokens: number | null
  outputTokens: number | null
  cacheReadTokens: number | null
  reasoningTokens: number | null
}
/**
 * A summary that replaces the history up to and including the message it is stored on, for every reply after it.
 * `tokens` is the size of the summary.
 */
export type AiChatCompaction = { summary: string; tokens: number; auto: boolean; createdAt: string }

/**
 * A chart the model shows in a reply (`show_chart`): labels along the x axis (or pie slices) and up to 8 series of
 * numbers, one per label (null for a gap).
 */
export const AI_CHART_TYPES = ['line', 'bar', 'area', 'pie'] as const
/** Colors of the chat's chart palette, in the order series take them; each has a light and a dark shade. */
export const AI_CHART_COLORS = ['blue', 'orange', 'green', 'red', 'purple', 'teal', 'pink', 'yellow', 'gray'] as const
export type AiChartColor = (typeof AI_CHART_COLORS)[number]
const chartColor = z.enum(AI_CHART_COLORS)
export const aiChartSchema = z
  .object({
    type: z
      .enum(AI_CHART_TYPES)
      .describe(
        'line for trends over time, bar for comparing items, area for totals over time, pie for shares of one total'
      ),
    title: z.string().trim().min(1).max(200),
    description: z
      .string()
      .trim()
      .max(500)
      .optional()
      .describe('One line under the title, such as the unit and source'),
    unit: z.string().trim().max(40).optional().describe('Unit of the values, such as "triệu đồng/lượng" or "%"'),
    labels: z.array(z.string().trim().max(80)).min(1).max(200).describe('Labels along the x axis, or the pie slices'),
    series: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(80),
          values: z
            .array(z.number().finite().nullable())
            .describe('One value per label, in the same order; null for a gap'),
          color: chartColor
            .optional()
            .describe(
              'Only when the color means something, such as red for costs or losses, green for gains, gray for "other"; otherwise leave it out and the chart picks distinct colors'
            ),
          colors: z
            .array(chartColor)
            .max(200)
            .optional()
            .describe('Pie only, and only when colors mean something: one per slice, in label order')
        })
      )
      .min(1)
      .max(8)
      .describe('Pie charts take one series')
  })
  .refine(chart => chart.series.every(item => item.values.length === chart.labels.length), {
    message: 'Every series needs exactly one value per label'
  })
  .refine(chart => chart.type !== 'pie' || chart.series.length === 1, { message: 'A pie chart takes one series' })
export type AiChart = z.infer<typeof aiChartSchema>

/**
 * Documents (Artifacts) the model writes in a panel beside the chat: Markdown text, code to read, or an HTML page or
 * React component to run in a sandbox. Each `create_document` / `update_document` call on a message is a version.
 */
export const AI_DOCUMENT_KINDS = ['markdown', 'code', 'html', 'react'] as const
export type AiDocumentKind = (typeof AI_DOCUMENT_KINDS)[number]
/** Characters a document may have. */
export const AI_DOCUMENT_MAX = 200_000
export const aiCreateDocumentSchema = z.object({
  title: z.string().trim().min(1).max(200),
  kind: z
    .enum(AI_DOCUMENT_KINDS)
    .describe(
      'markdown for text documents, code for source files to read, html for a page to run, react for one React component to run'
    ),
  language: z.string().trim().max(40).optional().describe('For code: the language, such as ts, python or sql'),
  content: z
    .string()
    .max(AI_DOCUMENT_MAX)
    .describe('The whole document. For react: one file whose default export is the component')
})
export const aiUpdateDocumentSchema = z
  .object({
    documentId: z.string().trim().min(1).max(40),
    title: z.string().trim().min(1).max(200).optional(),
    edits: z
      .array(
        z.object({
          find: z.string().min(1).max(20_000).describe('Text that appears exactly once in the current version'),
          replace: z.string().max(AI_DOCUMENT_MAX)
        })
      )
      .min(1)
      .max(50)
      .optional()
      .describe('Small changes: each replaces one exact passage of the current version'),
    content: z.string().max(AI_DOCUMENT_MAX).optional().describe('Large changes: the whole new document')
  })
  .refine(input => (input.edits ? !input.content : input.content !== undefined), {
    message: 'Send either edits or the whole content'
  })
export type AiCreateDocumentInput = z.infer<typeof aiCreateDocumentSchema>
export type AiUpdateDocumentInput = z.infer<typeof aiUpdateDocumentSchema>
/** One version of a document, as its tool call returns it. */
export type AiDocumentVersion = {
  documentId: string
  version: number
  title: string
  kind: AiDocumentKind
  language?: string
  content: string
}
/** Save a Markdown document as a page of a project. */
export const aiDocumentPageSchema = z
  .object({
    workspaceSlug: z.string().min(1).max(48),
    projectId: idSchema,
    title: z.string().trim().min(1).max(255),
    markdown: z.string().max(AI_DOCUMENT_MAX)
  })
  .strict()
export type AiDocumentPageInput = z.infer<typeof aiDocumentPageSchema>

// ---------------------------------------------------------------- planner (work items, intake, pages, cycles)

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const LOCALES = ['vi', 'en', 'ja'] as const
/**
 * A work item the AI proposes, before anyone creates it: what the model fills in (Markdown description, ids from the
 * lists it was given). The server drops ids that are not in the project.
 */
export const aiWorkItemProposalSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .describe('Short, starting with a verb or the object, without the project key'),
  description: z
    .string()
    .max(20_000)
    .optional()
    .describe('Markdown: the details, steps or acceptance criteria the text gives; leave out when there are none'),
  priority: z.enum(['urgent', 'high', 'medium', 'low', 'none']).optional(),
  assigneeIds: z.array(z.number().int().positive()).max(10).optional().describe('Member ids from the list'),
  labelIds: z.array(z.number().int().positive()).max(10).optional().describe('Label ids from the list'),
  startDate: isoDay.optional().describe('YYYY-MM-DD'),
  targetDate: isoDay.optional().describe('Due date, YYYY-MM-DD')
})
export type AiWorkItemProposal = z.infer<typeof aiWorkItemProposalSchema>
/** A proposed work item as the page shows it: the description as HTML, only ids of the project. */
export type AiWorkItemDraft = {
  name: string
  descriptionHtml: string | null
  priority: 'urgent' | 'high' | 'medium' | 'low' | 'none'
  assigneeIds: number[]
  labelIds: number[]
  startDate: string | null
  targetDate: string | null
}
/** Fill the "Create work item" form from one sentence. */
export const aiDraftWorkItemSchema = z
  .object({
    workspaceSlug: z.string().min(1).max(48),
    projectId: idSchema,
    text: z.string().trim().min(1).max(4000)
  })
  .strict()
/** Work items the AI proposes from a page. */
export const aiPageWorkItemsSchema = z
  .object({
    workspaceSlug: z.string().min(1).max(48),
    projectId: idSchema,
    pageId: idSchema,
    locale: z.enum(LOCALES)
  })
  .strict()
/** Create the proposals the member kept (and changed); each goes through the normal work item checks. */
export const aiCreateWorkItemsSchema = z
  .object({
    workspaceSlug: z.string().min(1).max(48),
    projectId: idSchema,
    items: z
      .array(
        z
          .object({
            name: z.string().trim().min(1).max(255),
            descriptionHtml: z.string().max(100_000).nullable(),
            priority: z.enum(['urgent', 'high', 'medium', 'low', 'none']),
            assigneeIds: z.array(idSchema).max(10),
            labelIds: z.array(idSchema).max(10),
            startDate: isoDay.nullable(),
            targetDate: isoDay.nullable()
          })
          .strict()
      )
      .min(1)
      .max(30)
  })
  .strict()
export type AiCreateWorkItemsInput = z.infer<typeof aiCreateWorkItemsSchema>
/** Triage an intake item with AI: what to set, likely duplicates and a reply to the requester. */
export const aiIntakeTriageSchema = z
  .object({
    workspaceSlug: z.string().min(1).max(48),
    projectId: idSchema,
    issueId: idSchema,
    locale: z.enum(LOCALES)
  })
  .strict()
export const aiIntakeTriageProposalSchema = z.object({
  summary: z.string().max(600).describe('One or two sentences: what is asked and how urgent it is'),
  priority: z.enum(['urgent', 'high', 'medium', 'low', 'none']),
  labelIds: z.array(z.number().int().positive()).max(10).describe('Label ids from the list; empty when none fits'),
  assigneeIds: z
    .array(z.number().int().positive())
    .max(3)
    .describe('Member ids from the list who usually handle such work; empty when unclear'),
  duplicates: z
    .array(z.object({ id: z.number().int().positive(), reason: z.string().max(200) }))
    .max(5)
    .describe('Existing work items (ids from the list) that ask for the same thing; empty when none'),
  reply: z.string().max(3000).describe('A short, polite reply to the person who sent the request')
})
/** The triage proposal as the intake pane shows it. */
export type AiIntakeTriage = Omit<z.infer<typeof aiIntakeTriageProposalSchema>, 'duplicates'> & {
  duplicates: { id: number; sequenceId: number; name: string; reason: string }[]
}
/** A cycle review written by AI. */
export const aiCycleReviewSchema = z
  .object({
    workspaceSlug: z.string().min(1).max(48),
    projectId: idSchema,
    cycleId: idSchema,
    locale: z.enum(LOCALES)
  })
  .strict()

/** Who may open a shared document: members of the chat's project, of the workspace, or anyone with the link. */
export const AI_SHARE_AUDIENCES = ['project', 'workspace', 'public'] as const
export type AiShareAudience = (typeof AI_SHARE_AUDIENCES)[number]
/** How long a link works, in days, or without end. */
export const AI_SHARE_EXPIRIES = ['never', '7', '30', '90'] as const
export type AiShareExpiry = (typeof AI_SHARE_EXPIRIES)[number]
/** Share a version of a chat document, or change the link (same link, new version, audience or expiry). */
export const aiDocumentShareSchema = z
  .object({
    workspaceSlug: z.string().min(1).max(48),
    chatId: idSchema,
    documentId: z.string().min(1).max(40),
    version: z.number().int().min(1),
    audience: z.enum(AI_SHARE_AUDIENCES),
    /** Left out: the expiry stays as it is (a new link does not expire). */
    expiresIn: z.enum(AI_SHARE_EXPIRIES).optional()
  })
  .strict()
export type AiDocumentShareInput = z.infer<typeof aiDocumentShareSchema>
export const aiDocumentUnshareSchema = z
  .object({ workspaceSlug: z.string().min(1).max(48), chatId: idSchema, documentId: z.string().min(1).max(40) })
  .strict()
export type AiDocumentUnshareInput = z.infer<typeof aiDocumentUnshareSchema>
/** A chat document's link, as the chat shows it. */
export type AiDocumentShare = {
  documentId: string
  token: string
  version: number
  audience: AiShareAudience
  expiresAt: string | null
  updatedAt: string
}
/** A shared document as its link shows it. */
export type AiSharedDocument = Pick<AiDocumentVersion, 'title' | 'kind' | 'language' | 'content'> & {
  audience: AiShareAudience
  sharedBy: string
  workspaceName: string
  projectName: string | null
  updatedAt: string
  expiresAt: string | null
}
/** A link in the workspace's list of shared documents (settings). */
export type AiWorkspaceShare = {
  id: number
  token: string
  title: string
  kind: AiDocumentKind
  audience: AiShareAudience
  projectName: string | null
  sharedBy: string
  chatId: number | null
  updatedAt: string
  expiresAt: string | null
  /** The link no longer opens. */
  expired: boolean
}

/** Cookie that keeps whether the chat history shows beside the chat (`false` when hidden), like the sidebar's. */
export const AI_CHAT_HISTORY_COOKIE = 'ai_chat_history_state'

/** Metadata of a chat message, set by the server. */
export type AiChatMessageMetadata = {
  createdAt?: string
  agentName?: string
  modelLabel?: string
  usage?: AiChatUsage
  compaction?: AiChatCompaction
}
/** Data parts the chat stream sends besides the reply (transient: not stored in the message). */
export type AiChatDataParts = {
  /** The name the model gave a new chat. */
  title: { title: string }
  compaction:
    { state: 'running' } | { state: 'done'; messageId: string; compaction: AiChatCompaction } | { state: 'failed' }
}
/** A chat message as stored and shown: the AI SDK UI message with Lancity's metadata. */
export type AiChatMessage = UIMessage<AiChatMessageMetadata, AiChatDataParts>

/** A page of the history list: newest first, with the chats `before` the given one (by last message, then id). */
export const aiChatListQuerySchema = z
  .object({
    workspaceSlug: z.string().min(1).max(48),
    /** Words in the title or the messages. */
    query: z.string().trim().max(200).default(''),
    /** The archive instead of the history. */
    archived: z.boolean().default(false),
    before: z.object({ lastMessageAt: z.iso.datetime(), id: idSchema }).strict().optional()
  })
  .strict()
export type AiChatListQuery = z.infer<typeof aiChatListQuerySchema>
/** A page of chats; the first page of the history also has the pinned chats, which the pages leave out. */
export type AiChatListPage = { chats: AiChatListItem[]; hasMore: boolean; pinned?: AiChatListItem[] }
/** Several chats at once: delete or archive them. */
export const aiChatBulkSchema = z
  .object({
    workspaceSlug: z.string().min(1).max(48),
    chatIds: z.array(idSchema).min(1).max(200),
    action: z.enum(['delete', 'archive']),
    /** On delete: also remove the links to the chats' documents (otherwise they keep working). */
    deleteShares: z.boolean().optional()
  })
  .strict()
export type AiChatBulkInput = z.infer<typeof aiChatBulkSchema>

/** A chat in the history list. */
export type AiChatListItem = {
  id: number
  title: string
  projectId: number | null
  lastMessageAt: string
  /** Made with "branch in new chat". */
  branched: boolean
  pinned: boolean
  archived: boolean
  /** Not in the history; deleted a day after its last message. */
  temporary: boolean
}
/** The branch of a chat to show: its messages and, per message with other versions, the ids of all its versions. */
export type AiChatBranch = { messages: AiChatMessage[]; versions: Record<string, string[]> }
/** A chat as its page opens it. */
export type AiChatDetail = AiChatListItem &
  AiChatBranch & {
    agentId: number | null
    modelId: number | null
    approvalMode: AiApprovalMode
    autoCompactPercent: number
    /** Replies may search the web (when the model supports it). */
    webSearch: boolean
    /** A reply is running on the server (started from another page or before a reload). */
    replying: boolean
    /** The chat it was branched from, while that chat exists. */
    branchedFrom: { chatId: number; title: string } | null
    /** Links to the chat's documents (that have not expired). */
    shares: AiDocumentShare[]
  }

// ---------------------------------------------------------------- writer (editor) and work item summary

/** What the writer does with the text around the cursor or the selected block. */
export const AI_WRITER_ACTIONS = ['continue', 'improve', 'shorten', 'expand', 'fix', 'custom'] as const
export type AiWriterAction = (typeof AI_WRITER_ACTIONS)[number]
export const aiWriterRequestSchema = z
  .object({
    action: z.enum(AI_WRITER_ACTIONS),
    /** The member's own instruction, required for `custom`. */
    prompt: z.string().trim().max(2000).default(''),
    /** Markdown of the document before the block, the block itself, and after it. */
    before: z.string().max(30000).default(''),
    selection: z.string().max(30000).default(''),
    after: z.string().max(10000).default('')
  })
  .strict()
  .refine(value => value.action !== 'custom' || value.prompt.length > 0, { path: ['prompt'] })
export type AiWriterRequest = z.infer<typeof aiWriterRequestSchema>

/** A follow-up question about a work item summary. The conversation is kept by the client only. */
export const aiSummaryAskSchema = z
  .object({
    summary: z.string().max(20000),
    messages: z
      .array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(8000) }).strict())
      .min(1)
      .max(40)
  })
  .strict()
export type AiSummaryAskInput = z.infer<typeof aiSummaryAskSchema>
