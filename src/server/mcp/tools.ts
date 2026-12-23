import type { CallToolResult, McpServer, StandardSchemaWithJSON } from '@modelcontextprotocol/server'
import { and, desc, eq, isNull, sql } from 'drizzle-orm'
import MarkdownIt from 'markdown-it'
import rehypeParse from 'rehype-parse'
import rehypeRemark from 'rehype-remark'
import remarkStringify from 'remark-stringify'
import { unified } from 'unified'
import type { z } from 'zod'
import { linkto } from '@/data/linkto'
import { issueLabels, issues, labels, states } from '@/db/schema/issue'
import { projects } from '@/db/schema/workspace'
import { ServiceError } from '@/server/common/errors'
import { containsFolded, searchValue } from '@/server/common/unicode'
import { requireWorkspaceBySlug, visibleIssueSql } from '@/server/issue/access'
import { collabIssue } from '@/server/issue/collab-access'
import { createIssueComment, listIssueCommentsPage } from '@/server/issue/comment'
import { createIssueRelations, listIssueRelations, removeIssueRelation } from '@/server/issue/relation'
import { LIVE_ISSUES } from '@/server/issue/list'
import { createIssue, updateIssue } from '@/server/issue/service'
import { requireProjectAccess } from '@/server/project/permissions'
import { queryProject, visibleToWorkspaceRole } from '@/server/project/queries'
import { EUserRole } from '@/types/permission/schema'
import {
  mcpAddIssueCommentSchema,
  mcpCreateIssueSchema,
  mcpGetIssueSchema,
  mcpIssueKeySchema,
  mcpListChildrenSchema,
  mcpListProjectsSchema,
  mcpListProjectValuesSchema,
  mcpSearchIssuesSchema,
  mcpRelationCreateSchema,
  mcpRelationListSchema,
  mcpRelationTargetSchema,
  mcpUpdateIssueSchema,
  type LancityMcpContext,
  type McpIssueTarget
} from '@/types/mcp/schema'

const markdown = new MarkdownIt({ html: false, linkify: true })
const markdownReader = unified().use(rehypeParse, { fragment: true }).use(rehypeRemark).use(remarkStringify).freeze()

function readMarkdown(html: string | null, maxLength: number) {
  const source = html ?? ''
  const maxHtmlLength = maxLength * 6
  const text = String(markdownReader.processSync(source.slice(0, maxHtmlLength))).trim()
  return { text: text.slice(0, maxLength), truncated: source.length > maxHtmlLength || text.length > maxLength }
}

function issueKey(identifier: string, sequenceId: number) {
  return `${identifier}-${sequenceId}`
}

function issueUrl(context: LancityMcpContext, key: string) {
  return new URL(linkto.workItem(context.workspaceSlug, key), context.origin).href
}

function issueResult(context: LancityMcpContext, issue: typeof issues.$inferSelect, identifier: string) {
  const key = issueKey(identifier, issue.sequenceId)
  return {
    id: issue.id,
    projectId: issue.projectId,
    key,
    url: issueUrl(context, key),
    name: issue.name,
    stateId: issue.stateId,
    priority: issue.priority,
    updatedAt: issue.updatedAt.toISOString()
  }
}

function pageResult<T>(rows: T[], limit: number, offset: number) {
  return { items: rows.slice(0, limit), nextOffset: rows.length > limit ? offset + limit : null }
}

async function requireWorkspace(context: LancityMcpContext) {
  const { db, actor, workspaceSlug, workspaceId } = context
  const access = await requireWorkspaceBySlug(db, actor, workspaceSlug)
  if (access.workspace.id !== workspaceId) throw new ServiceError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found')
  return access
}

async function requireProject(context: LancityMcpContext, projectId: number, minimumRole?: EUserRole) {
  const { db, actor, workspaceSlug, workspaceId } = context
  const { project, workspace } = await requireProjectAccess(db, actor, workspaceSlug, projectId, minimumRole)
  if (workspace.id !== workspaceId || project.archivedAt)
    throw new ServiceError(404, 'PROJECT_NOT_FOUND', 'Project not found')
  return project
}

