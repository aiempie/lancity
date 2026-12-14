import assert from 'node:assert/strict'
import { test } from 'vitest'
import {
  createLanguageModel,
  WEB_SEARCH_TOOL,
  webSearchProviderOptions,
  webSearchTools
} from '../src/server/ai/provider'
import { AI_PROVIDER_TYPES } from '../src/types/ai/schema'

test('web search on an OpenAI-compatible endpoint goes through its Responses API', () => {
  const provider = { type: 'openai_compatible' as const, apiKey: 'k', baseUrl: 'https://proxy.example.com/v1/' }
  const chat = createLanguageModel(provider, 'codex/gpt-6-luna')
  const search = createLanguageModel(provider, 'codex/gpt-6-luna', { webSearch: true })
  assert.equal(chat.provider, 'openai-compatible.chat')
  assert.equal(search.provider, 'openai.responses')
  assert.equal(search.modelId, 'codex/gpt-6-luna')
  // Nothing is stored at the provider, since the history is sent each time.
  assert.deepEqual(webSearchProviderOptions('openai_compatible'), { openai: { store: false } })
  assert.equal(webSearchProviderOptions('anthropic'), undefined)
})

test('every provider type has its own web search tool under one name', () => {
  for (const type of AI_PROVIDER_TYPES) {
    const tools = webSearchTools(type)
    assert.deepEqual(Object.keys(tools), [WEB_SEARCH_TOOL])
    assert.equal(tools[WEB_SEARCH_TOOL].type, 'provider')
  }
})
