import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'vitest'
import { createLocalD1 } from '../scripts/maintenance/d1-shim'
import { getDb } from '../src/db/client'
import { admitCall, type MeterContext } from '../src/server/ai/metering'
import { catalogPrice, picoToUsd, usdToPico } from '../src/server/ai/money'
import {
  calculateCostPico,
  fetchCatalogPrices,
  isFree,
  reportedTokens,
  type PriceSnapshot
} from '../src/server/ai/pricing'

const priced: PriceSnapshot = {
  inputPrice: '2.5',
  outputPrice: '10',
  cacheReadPrice: '0.25',
  cacheWritePrice: null,
  pricingTiers: []
}

test('cost uses non-cache input, cache and output prices per million tokens, and the reached tier', () => {
  const tokens = reportedTokens({
    inputTokens: { total: 1_000_000, cacheRead: 200_000 },
    outputTokens: { total: 100_000 }
  })
  assert.equal(tokens.nonCacheInputTokens, 800_000)
  // 0.8M × 2.5 + 0.2M × 0.25 + 0.1M × 10 = 2 + 0.05 + 1 = 3.05 USD
  assert.equal(picoToUsd(calculateCostPico(priced, tokens)), '3.05')
  const tiered = { ...priced, pricingTiers: [{ inputTokens: 200_001, inputPrice: '5', outputPrice: null }] }
  // Above 200k input tokens the tier input price applies; output keeps the base price.
  assert.equal(picoToUsd(calculateCostPico(tiered, tokens)), '5.05')
  // Missing prices are free.
  assert.equal(calculateCostPico({ pricingTiers: [] }, tokens), BigInt(0))
  // Missing counts are flagged instead of estimated.
  assert.equal(reportedTokens({ inputTokens: { total: 10 } }).incomplete, true)
  assert.equal(catalogPrice(1.25e-7), '0.00000013')
  assert.equal(usdToPico('12.5'), BigInt(12_500_000_000_000))
})

test('calls are admitted while the agent is under its monthly workspace budget; free models always are', async () => {
  const raw = new DatabaseSync(':memory:')
  for (const name of readdirSync('drizzle')
    .filter(name => /^\d+.*\.sql$/.test(name))
    .sort())
    raw.exec(readFileSync(`drizzle/${name}`, 'utf8'))
  raw.exec(`pragma foreign_keys = on;
    insert into user(id, name, email, email_verified, created_at, updated_at) values (1, 'Admin', 'admin@example.com', 1, 1, 1);
    insert into workspaces(id, name, slug, owner_id) values (1, 'Workspace', 'ws', 1);
    insert into ai_providers(id, name, type) values (1, 'OpenAI', 'openai');
    insert into ai_models(id, provider_id, model_id) values (1, 1, 'gpt-test');
    insert into ai_agents(id, name) values (1, 'Chat');`)
  const db = getDb(createLocalD1(raw))
  const now = new Date(Date.UTC(2026, 4, 10))
  const context: MeterContext = {
    db,
    workspaceId: 1,
    agentId: 1,
    modelDbId: 1,
    userId: 1,
    slot: 'chat',
    modelId: 'gpt-test',
    providerType: 'openai',
    pricing: priced,
    budgetPico: usdToPico('1')
  }
  const settle = await admitCall(context, now)
  // 1M output tokens × 10 USD = 10 USD, over the 1 USD budget.
  await settle('completed', { inputTokens: { total: 0 }, outputTokens: { total: 1_000_000 } })
  const row = raw.prepare('select status, output_tokens, cost_pico, period from ai_usage').get() as Record<
    string,
    unknown
  >
  assert.deepEqual(
    { ...row },
    { status: 'completed', output_tokens: 1_000_000, cost_pico: 10_000_000_000_000, period: '2026-05' }
  )

  await assert.rejects(admitCall(context, now), (error: { code?: string }) => error.code === 'AI_BUDGET_EXCEEDED')
  // A free model and an unlimited assignment still run.
  await admitCall({ ...context, pricing: { pricingTiers: [] } }, now)
  await admitCall({ ...context, budgetPico: null }, now)
  // Next month starts from zero.
  await admitCall(context, new Date(Date.UTC(2026, 5, 1)))
  assert.equal((raw.prepare('select count(*) n from ai_usage').get() as { n: number }).n, 4)
})

