import { ServiceError } from '@/server/common/errors'
import { isBlockedIp, parseIp, resolveAndValidate } from '@/server/common/ip-address'

/** Custom servers use HTTPS and keep the authority literal in URL templates. */
export function customMcpUrl(value: string): URL {
  const url = URL.parse(value)
  if (url?.protocol === 'http:') throw new ServiceError(400, 'AI_MCP_HTTPS_REQUIRED', 'The MCP server must use HTTPS')
  const authority = /^https:\/\/([^/?#]+)/i.exec(value)?.[1]
  if (
    !url ||
    url.protocol !== 'https:' ||
    !authority ||
    /[{}\\\s]/.test(authority) ||
    url.username ||
    url.password ||
    url.hash
  )
    throw new ServiceError(400, 'AI_MCP_URL_INVALID', 'The MCP server URL must have a fixed HTTPS origin')

  const address = parseIp(url.hostname.replace(/^\[|\]$/g, ''))
  if (address && isBlockedIp(address))
    throw new ServiceError(403, 'AI_MCP_ORIGIN_DENIED', 'The MCP server must have a public address')
  return url
}

/** Apply the same origin check to SDK requests, including the message endpoint announced by an SSE server. */
export function mcpFetch(url: URL, checkConnection: () => Promise<void>): typeof fetch {
  return async (input, init) => {
    const target = new URL(input instanceof Request ? input.url : input)
    if (target.origin !== url.origin || target.username || target.password)
      throw new ServiceError(403, 'AI_MCP_ORIGIN_DENIED', 'The MCP request changed origin')
    await checkConnection()
    const response = await fetch(input, { ...init, redirect: 'manual' })
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel()
      throw new ServiceError(502, 'AI_MCP_REDIRECT', 'The MCP server answered with a redirect')
    }
    return response
  }
}

export async function checkCustomMcpHost(url: URL) {
  try {
    await resolveAndValidate(url.hostname)
  } catch {
    throw new ServiceError(403, 'AI_MCP_ORIGIN_DENIED', 'The MCP server must resolve to a public address')
  }
}
