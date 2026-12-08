import type { TMentionSuggestion } from './mention'

export type TEmbedConfig = {
  issue?: TIssueEmbedConfig
  /** Lancity: the "Page" link block. */
  page?: TPageEmbedConfig
}

export type TReadOnlyEmbedConfig = TEmbedConfig

/** Lancity: a work item offered by the embed picker. `entity_identifier` is the work item id. */
export type TWorkItemEmbedSuggestion = TMentionSuggestion & {
  project_identifier?: string
  workspace_identifier?: string
}

export type TWorkItemEmbedSection = {
  key: string
  title?: string
  items: TWorkItemEmbedSuggestion[]
}

export type TIssueEmbedConfig = {
  widgetCallback: ({
    issueId,
    projectId,
    workspaceSlug
  }: {
    issueId: string
    projectId: string | undefined
    workspaceSlug: string | undefined
  }) => React.ReactNode
  /** Lancity: work items for the picker of the "Work item" slash command. Without it the command is hidden. */
  searchCallback?: (query: string) => Promise<TWorkItemEmbedSection[]>
}

/** Lancity: the "Page" link block. `entity_identifier` of a suggestion is the page id. */
export type TPageEmbedConfig = {
  widgetCallback: ({ pageId }: { pageId: string }) => React.ReactNode
  /** Pages for the picker of the "Page" slash command. Without it the command is hidden. */
  searchCallback?: (query: string) => Promise<TWorkItemEmbedSection[]>
  /** Create a sub page of the current page for the "Sub page" slash command; null when it failed. */
  createChild?: () => Promise<Pick<
    TWorkItemEmbedSuggestion,
    'entity_identifier' | 'project_identifier' | 'workspace_identifier'
  > | null>
}
