import { z } from 'zod'
import { catalogPrice, decimalUnits, PRICE_SCALE } from '@/server/ai/money'
import type { AiCatalogPrices, AiPrices, AiPriceTier, AiProviderType } from '@/types/ai/schema'

/** Prices frozen on a usage row when the call is admitted. Missing prices are free. `imagePrice` is USD per image. */
export type PriceSnapshot = AiPrices & { pricingTiers: AiPriceTier[]; imagePrice?: string | null }

/** Provider-reported usage, as the AI SDK language model spec gives it to middleware. */
export type ProviderUsage = {
  inputTokens?: { total?: number; noCache?: number; cacheRead?: number; cacheWrite?: number }
  outputTokens?: { total?: number }
}

export type TokenCounts = {
  inputTokens: number | null
  nonCacheInputTokens: number | null
  cacheReadTokens: number | null
  cacheWriteTokens: number | null
  outputTokens: number | null
  /** The provider left out input or output counts, or reported cache counts larger than the input. */
  incomplete: boolean
  /** Images an image model made. */
  images?: number
}

/** Read token counts without estimating anything the provider did not report. */
export function reportedTokens(usage?: ProviderUsage): TokenCounts {
  const valid = (value: number | undefined) =>
    value !== undefined && Number.isSafeInteger(value) && value >= 0 ? value : null
  const inputTokens = valid(usage?.inputTokens?.total)
  const outputTokens = valid(usage?.outputTokens?.total)
  let cacheReadTokens = valid(usage?.inputTokens?.cacheRead)
  let cacheWriteTokens = valid(usage?.inputTokens?.cacheWrite)
  let incomplete = inputTokens === null || outputTokens === null
  if (inputTokens !== null && (cacheReadTokens ?? 0) + (cacheWriteTokens ?? 0) > inputTokens) {
    cacheReadTokens = null
    cacheWriteTokens = null
    incomplete = true
  }
  const nonCacheInputTokens =
    inputTokens === null
      ? valid(usage?.inputTokens?.noCache)
      : inputTokens - (cacheReadTokens ?? 0) - (cacheWriteTokens ?? 0)
  return { inputTokens, nonCacheInputTokens, cacheReadTokens, cacheWriteTokens, outputTokens, incomplete }
}

/**
 * Cost of a call in picodollars. The highest tier whose `inputTokens` the call reached replaces the base prices it
 * defines. Prices are per million tokens at 8 places, so tokens × price is in 10^-14 USD, rounded once to 10^-12.
 * An image price is per image at 8 places (10^-8 USD), so it is scaled by 10^6 into the same unit.
 */
export function calculateCostPico(pricing: PriceSnapshot, tokens: TokenCounts): bigint {
  const tier =
    tokens.inputTokens === null
      ? null
      : (pricing.pricingTiers
          .filter(item => item.inputTokens <= tokens.inputTokens!)
          .sort((a, b) => b.inputTokens - a.inputTokens)[0] ?? null)
  const price = (field: keyof AiPrices) => decimalUnits(tier?.[field] || pricing[field] || '0', PRICE_SCALE)
  const numerator =
    BigInt(tokens.nonCacheInputTokens ?? 0) * price('inputPrice') +
    BigInt(tokens.outputTokens ?? 0) * price('outputPrice') +
    BigInt(tokens.cacheReadTokens ?? 0) * price('cacheReadPrice') +
    BigInt(tokens.cacheWriteTokens ?? 0) * price('cacheWritePrice') +
    BigInt(tokens.images ?? 0) * decimalUnits(pricing.imagePrice || '0', PRICE_SCALE) * BigInt(1_000_000)
  return (numerator + BigInt(50)) / BigInt(100)
}

/** True when no price is set at all: the model is free and does not count toward budgets. */
export const isFree = (pricing: PriceSnapshot) =>
  !pricing.inputPrice &&
  !pricing.outputPrice &&
  !pricing.cacheReadPrice &&
  !pricing.cacheWritePrice &&
  !pricing.imagePrice &&
  pricing.pricingTiers.every(
    tier => !tier.inputPrice && !tier.outputPrice && !tier.cacheReadPrice && !tier.cacheWritePrice
  )

// ---------------------------------------------------------------- public price catalog

export const PRICING_CATALOG_URL = 'https://models.dev/api.json'

