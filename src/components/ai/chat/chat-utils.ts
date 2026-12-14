import type { PromptCommand } from '@/components/ai/chat/prompt-input'
import type { AiChatFile, AiChatMessage, AiMemberOptions } from '@/types/ai/schema'

/** The first message of a chat just created on the new chat page, sent once the chat page opens. */
const pendingKey = (chatId: number) => `lancity.ai.chat.pending.${chatId}`
type PendingMessage = { text: string; files: AiChatFile[] }
export const savePending = (chatId: number, message: PendingMessage) =>
  sessionStorage.setItem(pendingKey(chatId), JSON.stringify(message))
/** The pending first message, once: it is removed as it is read. */
export function readPending(chatId: number): PendingMessage | null {
  const raw = sessionStorage.getItem(pendingKey(chatId))
  if (!raw) return null
  sessionStorage.removeItem(pendingKey(chatId))
  try {
    const parsed = JSON.parse(raw) as Partial<PendingMessage>
    return { text: String(parsed.text ?? ''), files: Array.isArray(parsed.files) ? parsed.files : [] }
  } catch {
    return null
  }
}

/** The agent's skills as `/` commands; the member types the request after the name and sends it as a message. */
export const skillPromptCommands = (skills: AiMemberOptions['agents'][number]['skills']): PromptCommand[] =>
  skills.map(skill => ({ name: skill.command, description: skill.description || skill.name, takesArgs: true }))

/** The value of an agent and model choice in the model menu. */
export const pickValue = (agentId: number, modelId: number) => `${agentId}:${modelId}`

export const textOf = (message: AiChatMessage) =>
  message.parts.map(part => (part.type === 'text' ? part.text : '')).join('')

/** The fields of a tool part the chat reads, for typed (`tool-<name>`) and dynamic (MCP) tools alike. */
export type ToolPartView = {
  type: string
  toolName?: string
  toolCallId?: string
  state?: string
  input?: unknown
  output?: unknown
  errorText?: string
  approval?: { id: string; approved?: boolean; reason?: string; isAutomatic?: boolean }
  /** The tool's title (MCP tools: the tool and its server). */
  title?: string
}

export const isToolPart = (part: { type: string }) => part.type === 'dynamic-tool' || part.type.startsWith('tool-')

export const json = (value: unknown) => {
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}
