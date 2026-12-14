import assert from 'node:assert/strict'
import type { ModelMessage } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { test } from 'vitest'
import { chatContextTokens, compactAt } from '../src/lib/ai/context'
import { compactedHistory, summarizeChat, trimToolResults } from '../src/server/ai/compaction'
import type { PreparedAgent } from '../src/server/ai/member'
import type { AiChatCompaction, AiChatMessage, AiChatUsage } from '../src/types/ai/schema'

const usage = (contextTokens: number): AiChatUsage => ({
  contextTokens,
  inputTokens: contextTokens - 100,
  outputTokens: 100,
  cacheReadTokens: null,
  reasoningTokens: null
})
const summary = (text: string, tokens = 50): AiChatCompaction => ({
  summary: text,
  tokens,
  auto: false,
  createdAt: '2026-12-11T00:00:00.000Z'
})
const message = (id: string, role: 'user' | 'assistant', text: string, metadata?: AiChatMessage['metadata']) =>
  ({ id, role, parts: [{ type: 'text', text }], metadata }) as AiChatMessage

test('the context of a chat is the last answer count, a summary size, or an estimate', () => {
  // Without counts the branch is estimated at about 4 characters per token.
  const plain = [message('u1', 'user', 'x'.repeat(400))]
  const estimate = chatContextTokens(plain)
  assert.ok(estimate.estimated && estimate.tokens > 100 && estimate.tokens < 120)
  // The last answer's count is exact; a message after it is added as an estimate.
  const counted = [...plain, message('a1', 'assistant', 'ok', { usage: usage(5000) })]
  assert.deepEqual(chatContextTokens(counted), { tokens: 5000, estimated: false })
  const next = chatContextTokens([...counted, message('u2', 'user', 'more')])
  assert.ok(next.estimated && next.tokens > 5000)
  // A summary on the answer replaces its count.
  const compacted = [
    message('u1', 'user', 'hi'),
    message('a1', 'assistant', 'ok', { usage: usage(90_000), compaction: summary('S', 300) })
  ]
  assert.deepEqual(chatContextTokens(compacted), { tokens: 300, estimated: true })
  assert.equal(compactAt(128_000, 95), 121_600)
})

test('the history after the latest summary is what the next reply sees', () => {
  const branch = [
    message('u1', 'user', 'one'),
    message('a1', 'assistant', 'two', { compaction: summary('first') }),
    message('u2', 'user', 'three'),
    message('a2', 'assistant', 'four', { compaction: summary('second') }),
    message('u3', 'user', 'five')
  ]
  const history = compactedHistory(branch)
  assert.equal(history.summary, 'second')
  assert.deepEqual(
    history.messages.map(item => item.id),
    ['u3']
  )
  assert.deepEqual(compactedHistory(branch.slice(0, 1)), { summary: null, messages: branch.slice(0, 1) })
})

test('a summary folds in the earlier one and cuts long tool results', async () => {
  const model = new MockLanguageModelV4({
    doGenerate: {
      content: [{ type: 'text', text: '  The user plans release 2.  ' }],
      finishReason: { unified: 'stop', raw: 'stop' },
      usage: {
        inputTokens: { total: 900, noCache: 900, cacheRead: undefined, cacheWrite: undefined },
        outputTokens: { total: 12, text: 12, reasoning: undefined }
      },
      warnings: []
    }
  })
  const agent = { model, contextWindow: 128_000 } as unknown as PreparedAgent
  const branch = [
    message('u1', 'user', 'old'),
    message('a1', 'assistant', 'old answer', { compaction: summary('Earlier: project WEB.') }),
    message('u2', 'user', 'Find my work items'),
    {
      id: 'a2',
      role: 'assistant',
      parts: [
        {
          type: 'tool-search_work_items',
          toolCallId: 'c1',
          state: 'output-available',
          input: { assignees: ['me'] },
          output: { items: 'y'.repeat(5000) }
        },
        { type: 'text', text: 'You have 3 items.' }
      ]
    } as AiChatMessage
  ]
  const compaction = await summarizeChat(agent, branch, { auto: true, instructions: 'keep the ids' })
  assert.equal(compaction.summary, 'The user plans release 2.')
  assert.equal(compaction.tokens, 12)
  assert.equal(compaction.auto, true)
  const prompt = JSON.stringify(model.doGenerateCalls[0].prompt)
  assert.ok(prompt.includes('Earlier: project WEB.'))
  assert.ok(prompt.includes('[tool search_work_items]'))
  assert.ok(prompt.includes('keep the ids'))
  // Messages before the earlier summary are not sent again, and the tool result is cut.
  assert.ok(!prompt.includes('old answer'))
  assert.ok(!prompt.includes('y'.repeat(2000)))
})

test('a long tool loop cuts old tool results once it reaches the compaction point', () => {
  const exchange = (id: string): ModelMessage[] => [
    { role: 'assistant', content: [{ type: 'tool-call', toolCallId: id, toolName: 'get', input: {} }] },
    {
      role: 'tool',
      content: [
        { type: 'tool-result', toolCallId: id, toolName: 'get', output: { type: 'text', value: 'z'.repeat(5000) } }
      ]
    }
  ]
  const messages = [
    { role: 'user', content: 'go' } as ModelMessage,
    ...exchange('1'),
    ...exchange('2'),
    ...exchange('3')
  ]
  assert.equal(trimToolResults(messages, 1000, 2000), undefined)
  const trimmed = trimToolResults(messages, 2000, 2000)!
  const sizes = trimmed.flatMap(item =>
    item.role === 'tool'
      ? item.content.map(part => (part.type === 'tool-result' ? JSON.stringify(part.output).length : 0))
      : []
  )
  // The oldest result is cut; the last two stay whole.
  assert.ok(sizes[0] < 2100 && sizes[1] > 5000 && sizes[2] > 5000)
})
