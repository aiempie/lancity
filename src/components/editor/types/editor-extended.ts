export type IEditorExtensionOptions = unknown

import type { TEmbedConfig } from './issue-embed'

/** Lancity: `embedHandler` renders and picks work item embeds in the document editor. */
export type IEditorPropsExtended = {
  embedHandler?: TEmbedConfig
}

export type ICollaborativeDocumentEditorPropsExtended = unknown

/** Lancity: `ai` opens the AI menu (`/` command, see `aiSlashCommand`). */
export type TExtendedEditorCommands = 'ai'

export type TExtendedCommandExtraProps = unknown

export type TExtendedEditorRefApi = unknown
