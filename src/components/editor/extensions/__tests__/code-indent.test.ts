import { Editor } from '@tiptap/core'
import Document from '@tiptap/extension-document'
import Text from '@tiptap/extension-text'
import { TextSelection } from '@tiptap/pm/state'
import { afterEach, describe, expect, it } from 'vitest'
import { CodeBlock } from '../code/code-block'
import { CODE_INDENT, indentCodeBlock, newlineKeepingIndent, outdentCodeBlock } from '../code/code-indent'

let editor: Editor
/** Code block holding `text`; `from` and `to` are offsets inside the text. */
const setup = (text: string, from: number, to = from) => {
  editor?.destroy()
  editor = new Editor({
    element: document.createElement('div'),
    extensions: [Document.extend({ content: 'codeBlock+' }), Text, CodeBlock],
    content: { type: 'doc', content: [{ type: 'codeBlock', content: [{ type: 'text', text }] }] }
  })
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 1 + from, 1 + to)))
}
const type = () => editor.schema.nodes.codeBlock
const text = () => editor.state.doc.textContent
const selected = () => {
  const { from, to } = editor.state.selection
  return [from - 1, to - 1]
}

afterEach(() => editor?.destroy())

describe('code block indentation', () => {
  it('Tab inserts one indent at the cursor', () => {
    setup('ab', 1)
    expect(indentCodeBlock(editor, type())).toBe(true)
    expect(text()).toBe(`a${CODE_INDENT}b`)
  })

  it('Tab indents every selected line and keeps the selection', () => {
    setup('a\nb\nc', 0, 3)
    indentCodeBlock(editor, type())
    expect(text()).toBe('  a\n  b\nc')
    expect(selected()).toEqual([0, 7])
  })

  it('does not indent a line the selection only touches at its start', () => {
    setup('a\nb', 0, 2)
    indentCodeBlock(editor, type())
    expect(text()).toBe('  a\nb')
  })

  it('Shift-Tab removes one indent from each selected line', () => {
    setup('    a\n  b\nc', 0, 11)
    outdentCodeBlock(editor, type())
    expect(text()).toBe('  a\nb\nc')
  })

  it('Shift-Tab removes one tab, or only the spaces that exist', () => {
    setup('\ta\n b', 0, 5)
    outdentCodeBlock(editor, type())
    expect(text()).toBe('a\nb')
  })

  it('Shift-Tab with the cursor outdents its line and still handles the key', () => {
    setup('  ab', 3)
    expect(outdentCodeBlock(editor, type())).toBe(true)
    expect(text()).toBe('ab')
    expect(selected()).toEqual([1, 1])
    expect(outdentCodeBlock(editor, type())).toBe(true)
    expect(text()).toBe('ab')
  })

  it('Enter keeps the indentation before the cursor', () => {
    setup('  foo', 5)
    newlineKeepingIndent(editor, type())
    expect(text()).toBe('  foo\n  ')
  })

  it('Enter inside the indent adds only the whitespace before the cursor', () => {
    setup('    x', 2)
    newlineKeepingIndent(editor, type())
    expect(text()).toBe('  \n    x')
  })

  it('does nothing outside a code block', () => {
    setup('a', 0)
    expect(indentCodeBlock(editor, editor.schema.nodes.doc)).toBe(false)
  })
})
