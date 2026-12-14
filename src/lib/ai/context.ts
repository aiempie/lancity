import type { AiChatMessage } from '@/types/ai/schema'

/** A rough token count for text the provider has not counted: about 4 characters per token. */
export const estimateTokens = (text: string) => Math.ceil(text.length / 4)

/**
 * The context the next reply on `messages` starts from, in tokens. It is the last reply's own count (its last model
 * call's input and output), or after a compaction the size of the summary, plus an estimate for the messages after
 * it. Without either, the whole branch is estimated. The system prompt and tool definitions are only in the provider's
 * count.
 */
export function chatContextTokens(messages: AiChatMessage[]): { tokens: number; estimated: boolean } {
  let after = 0
  for (let index = messages.length - 1; index >= 0; index--) {
    const message = messages[index]
    const { compaction, usage } = message.metadata ?? {}
    if (compaction) return { tokens: compaction.tokens + after, estimated: true }
    if (message.role === 'assistant' && usage) return { tokens: usage.contextTokens + after, estimated: after > 0 }
    after += estimateTokens(JSON.stringify(message.parts))
  }
  return { tokens: after, estimated: true }
}

/** The token count at which a chat compacts: `percent` of the context window. */
export const compactAt = (contextWindow: number, percent: number) => Math.floor((contextWindow * percent) / 100)
