import { z } from 'zod'
import type { Actor } from '@/types/auth/schema'
import type { LancityDb } from '@/types/database/schema'
import { prioritySchema } from '@/types/issue/view-schema'
import { issueRelationTypes } from '@/types/issue/collab-schema'

export type LancityMcpContext = {
  db: LancityDb
  actor: Actor
  workspaceId: number
  workspaceSlug: string
  origin: string
  tokenId: number
}

export type McpIdempotencyInput = { requestId: string; tokenId: number }

export type McpIssueUpdateOptions = {
  expectedUpdatedAt?: Date
  addLabelIds?: number[]
  removeLabelIds?: number[]
}

const id = z.int().positive()
const projectId = id.describe('Project ID from list_projects')
const limit = z.int().min(1).max(50).default(20)
const page = {
  limit,
  offset: z.int().nonnegative().default(0)
}

export const mcpIssueKeySchema = z
  .string()
  .trim()
  .max(100)
  .regex(/^.+-[1-9]\d{0,15}$/)
  .refine(key => Number.isSafeInteger(Number(key.slice(key.lastIndexOf('-') + 1))), 'Issue number is out of range')
  .describe('Issue key, such as LAN-123')

const target = {
  issueKey: mcpIssueKeySchema.optional(),
  issueId: id.describe('Numeric issue ID. Used together with projectId').optional(),
  projectId: projectId.optional()
}

function hasIssueTarget(input: { issueKey?: string; issueId?: number; projectId?: number }) {
  return input.issueKey !== undefined
    ? input.issueId === undefined && input.projectId === undefined
    : input.issueId !== undefined && input.projectId !== undefined
}

const targetMessage = 'Provide either issueKey or both projectId and issueId'
const requestId = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[a-zA-Z0-9._:-]+$/)
  .describe('Unique ID for this operation. Reuse the same ID only when retrying the same input.')
const markdown = z.string().max(20_000)
const issueFields = {
  name: z.string().trim().min(1).max(255),
  descriptionMarkdown: markdown
    .describe('The complete issue description in Markdown. Send an empty string to clear it.')
    .optional(),
  priority: prioritySchema.optional(),
  stateId: id.describe('State ID from list_issue_states').optional()
}
const labelIds = z.array(id).max(50)
const timestamp = z.iso.datetime({ offset: true })
const commentCursor = z.strictObject({ createdAt: timestamp, id })

export const mcpListProjectsSchema = z.strictObject(page)
export const mcpListProjectValuesSchema = z.strictObject({ projectId, ...page })
export const mcpSearchIssuesSchema = z.strictObject({
  query: z.string().trim().min(1).max(200).optional(),
  projectId: projectId.optional(),
  limit,
  offset: page.offset
})
export const mcpGetIssueSchema = z
  .strictObject({
    ...target,
    beforeComment: commentCursor.optional().describe('Use nextCommentCursor from the previous result.')
  })
  .refine(hasIssueTarget, targetMessage)
export const mcpCreateIssueSchema = z.strictObject({
  projectId,
  requestId,
  ...issueFields,
  parentIssueKey: mcpIssueKeySchema.optional().describe('Parent issue in the same project'),
  labelIds: labelIds.describe('Label IDs from list_issue_labels').optional()
})
export const mcpUpdateIssueSchema = z
  .strictObject({
    ...target,
    ...issueFields,
    name: issueFields.name.optional(),
    parentIssueKey: mcpIssueKeySchema
      .nullable()
      .optional()
      .describe('Set a parent in the same project, or null to detach'),
    addLabelIds: labelIds.min(1).optional(),
    removeLabelIds: labelIds.min(1).optional(),
    expectedUpdatedAt: timestamp
      .describe('If provided, reject the update if this issue version has changed.')
      .optional()
  })
  .refine(hasIssueTarget, targetMessage)
  .refine(
    input =>
      input.name !== undefined ||
      input.descriptionMarkdown !== undefined ||
      input.priority !== undefined ||
      input.stateId !== undefined ||
      input.parentIssueKey !== undefined ||
      input.addLabelIds !== undefined ||
      input.removeLabelIds !== undefined,
    'Provide at least one change'
  )
  .refine(
    input => !input.addLabelIds?.some(id => input.removeLabelIds?.includes(id)),
    'A label cannot be added and removed in the same update'
  )
export const mcpAddIssueCommentSchema = z
  .strictObject({ ...target, requestId, bodyMarkdown: markdown.trim().min(1) })
  .refine(hasIssueTarget, targetMessage)

export const mcpListChildrenSchema = z.strictObject({ ...target, ...page }).refine(hasIssueTarget, targetMessage)
export const mcpRelationListSchema = z.strictObject(target).refine(hasIssueTarget, targetMessage)
export const mcpRelationTargetSchema = z.strictObject({
  issueKey: mcpIssueKeySchema,
  relatedIssueKey: mcpIssueKeySchema
})
export const mcpRelationCreateSchema = mcpRelationTargetSchema.extend({
  relationType: z.enum(issueRelationTypes).describe('Relationship from issueKey to relatedIssueKey')
})

export type McpIssueTarget = z.output<z.ZodObject<typeof target>>
