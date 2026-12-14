import { anthropic, createAnthropic } from '@ai-sdk/anthropic'
import { createGoogleGenerativeAI, google } from '@ai-sdk/google'
import { createOpenAI, openai } from '@ai-sdk/openai'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import type { ImageModel, LanguageModel, ToolSet } from 'ai'
import { ServiceError } from '@/server/common/errors'
import type { AiProviderType, AiRemoteModel } from '@/types/ai/schema'

/** A provider row with its API key already decrypted. Lives only on the server, for one request. */
export type ProviderCredentials = { type: AiProviderType; apiKey: string; baseUrl: string | null }

/** A language model that is an object (not a gateway model string), so middleware can wrap it. */
export type ProviderLanguageModel = Exclude<LanguageModel, string>

const trimBase = (url: string | null) => (url ?? '').trim().replace(/\/+$/, '')

/**
 * An AI SDK model for one call. Built per request because keys live in the database, not in env, so a module-level
 * provider registry would not fit.
 */
export function createLanguageModel(
  provider: ProviderCredentials,
  modelId: string,
  options: { webSearch?: boolean } = {}
): ProviderLanguageModel {
  const apiKey = provider.apiKey.trim()
  if (!apiKey && provider.type !== 'openai_compatible')
    throw new ServiceError(503, 'AI_PROVIDER_KEY_MISSING', 'The AI provider has no API key')
  switch (provider.type) {
    case 'openai':
      return createOpenAI({ apiKey })(modelId)
    case 'anthropic':
      return createAnthropic({ apiKey })(modelId)
    case 'google':
      return createGoogleGenerativeAI({ apiKey })(modelId)
    case 'openai_compatible': {
      const baseURL = trimBase(provider.baseUrl)
      if (!baseURL) throw new ServiceError(503, 'AI_PROVIDER_URL_MISSING', 'The AI provider has no base URL')
      // OpenAI's web search runs through the Responses API, which OpenAI-compatible endpoints may also serve.
      if (options.webSearch) return createOpenAI({ apiKey: apiKey || undefined, baseURL }).responses(modelId)
      // `includeUsage` asks for token counts in streamed responses too, which budgets depend on.
      return createOpenAICompatible({
        name: 'openai-compatible',
        apiKey: apiKey || undefined,
        baseURL,
        includeUsage: true
      })(modelId)
    }
  }
}

/**
 * An image model for one call: OpenAI and Google through their image APIs, an OpenAI-compatible endpoint through its
 * `/images/generations`. Anthropic makes no images, so it gives null.
 */
export function createImageModel(provider: ProviderCredentials, modelId: string): ImageModel | null {
  const apiKey = provider.apiKey.trim()
  switch (provider.type) {
    case 'openai':
      return createOpenAI({ apiKey }).image(modelId)
    case 'google':
      return createGoogleGenerativeAI({ apiKey }).image(modelId)
    case 'openai_compatible': {
      const baseURL = trimBase(provider.baseUrl)
      if (!baseURL) throw new ServiceError(503, 'AI_PROVIDER_URL_MISSING', 'The AI provider has no base URL')
      return createOpenAICompatible({ name: 'openai-compatible', apiKey: apiKey || undefined, baseURL }).imageModel(
        modelId
      )
    }
    case 'anthropic':
      return null
  }
}

/** Name of the provider's web search tool in a reply's tools. */
export const WEB_SEARCH_TOOL = 'web_search'

/**
 * The provider's own web search, run by the provider during the reply. For OpenAI and OpenAI-compatible endpoints
 * the model must come from `createLanguageModel(…, { webSearch: true })` (the Responses API).
 */
export function webSearchTools(type: AiProviderType): ToolSet {
  switch (type) {
    case 'openai':
    case 'openai_compatible':
      return { [WEB_SEARCH_TOOL]: openai.tools.webSearch({}) }
    case 'anthropic':
      return { [WEB_SEARCH_TOOL]: anthropic.tools.webSearch_20250305({ maxUses: 5 }) }
    case 'google':
      return { [WEB_SEARCH_TOOL]: google.tools.googleSearch({}) }
  }
}

/**
 * Provider options for a reply with web search. Through the Responses API nothing is stored at the provider: Lancity
 * keeps the history and sends it each time (an OpenAI-compatible endpoint may not store responses at all).
 */
export const webSearchProviderOptions = (type: AiProviderType) =>
  type === 'openai' || type === 'openai_compatible' ? { openai: { store: false } } : undefined

/** Models listed by the provider's API, sorted and without duplicates, for the "add models" picker. */
export async function listRemoteModels(
  provider: ProviderCredentials,
  fetcher: typeof fetch = fetch
): Promise<AiRemoteModel[]> {
  const key = provider.apiKey.trim()
  const get = async (url: string, headers: Record<string, string>) => {
    const response = await fetcher(url, { headers, signal: AbortSignal.timeout(15_000) })
    if (!response.ok)
      throw new ServiceError(502, 'AI_PROVIDER_REQUEST_FAILED', `The provider answered HTTP ${response.status}`)
    return (await response.json()) as Record<string, unknown>
  }
  let models: AiRemoteModel[] = []
  if (provider.type === 'openai' || provider.type === 'openai_compatible') {
    const base = provider.type === 'openai' ? 'https://api.openai.com/v1' : trimBase(provider.baseUrl)
    const json = await get(`${base}/models`, key ? { Authorization: `Bearer ${key}` } : {})
    models = ((json.data as { id?: string }[] | undefined) ?? []).flatMap(item =>
      item.id ? [{ modelId: item.id, label: item.id }] : []
    )
  } else if (provider.type === 'anthropic') {
    const json = await get('https://api.anthropic.com/v1/models?limit=1000', {
      'x-api-key': key,
      'anthropic-version': '2023-06-01'
    })
    models = ((json.data as { id?: string; display_name?: string }[] | undefined) ?? []).flatMap(item =>
      item.id ? [{ modelId: item.id, label: item.display_name || item.id }] : []
    )
  } else {
    const json = await get('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', {
      'x-goog-api-key': key
    })
    models = (
      (json.models as { name?: string; displayName?: string; supportedGenerationMethods?: string[] }[] | undefined) ??
      []
    ).flatMap(item => {
      // Only models that generate content (no embedding models).
      if (
        !item.name ||
        (item.supportedGenerationMethods && !item.supportedGenerationMethods.includes('generateContent'))
      )
        return []
      const modelId = item.name.replace(/^models\//, '')
      return [{ modelId, label: item.displayName || modelId }]
    })
  }
  const seen = new Set<string>()
  return models
    .filter(item => !seen.has(item.modelId) && seen.add(item.modelId))
    .sort((a, b) => a.modelId.localeCompare(b.modelId))
}
