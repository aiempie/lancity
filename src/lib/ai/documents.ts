import type { AiChatMessage, AiDocumentVersion } from '@/types/ai/schema'

// Documents (Artifacts) of a chat. They are not stored apart: each version is the output of a `create_document` or
// `update_document` call on the branch, so versions follow the chat's message tree (edits and branches included).

export const CREATE_DOCUMENT_TOOL = 'create_document'
export const UPDATE_DOCUMENT_TOOL = 'update_document'
export const isDocumentPart = (part: { type: string }) =>
  part.type === `tool-${CREATE_DOCUMENT_TOOL}` || part.type === `tool-${UPDATE_DOCUMENT_TOOL}`

type DocumentPart = { type: string; state?: string; output?: unknown }
const isVersion = (output: unknown): output is AiDocumentVersion =>
  Boolean(output && typeof output === 'object' && 'documentId' in output && 'content' in output)

/** Every version of every document on the branch, oldest first, by document id in the order they were made. */
export function documentVersions(messages: AiChatMessage[]) {
  const documents = new Map<string, AiDocumentVersion[]>()
  for (const message of messages)
    for (const part of message.parts as DocumentPart[]) {
      if (!isDocumentPart(part) || part.state !== 'output-available' || !isVersion(part.output)) continue
      const versions = documents.get(part.output.documentId) ?? []
      versions.push(part.output)
      documents.set(part.output.documentId, versions)
    }
  return documents
}

/** The latest version of each document on the branch, the most recently changed first. */
export function latestDocuments(messages: AiChatMessage[]) {
  const order: string[] = []
  const latest = new Map<string, AiDocumentVersion>()
  for (const [id, versions] of documentVersions(messages)) {
    latest.set(id, versions.at(-1)!)
    order.push(id)
  }
  // Ids in `documentVersions` follow creation; sort by the last change instead.
  const changedAt = new Map<string, number>()
  messages.forEach((message, index) =>
    (message.parts as DocumentPart[]).forEach(part => {
      if (isDocumentPart(part) && isVersion(part.output)) changedAt.set(part.output.documentId, index)
    })
  )
  return order
    .map(id => latest.get(id)!)
    .sort((a, b) => (changedAt.get(b.documentId) ?? 0) - (changedAt.get(a.documentId) ?? 0))
}

/**
 * Apply small edits to a document: each `find` must appear exactly once in the text as it is when its edit runs.
 * The first edit that does not fit stops everything, so a document is never half changed.
 */
export function applyDocumentEdits(content: string, edits: { find: string; replace: string }[]) {
  let next = content
  for (const [index, edit] of edits.entries()) {
    const first = next.indexOf(edit.find)
    if (first < 0) return { ok: false as const, error: `Edit ${index + 1}: the text to find is not in the document.` }
    if (next.indexOf(edit.find, first + 1) >= 0)
      return {
        ok: false as const,
        error: `Edit ${index + 1}: the text to find appears more than once; include more of it.`
      }
    next = next.slice(0, first) + edit.replace + next.slice(first + edit.find.length)
  }
  return { ok: true as const, content: next }
}

/** A file name for downloading a version. */
export function documentFileName(document: Pick<AiDocumentVersion, 'title' | 'kind' | 'language'>) {
  const base =
    document.title
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/đ/gi, 'd')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase()
      .slice(0, 60) || 'document'
  const extensions: Record<string, string> = {
    typescript: 'ts',
    ts: 'ts',
    tsx: 'tsx',
    javascript: 'js',
    js: 'js',
    jsx: 'jsx',
    python: 'py',
    py: 'py',
    sql: 'sql',
    json: 'json',
    css: 'css',
    html: 'html',
    bash: 'sh',
    shell: 'sh',
    sh: 'sh',
    go: 'go',
    rust: 'rs',
    java: 'java',
    csharp: 'cs',
    php: 'php',
    ruby: 'rb',
    yaml: 'yaml',
    yml: 'yml'
  }
  const extension =
    document.kind === 'markdown'
      ? 'md'
      : document.kind === 'html'
        ? 'html'
        : document.kind === 'react'
          ? 'jsx'
          : (extensions[(document.language ?? '').toLowerCase()] ?? 'txt')
  return `${base}.${extension}`
}

/** What the document panel shows: one version, or a call still being written (`toolCallId`). */
export type DocumentSelection = { toolCallId: string } | { documentId: string; version?: number }
export type DocumentView = Omit<AiDocumentVersion, 'documentId' | 'version'> & {
  /** Null while a new document is written. */
  documentId: string | null
  version: number | null
  /** Version numbers of the document on the branch, oldest first. */
  versions: number[]
  /** The model is still writing this call; its text is partial. */
  writing: boolean
}

type CallPart = DocumentPart & { toolCallId?: string; input?: unknown }

/** The view of a selection on the branch `messages`, or null when it is not there (any more). */
export function documentView(messages: AiChatMessage[], selection: DocumentSelection): DocumentView | null {
  const all = documentVersions(messages)
  const shown = (documentId: string, version?: number): DocumentView | null => {
    const versions = all.get(documentId)
    if (!versions?.length) return null
    const picked = versions.find(item => item.version === version) ?? versions.at(-1)!
    return { ...picked, versions: versions.map(item => item.version), writing: false }
  }
  if ('documentId' in selection) return shown(selection.documentId, selection.version)
  const part = messages
    .flatMap(message => message.parts as CallPart[])
    .find(item => isDocumentPart(item) && item.toolCallId === selection.toolCallId)
  if (!part) return null
  if (isVersion(part.output)) return shown(part.output.documentId, part.output.version)
  const input = (part.input ?? {}) as Partial<{
    documentId: string
    title: string
    kind: AiDocumentVersion['kind']
    language: string
    content: string
  }>
  const writing = part.state === 'input-streaming' || part.state === 'input-available'
  if (part.type === `tool-${CREATE_DOCUMENT_TOOL}`) {
    if (!writing) return null
    return {
      documentId: null,
      version: null,
      versions: [],
      title: input.title ?? '',
      kind: input.kind ?? 'markdown',
      ...(input.language && { language: input.language }),
      content: input.content ?? '',
      writing
    }
  }
  // An update: the document as it is until the new version is there; a whole new text shows as it comes.
  const base = typeof input.documentId === 'string' ? shown(input.documentId) : null
  if (!base) return null
  if (!writing) return base
  return {
    ...base,
    title: input.title ?? base.title,
    content: typeof input.content === 'string' ? input.content : base.content,
    writing
  }
}

/** A Markdown code block for `code`, with a fence longer than any run of backticks in it. */
export function codeFence(code: string, language = '') {
  const longest = Math.max(0, ...[...code.matchAll(/`+/g)].map(match => match[0].length))
  const fence = '`'.repeat(Math.max(3, longest + 1))
  return `${fence}${language}\n${code}\n${fence}`
}