const catalogPriceSchema = z.object({
  input: z.number().finite().nonnegative().optional(),
  output: z.number().finite().nonnegative().optional(),
  cache_read: z.number().finite().nonnegative().optional(),
  cache_write: z.number().finite().nonnegative().optional()
})
const catalogCostSchema = catalogPriceSchema.extend({
  tiers: z
    .array(
      catalogPriceSchema.extend({
        tier: z.object({ type: z.literal('context'), size: z.number().int().nonnegative() })
      })
    )
    .optional(),
  context_over_200k: catalogPriceSchema.optional()
})
const tokenLimit = z.number().int().positive().optional().catch(undefined)
const catalogModelSchema = z.object({
  id: z.string(),
  cost: catalogCostSchema.optional(),
  // `input` is set when the model takes fewer input tokens than its whole context (which includes the output).
  limit: z.object({ context: tokenLimit, input: tokenLimit }).optional().catch(undefined)
})
const catalogProviderSchema = z.object({
  id: z.string(),
  name: z.string().optional(),
  api: z.string().optional(),
  models: z.record(z.string(), z.unknown())
})

const CATALOG_PROVIDER_IDS: Partial<Record<AiProviderType, string>> = {
  openai: 'openai',
  anthropic: 'anthropic',
  google: 'google'
}

