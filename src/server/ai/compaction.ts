import { generateText, mapToolResults, type ModelMessage } from 'ai'
import { estimateTokens } from '@/lib/ai/context'
import type { PreparedAgent } from '@/server/ai/member'
import { ServiceError } from '@/server/common/errors'
import type { AiChatCompaction, AiChatMessage } from '@/types/ai/schema'

/** Characters kept of each tool input and output in the transcript the summary is written from. */
const TOOL_INPUT_CHARS = 500
const TOOL_OUTPUT_CHARS = 1500
/** Share of the context window the transcript may take; the rest is for the prompt and the summary. */
const TRANSCRIPT_SHARE = 0.6
/** Tool results of older exchanges are cut to this many characters when a reply grows past the compaction point. */
const OLD_TOOL_RESULT_CHARS = 2000

const SUMMARY_SYSTEM = [
  'You compact the history of a chat between a user and an AI assistant in Lancity, a project management app.',
  'Write a summary the assistant can continue the chat from without the original messages. Keep:',
  "- the user's goals, questions and preferences, and what is still open or pending;",
  '- decisions and conclusions;',
  '- facts found with tools: names and ids of projects, work items (with their identifiers such as WEB-12), pages, members and other records, with the values that matter;',
  '- actions taken and their results, including changes to data and approvals the user declined.',
  'Drop greetings, repetition and tool details that no longer matter. Do not invent anything.',
  'Write in the language the user writes in, as Markdown, in at most about 1500 words.'
].join('\n')

const clip = (text: string, limit: number) => (text.length > limit ? `${text.slice(0, limit)}…[cut]` : text)
const json = (value: unknown) => {
  try {
    return JSON.stringify(value) ?? ''
  } catch {
    return String(value)
  }
}

/** The fields of a message part the transcript reads: text, or a typed or dynamic (MCP) tool call. */
type PartView = {
  type: string
  text?: string
  filename?: string
  toolName?: string
  state?: string
  input?: unknown
  output?: unknown
  errorText?: string
  approval?: { approved?: boolean }
}

/** One message as plain text: its text and, for tool calls, their name, input and (cut) result. */
function messageText(message: AiChatMessage) {
  const lines: string[] = []
  for (const part of message.parts as PartView[]) {
    if (part.type === 'text') lines.push(part.text ?? '')
    else if (part.type === 'file') lines.push(`[file ${part.filename ?? ''}]`)
    else if (part.type === 'dynamic-tool' || part.type.startsWith('tool-')) {
      const name = part.toolName ?? part.type.slice('tool-'.length)
      const result =
        part.state === 'output-available'
          ? clip(json(part.output), TOOL_OUTPUT_CHARS)
          : part.state === 'output-error'
            ? `error: ${clip(part.errorText ?? '', TOOL_OUTPUT_CHARS)}`
            : part.approval?.approved === false || part.state === 'output-denied'
              ? 'declined by the user'
              : 'no result'
      lines.push(`[tool ${name}] input: ${clip(json(part.input), TOOL_INPUT_CHARS)}\nresult: ${result}`)
    }
  }
  return lines.join('\n').trim()
}

/** The latest summary on the branch, and the messages after it (all of them when there is none). */
export function compactedHistory(messages: AiChatMessage[]) {
  const index = messages.findLastIndex(message => message.metadata?.compaction)
  return index < 0
    ? { summary: null, messages }
    : { summary: messages[index].metadata!.compaction!.summary, messages: messages.slice(index + 1) }
}

/** The system prompt part that stands for the compacted history. */
export const summaryInstructions = (summary: string) =>
  `The earlier part of this chat was compacted. Summary of it:\n\n${summary}`

/**
 * Write a summary of the branch `messages`, folding in an earlier summary on it, with the chat's agent and model (the
 * call is metered like any other). The transcript keeps the newest part when the branch is longer than the model can
 * take. `instructions` is what the member asked the summary to keep.
 */
export async function summarizeChat(
  agent: PreparedAgent,
  messages: AiChatMessage[],
  options: { auto: boolean; instructions?: string }
): Promise<AiChatCompaction> {
  const { summary: previous, messages: rest } = compactedHistory(messages)
  let transcript = rest
    .map(message => {
      const text = messageText(message)
      return text && `## ${message.role === 'user' ? 'User' : 'Assistant'}\n${text}`
    })
    .filter(Boolean)
    .join('\n\n')
  const limit = Math.floor(agent.contextWindow * TRANSCRIPT_SHARE) * 4
  if (transcript.length > limit) transcript = `[…older messages left out…]\n${transcript.slice(-limit)}`
  const prompt = [
    previous && `Summary of the chat before the messages below:\n\n${previous}`,
    `Messages:\n\n${transcript}`,
    options.instructions && `The user asks the summary to focus on: ${options.instructions}`,
    'Write the updated summary of the whole chat now.'
  ]
    .filter(Boolean)
    .join('\n\n---\n\n')
  const result = await generateText({
    model: agent.model,
    system: SUMMARY_SYSTEM,
    prompt,
    temperature: agent.temperature,
    maxOutputTokens: agent.maxOutputTokens
  })
  const summary = result.text.trim()
  if (!summary) throw new ServiceError(502, 'AI_REQUEST_FAILED', 'The model returned no summary')
  return {
    summary,
    tokens: result.usage.outputTokenDetails.textTokens ?? estimateTokens(summary),
    auto: options.auto,
    createdAt: new Date().toISOString()
  }
}

/**
 * Within one reply: once a model call has reached `limit` tokens, cut the results of all but the last two tool
 * exchanges, so a long tool loop keeps fitting. Returns undefined while there is room.
 */
export function trimToolResults(messages: ModelMessage[], lastTokens: number | undefined, limit: number) {
  if ((lastTokens ?? 0) < limit) return undefined
  return mapToolResults(messages, ({ output, exchangesFromEnd }) => {
    if (exchangesFromEnd < 2) return
    const text = output.type === 'text' || output.type === 'error-text' ? output.value : json(output)
    if (text.length <= OLD_TOOL_RESULT_CHARS) return
    return { type: 'text', value: `${text.slice(0, OLD_TOOL_RESULT_CHARS)}\n…[cut to save context]` }
  })
}
