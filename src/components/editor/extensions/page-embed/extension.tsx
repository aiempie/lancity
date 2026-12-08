import type { Editor, Range } from '@tiptap/core'
import { PluginKey } from '@tiptap/pm/state'
import { NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react'
import type { NodeViewProps } from '@tiptap/react'
import { Suggestion, type SuggestionOptions } from '@tiptap/suggestion'
import { CORE_EXTENSIONS } from '@/components/editor/constants/extension'
import { renderMentionsDropdown } from '@/components/editor/extensions/mentions/utils'
import type { TMentionHandler, TPageEmbedConfig, TWorkItemEmbedSuggestion } from '@/components/editor/types'
import { PageEmbedExtensionConfig } from './extension-config'

declare module '@tiptap/core' {
  interface Storage {
    [CORE_EXTENSIONS.PAGE_EMBED]: { pickerOpen: boolean }
  }
}

/** The text the picker of the "Page" slash command searches after; typing it alone does nothing. */
export const PAGE_EMBED_PICKER_CHAR = '[['
const pickerKey = new PluginKey('page-embed-picker')

type PageEmbedAttributes = {
  id?: string
  entity_identifier?: string
  project_identifier?: string
  workspace_identifier?: string
  entity_name?: string
}

/** Lancity: the "Page" link block with its picker, built like `WorkItemEmbedExtension`. */
export function PageEmbedExtension(props: Pick<TPageEmbedConfig, 'widgetCallback' | 'searchCallback'>) {
  return PageEmbedExtensionConfig.extend({
    addStorage() {
      return { pickerOpen: false }
    },

    addProseMirrorPlugins() {
      const { searchCallback } = props
      if (!searchCallback) return []
      const storage = this.storage
      const render = renderMentionsDropdown({
        searchCallback: searchCallback as TMentionHandler['searchCallback'],
        extensionKey: CORE_EXTENSIONS.PAGE_EMBED
      })
      return [
        Suggestion<TWorkItemEmbedSuggestion, TWorkItemEmbedSuggestion>({
          editor: this.editor,
          pluginKey: pickerKey,
          char: PAGE_EMBED_PICKER_CHAR,
          allowSpaces: true,
          // Only the slash command opens the picker; the work item picker uses the same characters.
          allow: () => storage.pickerOpen,
          items: () => [],
          command: ({ editor, range, props: item }) => {
            storage.pickerOpen = false
            const attrs: PageEmbedAttributes = {
              id: crypto.randomUUID(),
              entity_identifier: item.entity_identifier,
              project_identifier: item.project_identifier,
              workspace_identifier: item.workspace_identifier,
              entity_name: 'page'
            }
            editor.chain().focus().deleteRange(range).insertContent({ type: CORE_EXTENSIONS.PAGE_EMBED, attrs }).run()
          },
          render: () => {
            const dropdown = render?.() as ReturnType<NonNullable<SuggestionOptions['render']>>
            return {
              ...dropdown,
              onExit: exitProps => {
                storage.pickerOpen = false
                dropdown.onExit?.(exitProps)
              }
            }
          }
        })
      ]
    },

    addNodeView() {
      return ReactNodeViewRenderer((nodeProps: NodeViewProps) => {
        const attrs = nodeProps.node.attrs as PageEmbedAttributes
        return (
          <NodeViewWrapper key={attrs.id}>
            {props.widgetCallback({ pageId: attrs.entity_identifier ?? '' })}
          </NodeViewWrapper>
        )
      })
    }
  })
}

/** Open the page picker in place of the slash command text. */
export function openPageEmbedPicker(editor: Editor, range: Range) {
  editor.storage[CORE_EXTENSIONS.PAGE_EMBED].pickerOpen = true
  editor.chain().focus().deleteRange(range).insertContent(PAGE_EMBED_PICKER_CHAR).run()
}

/**
 * "Sub page": replace the command text with the block of a new sub page. The page is created on the server first;
 * the block goes where the command was typed, unless the editor closed meanwhile.
 */
export function insertSubPage(editor: Editor, range: Range, create: NonNullable<TPageEmbedConfig['createChild']>) {
  editor.chain().focus().deleteRange(range).run()
  const position = editor.state.selection.from
  void create().then(child => {
    if (!child || editor.isDestroyed) return
    const attrs: PageEmbedAttributes = { id: crypto.randomUUID(), ...child, entity_name: 'page' }
    editor
      .chain()
      .focus()
      .insertContentAt(Math.min(position, editor.state.doc.content.size), { type: CORE_EXTENSIONS.PAGE_EMBED, attrs })
      .run()
  })
}