/** Compare whole endpoints (origin and path) and never guess from model names. */
export function normalizeEndpoint(raw: string | null | undefined): string | null {
  try {
    const url = new URL(raw ?? '')
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash)
      return null
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`
  } catch {
    return null
  }
}

function parsePrices(raw: z.infer<typeof catalogPriceSchema>): AiPrices {
  return {
    inputPrice: catalogPrice(raw.input) ?? null,
    outputPrice: catalogPrice(raw.output) ?? null,
    cacheReadPrice: catalogPrice(raw.cache_read) ?? null,
    cacheWritePrice: catalogPrice(raw.cache_write) ?? null
  }
}

type CatalogProvider = z.infer<typeof catalogProviderSchema>

/** The catalog is about 7 MB and changes rarely, so each Worker isolate keeps it for a few minutes. */
const CATALOG_TTL_MS = 10 * 60_000
let cached: { at: number; payload: Record<string, unknown> } | null = null

async function loadCatalog(fetcher: typeof fetch): Promise<Record<string, unknown> | null> {
  if (cached && Date.now() - cached.at < CATALOG_TTL_MS) return cached.payload
  // Workers support only `follow` and `manual` redirects; a redirect (not `ok`) is treated as no catalog.
  const response = await fetcher(PRICING_CATALOG_URL, { signal: AbortSignal.timeout(15_000), redirect: 'manual' })
  if (!response.ok) return null
  const payload = z.record(z.string(), z.unknown()).parse(await response.json())
  if (fetcher === fetch) cached = { at: Date.now(), payload }
  return payload
}

function catalogEntry(payload: Record<string, unknown>, id: string): CatalogProvider | undefined {
  const parsed = catalogProviderSchema.safeParse(Object.hasOwn(payload, id) ? payload[id] : undefined)
  return parsed.success && parsed.data.id === id ? parsed.data : undefined
}

/**
 * The catalog entry a provider maps to without help: its own entry for OpenAI, Anthropic and Google, or for an
 * OpenAI-compatible endpoint the single entry with the same API URL. Never guessed from model names.
 */
function automaticEntry(payload: Record<string, unknown>, provider: { type: AiProviderType; baseUrl: string | null }) {
  const knownId = CATALOG_PROVIDER_IDS[provider.type]
  if (knownId) return catalogEntry(payload, knownId)
  const endpoint = normalizeEndpoint(provider.baseUrl)
  if (endpoint === null) return undefined
  const matches = Object.keys(payload).flatMap(key => {
    const entry = catalogEntry(payload, key)
    return entry && normalizeEndpoint(entry.api) === endpoint ? [entry] : []
  })
  // An ambiguous endpoint needs a source picked by hand; never take another provider's prices.
  return matches.length === 1 ? matches[0] : undefined
}

function pricesOf(entry: CatalogProvider, modelId: string): AiCatalogPrices[string] | null {
  const row = catalogModelSchema.safeParse(Object.hasOwn(entry.models, modelId) ? entry.models[modelId] : undefined)
  if (!row.success || row.data.id !== modelId) return null
  const contextWindow = row.data.limit?.input ?? row.data.limit?.context ?? null
  if (!row.data.cost) return contextWindow ? { pricingTiers: [], contextWindow } : null
  try {
    const cost = row.data.cost
    const base = parsePrices(cost)
    // Catalog tiers apply above the listed size; ours start at an inclusive input token count.
    const tiers: AiPriceTier[] = cost.tiers
      ? cost.tiers
          .map(item => ({ ...parsePrices(item), inputTokens: item.tier.size + 1 }))
          .sort((a, b) => a.inputTokens - b.inputTokens)
      : cost.context_over_200k
        ? [{ ...parsePrices(cost.context_over_200k), inputTokens: 200_001 }]
        : []
    return Object.values(base).some(Boolean) || tiers.length || contextWindow
      ? { ...base, pricingTiers: tiers, contextWindow }
      : null
  } catch {
    // A malformed price counts as no price.
    return contextWindow ? { pricingTiers: [], contextWindow } : null
  }
}

/** The last part of a gateway-style ID: `gpt-6-luna` for `codex/gpt-6-luna` or `auto/openai/gpt-6-luna`. */
const baseModelId = (id: string) => id.slice(Math.max(id.lastIndexOf('/'), id.lastIndexOf(':')) + 1)

/**
 * A model of `entry` by ID: the exact ID, else the single model of the entry with the same last part (so
 * `codex/gpt-6-luna` finds `gpt-6-luna` or `openai/gpt-6-luna`). Several candidates count as none.
 */
function findModel(entry: CatalogProvider, modelId: string) {
  const exact = pricesOf(entry, modelId)
  if (exact) return { modelId, prices: exact }
  const wanted = baseModelId(modelId)
  const candidates = Object.keys(entry.models).filter(id => baseModelId(id) === wanted)
  if (candidates.length !== 1) return null
  const prices = pricesOf(entry, candidates[0])
  return prices ? { modelId: candidates[0], prices } : null
}

/** First-party catalogs `automatic` falls back to for gateways and proxies the catalog does not list. */
const FIRST_PARTY_SOURCES = ['openai', 'anthropic', 'google'] as const

export type CatalogLookup =
  | { ok: true; prices: AiCatalogPrices[string]; source: string; sourceName: string; catalogModelId: string }
  | { ok: false; reason: 'catalog-unavailable' | 'source-not-found' | 'model-not-found' }

/**
 * Prices of one model from the public models.dev catalog. The provider's API key is never sent.
 * - `source`: a catalog provider chosen by the admin. Without it, the provider's own entry (OpenAI, Anthropic and
 *   Google, or a single entry with the same API URL) is used; when that does not list the model, the first-party
 *   catalogs are tried, and used only if exactly one of them has it.
 * - `catalogModelId`: the model's ID in the catalog when it differs from ours; without it, `findModel` also matches
 *   the last part of a prefixed ID.
 * The result names the source and catalog ID it used, so the admin can check them.
 */
export async function fetchCatalogPrices(
  provider: { type: AiProviderType; baseUrl: string | null },
  lookup: { modelId: string; source?: string; catalogModelId?: string },
  fetcher: typeof fetch = fetch
): Promise<CatalogLookup> {
  const payload = await loadCatalog(fetcher).catch(() => null)
  if (!payload) return { ok: false, reason: 'catalog-unavailable' }
  const wanted = lookup.catalogModelId || lookup.modelId
  const found = (entry: CatalogProvider | undefined) => {
    if (!entry) return null
    const model = lookup.catalogModelId
      ? (() => {
          const prices = pricesOf(entry, wanted)
          return prices ? { modelId: wanted, prices } : null
        })()
      : findModel(entry, wanted)
    return (
      model && {
        ok: true as const,
        ...model,
        catalogModelId: model.modelId,
        source: entry.id,
        sourceName: entry.name ?? entry.id
      }
    )
  }
  if (lookup.source) {
    const entry = catalogEntry(payload, lookup.source)
    if (!entry) return { ok: false, reason: 'source-not-found' }
    return found(entry) ?? { ok: false, reason: 'model-not-found' }
  }
  const own = automaticEntry(payload, provider)
  const direct = found(own)
  if (direct) return direct
  const firstParty = FIRST_PARTY_SOURCES.flatMap(id => {
    const match = found(catalogEntry(payload, id))
    return match ? [match] : []
  })
  if (firstParty.length === 1) return firstParty[0]
  return { ok: false, reason: own ? 'model-not-found' : 'source-not-found' }
}

/** Catalog providers to pick a price source from, sorted by name. */
export async function listCatalogSources(fetcher: typeof fetch = fetch): Promise<{ id: string; name: string }[]> {
  const payload = await loadCatalog(fetcher)
  if (!payload) return []
  return Object.entries(payload)
    .flatMap(([id, value]) => {
      const name = (value as { name?: unknown } | null)?.name
      return catalogEntry(payload, id) ? [{ id, name: typeof name === 'string' && name ? name : id }] : []
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}
