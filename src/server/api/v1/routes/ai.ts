import { Hono } from 'hono'
import { getCookie } from 'hono/cookie'
import { apiV1Routes } from '@/data/linkto'
import { localeCookie, resolveLocale } from '@/data/i18n/config'
import { getDb } from '@/db/client'
import { authenticate } from '@/server/api/v1/middleware'
import { parseInput, readJson } from '@/server/api/v1/validation'
import { chatReply } from '@/server/ai/chat'
import { deleteUnsentChatFile, readChatFile, uploadChatFile } from '@/server/ai/files'
import { getEnv } from '@/server/common/env'
import { ServiceError } from '@/server/common/errors'
import { askAboutIssue, issueSummary } from '@/server/ai/issue-summary'
import { writeWithAi } from '@/server/ai/writer'
import {
  AI_CHAT_FILE_MAX_BYTES,
  aiChatRequestSchema,
  aiIdSchema,
  aiSummaryAskSchema,
  aiWriterRequestSchema
} from '@/types/ai/schema'
import type { ApiEnv } from '@/types/api/schema'

// Lancity AI endpoints (not upstream). They answer with streams; errors before the stream are the usual JSON errors.

/** Mount at `linkto.apiWorkspace`. */
export const aiWorkspaceRoutes = new Hono<ApiEnv>()
aiWorkspaceRoutes.post(apiV1Routes.aiChatMessages, authenticate, async c =>
  chatReply(
    getDb(),
    c.get('actor'),
    c.req.param('slug')!,
    parseInput(aiIdSchema, c.req.param('chatId')),
    await readJson(c, aiChatRequestSchema)
  )
)
// A file for a chat message: multipart with `file`. Content-Length is checked before parsing, the file after.
aiWorkspaceRoutes.post(apiV1Routes.aiChatFiles, authenticate, async c => {
  if (Number(c.req.header('content-length') ?? 0) > AI_CHAT_FILE_MAX_BYTES + 64 * 1024)
    throw new ServiceError(413, 'AI_FILE_TOO_LARGE', 'The file is too large')
  const form = await c.req.formData().catch(() => {
    throw new ServiceError(400, 'VALIDATION_ERROR', 'Expected a multipart file')
  })
  return c.json(
    await uploadChatFile(
      getDb(),
      getEnv().ASSET_BUCKET,
      c.get('actor'),
      c.req.param('slug')!,
      parseInput(aiIdSchema, c.req.param('chatId')),
      form
    ),
    201
  )
})
aiWorkspaceRoutes.get(apiV1Routes.aiFile, authenticate, async c =>
  readChatFile(
    getDb(),
    getEnv().ASSET_BUCKET,
    c.get('actor'),
    c.req.param('slug')!,
    parseInput(aiIdSchema, c.req.param('fileId'))
  )
)
aiWorkspaceRoutes.delete(apiV1Routes.aiFile, authenticate, async c => {
  await deleteUnsentChatFile(
    getDb(),
    getEnv().ASSET_BUCKET,
    c.get('actor'),
    c.req.param('slug')!,
    parseInput(aiIdSchema, c.req.param('fileId'))
  )
  return c.body(null, 204)
})
aiWorkspaceRoutes.post(apiV1Routes.aiWriter, authenticate, async c =>
  writeWithAi(getDb(), c.get('actor'), c.req.param('slug')!, await readJson(c, aiWriterRequestSchema))
)

/** Mount at `linkto.apiProject`. */
export const aiProjectRoutes = new Hono<ApiEnv>()
aiProjectRoutes.post(apiV1Routes.aiIssueSummary, authenticate, async c =>
  issueSummary(
    getDb(),
    c.get('actor'),
    c.req.param('slug')!,
    parseInput(aiIdSchema, c.req.param('projectId')),
    parseInput(aiIdSchema, c.req.param('issueId')),
    resolveLocale(getCookie(c, localeCookie)),
    c.req.query('refresh') === '1'
  )
)
aiProjectRoutes.post(apiV1Routes.aiIssueSummaryAsk, authenticate, async c =>
  askAboutIssue(
    getDb(),
    c.get('actor'),
    c.req.param('slug')!,
    parseInput(aiIdSchema, c.req.param('projectId')),
    parseInput(aiIdSchema, c.req.param('issueId')),
    await readJson(c, aiSummaryAskSchema)
  )
)