test('an image is priced per image, on top of any tokens', () => {
  const tokens = {
    inputTokens: null,
    nonCacheInputTokens: null,
    cacheReadTokens: null,
    cacheWriteTokens: null,
    outputTokens: null,
    incomplete: true
  }
  // $0.04 per image = 4 × 10^10 picodollars.
  assert.equal(
    calculateCostPico({ pricingTiers: [], imagePrice: '0.04' }, { ...tokens, images: 1 }),
    BigInt(40_000_000_000)
  )
  assert.equal(
    calculateCostPico({ pricingTiers: [], imagePrice: '0.04' }, { ...tokens, images: 3 }),
    BigInt(120_000_000_000)
  )
  assert.equal(isFree({ pricingTiers: [], imagePrice: '0.04' }), false)
  assert.equal(isFree({ pricingTiers: [], imagePrice: null }), true)
})

test('catalog prices: own entry, first-party fallback, a chosen source and gateway-style IDs', async () => {
  const luna = {
    input: 0.1,
    output: 0.5,
    tiers: [{ input: 0.2, output: 0.75, tier: { type: 'context', size: 272000 } }]
  }
  const catalog = {
    openai: {
      id: 'openai',
      name: 'OpenAI',
      models: {
        'gpt-6-luna': { id: 'gpt-6-luna', cost: luna, limit: { context: 400000, input: 272000, output: 128000 } },
        'gpt-6-free': { id: 'gpt-6-free', limit: { context: 64000, output: 8000 } }
      }
    },
    gateway: {
      id: 'gateway',
      name: 'Gateway',
      api: 'https://gw.example.com/v1',
      models: { 'openai/gpt-6-luna': { id: 'openai/gpt-6-luna', cost: { input: 0.12 } } }
    }
  }
  const fetcher = (async () => Response.json(catalog)) as typeof fetch
  const proxy = { type: 'openai_compatible' as const, baseUrl: 'https://proxy.example.com/v1' }

  // An unlisted proxy falls back to the single first-party catalog that has the model, prefix dropped.
  const automatic = await fetchCatalogPrices(proxy, { modelId: 'codex/gpt-6-luna' }, fetcher)
  assert.ok(automatic.ok)
  assert.equal(automatic.sourceName, 'OpenAI')
  assert.equal(automatic.catalogModelId, 'gpt-6-luna')
  assert.deepEqual(automatic.prices, {
    inputPrice: '0.1',
    outputPrice: '0.5',
    cacheReadPrice: null,
    cacheWritePrice: null,
    pricingTiers: [
      { inputPrice: '0.2', outputPrice: '0.75', cacheReadPrice: null, cacheWritePrice: null, inputTokens: 272_001 }
    ],
    // The input limit, not the whole context (which includes the output).
    contextWindow: 272_000
  })
  // A model with a context window but no prices is still found.
  const free = await fetchCatalogPrices(proxy, { modelId: 'gpt-6-free', source: 'openai' }, fetcher)
  assert.ok(free.ok)
  assert.deepEqual(free.prices, { pricingTiers: [], contextWindow: 64_000 })
  // A chosen source matches a model whose catalog ID has another prefix.
  const viaGateway = await fetchCatalogPrices(proxy, { modelId: 'codex/gpt-6-luna', source: 'gateway' }, fetcher)
  assert.ok(
    viaGateway.ok && viaGateway.catalogModelId === 'openai/gpt-6-luna' && viaGateway.prices.inputPrice === '0.12'
  )
  // An endpoint listed in the catalog matches automatically; an explicit catalog ID is used as typed.
  const gateway = { type: 'openai_compatible' as const, baseUrl: 'https://gw.example.com/v1/' }
  const explicit = await fetchCatalogPrices(gateway, { modelId: 'luna', catalogModelId: 'openai/gpt-6-luna' }, fetcher)
  assert.ok(explicit.ok && explicit.source === 'gateway')
  // Failures say why.
  assert.deepEqual(await fetchCatalogPrices(proxy, { modelId: 'nope' }, fetcher), {
    ok: false,
    reason: 'source-not-found'
  })
  assert.deepEqual(await fetchCatalogPrices(proxy, { modelId: 'nope', source: 'openai' }, fetcher), {
    ok: false,
    reason: 'model-not-found'
  })
  const broken = (async () => new Response('down', { status: 503 })) as typeof fetch
  assert.deepEqual(await fetchCatalogPrices(proxy, { modelId: 'x' }, broken), {
    ok: false,
    reason: 'catalog-unavailable'
  })
})