async function findByKey(context: LancityMcpContext, key: string) {
  const separator = key.lastIndexOf('-')
  const identifier = key.slice(0, separator)
  const sequenceId = Number(key.slice(separator + 1))
  const [item] = await context.db
    .select({ projectId: issues.projectId, issueId: issues.id })
    .from(issues)
    .innerJoin(projects, and(eq(projects.id, issues.projectId), eq(projects.workspaceId, issues.workspaceId)))
    .where(
      and(
        eq(issues.workspaceId, context.workspaceId),
        sql`lower(${projects.identifier}) = lower(${identifier})`,
        eq(issues.sequenceId, sequenceId),
        isNull(projects.deletedAt),
        LIVE_ISSUES
      )
    )
    .limit(1)
  if (!item) throw new ServiceError(404, 'ISSUE_NOT_FOUND', 'Issue not found')
  return item
}

async function resolveIssue(context: LancityMcpContext, target: McpIssueTarget) {
  const { db, actor, workspaceSlug, workspaceId } = context
  const { projectId, issueId } = target.issueKey
    ? await findByKey(context, target.issueKey)
    : { projectId: target.projectId!, issueId: target.issueId! }
  const { issue, project } = await collabIssue(db, actor, workspaceSlug, projectId, issueId, {
    hideFromGuest: true
  })
  if (issue.workspaceId !== workspaceId || project.archivedAt)
    throw new ServiceError(404, 'ISSUE_NOT_FOUND', 'Issue not found')
  return { issue, project }
}

async function search(context: LancityMcpContext, input: z.output<typeof mcpSearchIssuesSchema>) {
  const { db, workspaceId, actor } = context
  const { membership } = await requireWorkspace(context)
  if (input.projectId) await requireProject(context, input.projectId)

  const key = mcpIssueKeySchema.safeParse(input.query)
  if (key.success) {
    try {
      const { issue, project } = await resolveIssue(context, { issueKey: key.data })
      const inProject = input.projectId === undefined || project.id === input.projectId
      return pageResult(
        inProject && input.offset === 0 ? [issueResult(context, issue, project.identifier)] : [],
        input.limit,
        input.offset
      )
    } catch (error) {
      if (!(error instanceof ServiceError && [403, 404].includes(error.status))) throw error
      // A ticket title can also end in a dash and a number.
    }
  }

  const visibility =
    membership.role === EUserRole.ADMIN
      ? sql`exists (select 1 from project_members pm
        where pm.project_id = ${issues.projectId} and pm.workspace_id = ${workspaceId}
          and pm.member_id = ${actor.userId} and pm.is_active = 1 and pm.deleted_at is null)`
      : visibleIssueSql(actor.userId)
  const rows = await db
    .select({
      id: issues.id,
      projectId: issues.projectId,
      identifier: projects.identifier,
      sequenceId: issues.sequenceId,
      name: issues.name,
      stateId: issues.stateId,
      priority: issues.priority,
      updatedAt: issues.updatedAt
    })
    .from(issues)
    .innerJoin(projects, and(eq(projects.id, issues.projectId), eq(projects.workspaceId, issues.workspaceId)))
    .where(
      and(
        eq(issues.workspaceId, workspaceId),
        isNull(projects.deletedAt),
        LIVE_ISSUES,
        visibility,
        input.projectId === undefined ? undefined : eq(issues.projectId, input.projectId),
        input.query === undefined
          ? undefined
          : containsFolded(sql`${issues.name}`, input.query, searchValue('issues', 'name', sql`${issues.id}`))
      )
    )
    .orderBy(desc(issues.id))
    .limit(input.limit + 1)
    .offset(input.offset)
  return pageResult(
    rows.map(({ identifier, sequenceId, updatedAt, ...row }) => {
      const key = issueKey(identifier, sequenceId)
      return { ...row, key, url: issueUrl(context, key), updatedAt: updatedAt.toISOString() }
    }),
    input.limit,
    input.offset
  )
}

