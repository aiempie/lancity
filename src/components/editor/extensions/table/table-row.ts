import { mergeAttributes, Node } from '@tiptap/core'
// constants
import { CORE_EXTENSIONS } from '@/components/editor/constants/extension'
// helpers
import { isValidCssColor } from '@/components/editor/helpers/common'

type TableRowOptions = {
  HTMLAttributes: Record<string, unknown>
}

export const TableRow = Node.create<TableRowOptions>({
  name: CORE_EXTENSIONS.TABLE_ROW,

  addOptions() {
    return {
      HTMLAttributes: {}
    }
  },

  addAttributes() {
    return {
      // Kept as `data-background`: a `background` attribute on a table element is an image URL to the browser, which
      // fetched `none` (or the colour) from the server. Older HTML with `background` still reads.
      background: {
        default: null,
        parseHTML: (element: HTMLElement) =>
          element.getAttribute('data-background') ?? element.getAttribute('background'),
        renderHTML: (attributes: Record<string, unknown>) =>
          isValidCssColor(attributes.background) ? { 'data-background': attributes.background } : {}
      },
      textColor: {
        default: null
      }
    }
  },

  content: '(tableCell | tableHeader)*',

  tableRole: 'row',

  parseHTML() {
    return [{ tag: 'tr' }]
  },

  renderHTML({ node, HTMLAttributes }) {
    const { background, textColor } = node.attrs
    let style = ''
    if (isValidCssColor(background)) {
      style = `background-color: ${background}`
      if (isValidCssColor(textColor)) style += `; color: ${textColor}`
    }

    const attributes = mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, { style })

    return ['tr', attributes, 0]
  }
})
