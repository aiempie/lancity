import { createIdGenerator, tool, type ToolSet } from 'ai'
import MarkdownIt from 'markdown-it'
import {
  applyDocumentEdits,
  CREATE_DOCUMENT_TOOL,
  isDocumentPart,
  latestDocuments,
  UPDATE_DOCUMENT_TOOL
} from '@/lib/ai/documents'
import { createPage } from '@/server/page/service'
import {
  aiCreateDocumentSchema,
  aiUpdateDocumentSchema,
  type AiChatMessage,
  type AiDocumentPageInput,
  type AiDocumentVersion
} from '@/types/ai/schema'
import type { Actor } from '@/types/auth/schema'
import type { LancityDb } from '@/types/database/schema'

/** Characters of document text the system prompt carries; older documents past it are only named. */
const PROMPT_DOCUMENTS_MAX = 100_000
/** What the model gets back from a document call, and what stands for the text in earlier calls. */
const IN_PROMPT = 'The current version is in the system prompt.'

const newDocumentId = createIdGenerator({ prefix: 'doc', size: 10 })

const savedOutput = (version: AiDocumentVersion) => ({
  type: 'json' as const,
  value: { documentId: version.documentId, version: version.version, title: version.title, saved: true }
})

/**
 * The document tools of one reply. The latest version of each document on the branch is the starting point, and
 * every call of the reply updates it, so a document made in one step can be changed in the next. The model gets back
 * only the id and version: the text is in the system prompt (see `documentsPrompt`).
 */
export function documentTools(messages: AiChatMessage[]): ToolSet {
  const current = new Map(latestDocuments(messages).map(version => [version.documentId, version]))
  return {
    [CREATE_DOCUMENT_TOOL]: tool({
      description:
        'Write a document in a panel beside the chat, where the user can read, copy, download or save it as a page, and run HTML and React. Use it for substantial content the user will keep or change: reports, articles, plans, emails or letters longer than about 20 lines, code files, HTML pages, React components. Keep short answers, explanations and small code snippets in the reply. After it, write only a short note in the reply; do not repeat the document.',
      inputSchema: aiCreateDocumentSchema,
      execute: async input => {
        const version: AiDocumentVersion = {
          documentId: newDocumentId(),
          version: 1,
          title: input.title,
          kind: input.kind,
          ...(input.language && { language: input.language }),
          content: input.content
        }
        current.set(version.documentId, version)
        return version
      },
      toModelOutput: ({ output }) => savedOutput(output)
    }),
    [UPDATE_DOCUMENT_TOOL]: tool({
      description:
        'Change a document of this chat; it keeps the earlier versions. Use edits for changes to parts of it, and the whole content only when most of it changes. Never create a new document to change an existing one.',
      inputSchema: aiUpdateDocumentSchema,
      execute: async input => {
        const latest = current.get(input.documentId)
        if (!latest) return { error: `No document with id ${input.documentId} in this chat.` }
        let content = input.content ?? latest.content
        if (input.edits) {
          const edited = applyDocumentEdits(latest.content, input.edits)
          if (!edited.ok) return { error: `${edited.error} Nothing was changed.` }
          content = edited.content
        }
        const version: AiDocumentVersion = {
          ...latest,
          version: latest.version + 1,
          title: input.title ?? latest.title,
          content
        }
        current.set(version.documentId, version)
        return version
      },
      toModelOutput: ({ output }) =>
        'error' in output ? { type: 'error-text', value: output.error } : savedOutput(output)
    })
  }
}

/**
 * Earlier document calls without their text: the system prompt has the current version of each document, so the
 * history does not carry every version again.
 */
export function withoutDocumentText(message: AiChatMessage): AiChatMessage {
  if (message.role !== 'assistant' || !message.parts.some(isDocumentPart)) return message
  return {
    ...message,
    parts: message.parts.map(part => {
      if (!isDocumentPart(part)) return part
      const input = (part as { input?: Record<string, unknown> }).input
      if (!input || typeof input !== 'object') return part
      return {
        ...part,
        input: {
          ...input,
          ...('content' in input && { content: IN_PROMPT }),
          ...('edits' in input && { edits: [{ find: '…', replace: IN_PROMPT }] })
        }
      }
    }) as AiChatMessage['parts']
  }
}

/** The system prompt part with the current version of each document on the branch, newest first. */
export function documentsPrompt(messages: AiChatMessage[]) {
  const documents = latestDocuments(messages)
  if (!documents.length) return ''
  let room = PROMPT_DOCUMENTS_MAX
  const blocks = documents.map(document => {
    const head = `<document id="${document.documentId}" title="${document.title.replaceAll('"', "'")}" kind="${document.kind}"${document.language ? ` language="${document.language}"` : ''} version="${document.version}">`
    if (document.content.length > room) return `${head}\n(text left out: too long to include)\n</document>`
    room -= document.content.length
    return `${head}\n${document.content}\n</document>`
  })
  return [
    'Documents of this chat, the current version of each (change them with update_document; the edits must match this text exactly):',
    ...blocks
  ].join('\n\n')
}

/**
 * Save a Markdown document as a private page of a project the member may write pages in, and return the page id. The
 * Markdown becomes HTML without raw HTML of its own; the page service cleans it like any other page body.
 */
export async function saveDocumentAsPage(db: LancityDb, actor: Actor, input: AiDocumentPageInput) {
  const html = new MarkdownIt({ html: false, linkify: true }).render(input.markdown)
  const page = await createPage(db, actor, input.workspaceSlug, input.projectId, {
    name: input.title,
    access: 1,
    descriptionHtml: html || '<p></p>'
  })
  return page.id
}