function register<Input>(
  server: McpServer,
  name: string,
  description: string,
  inputSchema: StandardSchemaWithJSON<unknown, Input>,
  readOnly: boolean,
  run: (args: Input) => Promise<Record<string, unknown>>
) {
  server.registerTool(
    name,
    { description, inputSchema, annotations: { readOnlyHint: readOnly, openWorldHint: false } },
    async (args): Promise<CallToolResult> => {
      try {
        const output = await run(args)
        return { structuredContent: output, content: [{ type: 'text', text: JSON.stringify(output) }] }
      } catch (error) {
        const expected = error instanceof ServiceError && error.status < 500
        if (!expected)
          console.error('[mcp] Tool failed', { tool: name, error: error instanceof Error ? error.name : 'unknown' })
        const output = {
          error: expected
            ? { code: error.code, message: error.message }
            : { code: 'INTERNAL_ERROR', message: 'Tool failed' }
        }
        return {
          isError: true,
          structuredContent: output,
          content: [{ type: 'text', text: JSON.stringify(output) }]
        }
      }
    }
  )
}

export function registerLancityTools(server: McpServer, context: LancityMcpContext) {
  const { db, actor, workspaceId, workspaceSlug, tokenId } = context

  register(
    server,
    'list_projects',
    'List visible projects in the token’s workspace.',
    mcpListProjectsSchema,
    true,
    async input => {
      const { membership } = await requireWorkspace(context)
      const rows = await queryProject(
        db,
        actor.userId,
        workspaceId,
        isNull(projects.archivedAt),
        visibleToWorkspaceRole(membership.role, actor.userId)
      )
        .orderBy(projects.name, projects.id)
        .limit(input.limit + 1)
        .offset(input.offset)
      return pageResult(
        rows.map(({ id, identifier, name }) => ({ id, identifier, name })),
        input.limit,
        input.offset
      )
    }
  )

  register(
    server,
    'search_issues',
    'Find work items by name or exact issue key, with an optional project filter.',
    mcpSearchIssuesSchema,
    true,
    input => search(context, input)
  )

  register(
    server,
    'get_issue',
    'Read a work item, its description and its latest comments. The result includes a comment cursor for older comments.',
    mcpGetIssueSchema,
    true,
    async input => {
      const { issue, project } = await resolveIssue(context, input)
      let parentKey: string | null = null
      if (issue.parentId) {
        try {
          const parent = await resolveIssue(context, { projectId: project.id, issueId: issue.parentId })
          parentKey = issueKey(project.identifier, parent.issue.sequenceId)
        } catch (error) {
          if (!(error instanceof ServiceError && (error.status === 403 || error.status === 404))) throw error
        }
      }
      const cursor = input.beforeComment
        ? { id: input.beforeComment.id, createdAt: new Date(input.beforeComment.createdAt) }
        : undefined
      const [{ comments, hasMore }, linkedLabels] = await Promise.all([
        listIssueCommentsPage(db, actor, workspaceSlug, project.id, issue.id, cursor),
        db
          .select({ id: labels.id })
          .from(issueLabels)
          .innerJoin(
            labels,
            and(
              eq(labels.id, issueLabels.labelId),
              eq(labels.projectId, project.id),
              eq(labels.workspaceId, workspaceId),
              isNull(labels.deletedAt)
            )
          )
          .where(and(eq(issueLabels.issueId, issue.id), isNull(issueLabels.deletedAt)))
          .orderBy(labels.id)
      ])
      const description = readMarkdown(issue.descriptionHtml, 20_000)
      const lastComment = comments.at(-1)
      return {
        ...issueResult(context, issue, project.identifier),
        parentId: parentKey ? issue.parentId : null,
        parentKey,
        descriptionMarkdown: description.text,
        descriptionTruncated: description.truncated,
        labelIds: linkedLabels.map(label => label.id),
        comments: comments.map(comment => {
          const body = readMarkdown(comment.commentHtml, 4_000)
          return {
            id: comment.id,
            author: comment.actorDetail?.name ?? null,
            createdAt: comment.createdAt.toISOString(),
            bodyMarkdown: body.text,
            bodyTruncated: body.truncated
          }
        }),
        nextCommentCursor:
          hasMore && lastComment ? { createdAt: lastComment.createdAt.toISOString(), id: lastComment.id } : null
      }
    }
  )

  register(
    server,
    'list_issue_states',
    'List states available for work items in a project.',
    mcpListProjectValuesSchema,
    true,
    async input => {
      await requireProject(context, input.projectId)
      const rows = await db
        .select({ id: states.id, name: states.name, group: states.group, default: states.default })
        .from(states)
        .where(and(eq(states.projectId, input.projectId), eq(states.isTriage, false), isNull(states.deletedAt)))
        .orderBy(states.sequence, states.id)
        .limit(input.limit + 1)
        .offset(input.offset)
      return pageResult(rows, input.limit, input.offset)
    }
  )

  register(
    server,
    'list_issue_labels',
    'List labels available for work items in a project.',
    mcpListProjectValuesSchema,
    true,
    async input => {
      await requireProject(context, input.projectId)
      const rows = await db
        .select({ id: labels.id, name: labels.name, color: labels.color })
        .from(labels)
        .where(and(eq(labels.projectId, input.projectId), isNull(labels.deletedAt)))
        .orderBy(labels.sortOrder, labels.id)
        .limit(input.limit + 1)
        .offset(input.offset)
      return pageResult(rows, input.limit, input.offset)
    }
  )

  register(
    server,
    'create_issue',
    'Create a work item. Use the same requestId and inputs when retrying the operation.',
    mcpCreateIssueSchema,
    false,
    async input => {
      const { projectId, requestId, descriptionMarkdown, parentIssueKey, ...fields } = input
      const project = await requireProject(context, projectId, EUserRole.MEMBER)
      const parent = parentIssueKey ? await resolveIssue(context, { issueKey: parentIssueKey }) : undefined
      if (parent && parent.project.id !== projectId)
        throw new ServiceError(400, 'INVALID_PARENT', 'Parent must be in the same project')
      const issue = await createIssue(
        db,
        actor,
        workspaceSlug,
        projectId,
        {
          ...fields,
          ...(parent ? { parentId: parent.issue.id } : {}),
          descriptionHtml: descriptionMarkdown === undefined ? undefined : markdown.render(descriptionMarkdown)
        },
        undefined,
        { requestId, tokenId }
      )
      return issueResult(context, issue, project.identifier)
    }
  )

  register(
    server,
    'update_issue',
    'Edit a work item. Changing labels only adds or removes the specified labels.',
    mcpUpdateIssueSchema,
    false,
    async input => {
      const {
        addLabelIds,
        removeLabelIds,
        expectedUpdatedAt,
        descriptionMarkdown,
        name,
        priority,
        stateId,
        parentIssueKey
      } = input
      const { issue, project } = await resolveIssue(context, input)
      const parent = parentIssueKey ? await resolveIssue(context, { issueKey: parentIssueKey }) : undefined
      if (parent && parent.project.id !== project.id)
        throw new ServiceError(400, 'INVALID_PARENT', 'Parent must be in the same project')
      const updated = await updateIssue(
        db,
        actor,
        workspaceSlug,
        project.id,
        issue.id,
        {
          ...(name === undefined ? {} : { name }),
          ...(priority === undefined ? {} : { priority }),
          ...(stateId === undefined ? {} : { stateId }),
          ...(parentIssueKey === undefined ? {} : { parentId: parent?.issue.id ?? null }),
          ...(descriptionMarkdown === undefined
            ? {}
            : { descriptionHtml: markdown.render(descriptionMarkdown) || '<p></p>' })
        },
        undefined,
        {
          expectedUpdatedAt: expectedUpdatedAt ? new Date(expectedUpdatedAt) : undefined,
          addLabelIds,
          removeLabelIds
        }
      )
      return issueResult(context, updated, project.identifier)
    }
  )

  register(
    server,
    'list_sub_issues',
    'List visible child work items of an issue.',
    mcpListChildrenSchema,
    true,
    async input => {
      const { issue, project } = await resolveIssue(context, input)
      const { membership } = await requireWorkspace(context)
      const visibility =
        membership.role === EUserRole.ADMIN
          ? sql`exists (select 1 from project_members pm where pm.project_id = ${issues.projectId} and pm.workspace_id = ${workspaceId} and pm.member_id = ${actor.userId} and pm.is_active = 1 and pm.deleted_at is null)`
          : visibleIssueSql(actor.userId)
      const rows = await db
        .select()
        .from(issues)
        .where(
          and(
            eq(issues.workspaceId, workspaceId),
            eq(issues.projectId, project.id),
            eq(issues.parentId, issue.id),
            LIVE_ISSUES,
            visibility
          )
        )
        .orderBy(issues.id)
        .limit(input.limit + 1)
        .offset(input.offset)
      return pageResult(
        rows.map(row => issueResult(context, row, project.identifier)),
        input.limit,
        input.offset
      )
    }
  )

  register(
    server,
    'list_issue_relations',
    'List visible related issues grouped by relation type.',
    mcpRelationListSchema,
    true,
    async input => {
      const { issue, project } = await resolveIssue(context, input)
      const relations = await listIssueRelations(db, actor, workspaceSlug, project.id, issue.id)
      const projectIds = [...new Set(Object.values(relations).flatMap(rows => rows.map(row => row.project_id)))]
      const projectRows = projectIds.length
        ? await db
            .select({ id: projects.id, identifier: projects.identifier })
            .from(projects)
            .where(
              and(
                eq(projects.workspaceId, workspaceId),
                sql`${projects.id} in (select value from json_each(${JSON.stringify(projectIds)}))`
              )
            )
        : []
      const identifiers = new Map(projectRows.map(row => [row.id, row.identifier]))
      return {
        relations: Object.fromEntries(
          Object.entries(relations).map(([kind, rows]) => [
            kind,
            rows.map(row => {
              const identifier = identifiers.get(row.project_id)
              const key = identifier ? issueKey(identifier, row.sequence_id) : null
              return { ...row, key, url: key ? issueUrl(context, key) : null }
            })
          ])
        )
      }
    }
  )

  register(
    server,
    'add_issue_relation',
    'Relate two work items. relationType describes the first issue relative to the second.',
    mcpRelationCreateSchema,
    false,
    async input => {
      const source = await resolveIssue(context, { issueKey: input.issueKey })
      const related = await resolveIssue(context, { issueKey: input.relatedIssueKey })
      await requireProject(context, source.project.id, EUserRole.MEMBER)
      const existing = await listIssueRelations(db, actor, workspaceSlug, source.project.id, source.issue.id)
      const relation = Object.entries(existing).find(([, rows]) => rows.some(row => row.id === related.issue.id))
      if (relation && relation[0] !== input.relationType)
        throw new ServiceError(409, 'RELATION_CONFLICT', 'Issues already have a different relation')
      if (!relation)
        await createIssueRelations(db, actor, workspaceSlug, source.project.id, source.issue.id, {
          relation_type: input.relationType,
          issues: [related.issue.id]
        })
      const updated = await listIssueRelations(db, actor, workspaceSlug, source.project.id, source.issue.id)
      if (!updated[input.relationType]?.some(row => row.id === related.issue.id))
        throw new ServiceError(409, 'RELATION_CONFLICT', 'Relation or permissions changed')
      return { issueKey: input.issueKey, relatedIssueKey: input.relatedIssueKey, relationType: input.relationType }
    }
  )

  register(
    server,
    'remove_issue_relation',
    'Remove the relationship between two work items.',
    mcpRelationTargetSchema,
    false,
    async input => {
      const source = await resolveIssue(context, { issueKey: input.issueKey })
      const related = await resolveIssue(context, { issueKey: input.relatedIssueKey })
      await removeIssueRelation(db, actor, workspaceSlug, source.project.id, source.issue.id, related.issue.id)
      return { removed: true }
    }
  )

  register(
    server,
    'add_issue_comment',
    'Post a Markdown comment. Use the same requestId and inputs when retrying the operation.',
    mcpAddIssueCommentSchema,
    false,
    async input => {
      const { issue, project } = await resolveIssue(context, input)
      const body = markdown.render(input.bodyMarkdown)
      if (!body.trim()) throw new ServiceError(400, 'INVALID_COMMENT', 'Comment must contain visible text or media')
      const comment = await createIssueComment(
        db,
        actor,
        workspaceSlug,
        project.id,
        issue.id,
        {
          comment_html: body
        },
        { requestId: input.requestId, tokenId }
      )
      const key = issueKey(project.identifier, issue.sequenceId)
      return { id: comment.id, issueId: issue.id, key, url: issueUrl(context, key) }
    }
  )
}
