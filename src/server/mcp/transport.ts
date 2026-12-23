import {
  createMcpHandler,
  hostHeaderValidationResponse,
  localhostAllowedHostnames,
  McpServer
} from '@modelcontextprotocol/server'
import { getDb } from '@/db/client'
import { getApiTokenApiKeyAuthentication, validateScopedApiToken } from '@/server/api-token/authentication'
import { getEnv } from '@/server/common/env'
import { ServiceError } from '@/server/common/errors'
import { checkRateLimit, parseRate } from '@/server/common/rate-limit'
import { registerLancityTools } from '@/server/mcp/tools'
import { requireWorkspaceMember } from '@/server/workspace/service'

function rpcError(status: number, code: number, message: string, headers?: HeadersInit) {
  return Response.json({ jsonrpc: '2.0', id: null, error: { code, message } }, { status, headers })
}

function readToken(headers: Headers) {
  const authorization = headers.get('authorization')
  if (authorization === null) return getApiTokenApiKeyAuthentication(headers)
  return /^Bearer\s+([^\s,]+)$/i.exec(authorization)?.[1] ?? null
}

async function serve(request: Request) {
  const env = getEnv()
  const requestUrl = new URL(request.url)
  const appUrl = new URL(env.BETTER_AUTH_URL || request.url)
  const localHosts = localhostAllowedHostnames()
  const allowedHosts = localHosts.includes(appUrl.hostname) ? localHosts : [appUrl.hostname]
  const invalidHost = hostHeaderValidationResponse(request, allowedHosts)
  if (invalidHost) return invalidHost
  const origin = request.headers.get('origin')
  if (origin !== null && origin !== requestUrl.origin) return rpcError(403, -32000, 'Origin is not allowed')

  const token = readToken(request.headers)
  if (!token) throw new ServiceError(401, 'INVALID_API_TOKEN', 'A Lancity API token is required')
  const db = getDb(env.DB)
  const { actor, workspaceId, tokenId } = await validateScopedApiToken(db, token)
  const rate = parseRate((env.API_KEY_RATE_LIMIT as string | undefined) || '60/minute')
  const rateLimit = await checkRateLimit(db, `mcp:token:${tokenId}`, rate)
  if (!rateLimit.allowed) {
    return rpcError(429, -32000, 'MCP request limit reached', { 'Retry-After': String(rateLimit.retryAfter ?? 1) })
  }
  const { workspace } = await requireWorkspaceMember(db, actor, workspaceId)

  const handler = createMcpHandler(
    () => {
      const server = new McpServer({ name: 'lancity', version: '1.0.0' })
      registerLancityTools(server, {
        db,
        actor,
        tokenId,
        workspaceId,
        workspaceSlug: workspace.slug,
        origin: appUrl.origin
      })
      return server
    },
    { maxRequestBodySize: 256 * 1024, maxSubscriptions: 0 }
  )
  return handler.fetch(request)
}

export async function handleLancityMcp(request: Request) {
  let response: Response
  try {
    response = await serve(request)
  } catch (error) {
    if (error instanceof ServiceError && error.status === 401) {
      response = rpcError(401, -32000, error.message, { 'WWW-Authenticate': 'Bearer realm="Lancity MCP"' })
    } else if (error instanceof ServiceError && (error.status === 403 || error.status === 404)) {
      response = rpcError(403, -32000, 'The API token cannot access its workspace')
    } else {
      console.error('[lancity-mcp] Request failed', { error: error instanceof Error ? error.name : 'unknown' })
      response = rpcError(500, -32603, 'Internal server error')
    }
  }
  const headers = new Headers(response.headers)
  headers.set('Cache-Control', 'private, no-store')
  return new Response(response.body, { status: response.status, headers })
}
