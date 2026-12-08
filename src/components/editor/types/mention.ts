// types
import type { TSearchEntities } from '@/types/editor/schema'

export type TMentionSuggestion = {
  entity_identifier: string
  entity_name: TSearchEntities
  icon: React.ReactNode
  id: string
  subTitle?: string
  title: string
}

export type TMentionSection = {
  key: string
  title?: string
  items: TMentionSuggestion[]
}

export type TCallbackMentionComponentProps = Pick<TMentionSuggestion, 'entity_identifier' | 'entity_name'>

export type TMentionHandler = {
  /** Lancity: `entity_name` tells a user mention from a page mention, whose ids may be equal. */
  getMentionedEntityDetails?: (
    entity_identifier: string,
    entity_name?: TSearchEntities | null
  ) => { display_name: string } | undefined
  renderComponent: (props: TCallbackMentionComponentProps) => React.ReactNode
  searchCallback?: (query: string) => Promise<TMentionSection[]>
}
