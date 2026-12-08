import { mergeAttributes, Node } from '@tiptap/core'
// constants
import { CORE_EXTENSIONS } from '@/components/editor/constants/extension'

/**
 * Lancity: the "Page" link block, a page of the same project shown as one line (like the work item embed). The
 * attributes match `issue-embed-component` so the server codec and sanitizer treat both the same way.
 */
export const PageEmbedExtensionConfig = Node.create({
  name: CORE_EXTENSIONS.PAGE_EMBED,
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      entity_identifier: { default: undefined },
      project_identifier: { default: undefined },
      workspace_identifier: { default: undefined },
      id: { default: undefined },
      entity_name: { default: undefined }
    }
  },

  parseHTML() {
    return [{ tag: 'page-embed-component' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['page-embed-component', mergeAttributes(HTMLAttributes)]
  }
})
