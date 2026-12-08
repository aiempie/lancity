import type { Editor } from '@tiptap/core'
import type { NodeType } from '@tiptap/pm/model'
import { TextSelection, type Transaction } from '@tiptap/pm/state'

/** One level of indentation inside a code block. */
export const CODE_INDENT = '  '

/** The code block that holds the whole selection, or null. */
function selectedCodeBlock(editor: Editor, type: NodeType) {
  const { $from, $to } = editor.state.selection
  if ($from.parent.type !== type || !$from.sameParent($to)) return null
  return { text: $from.parent.textContent, start: $from.start(), from: $from.parentOffset, to: $to.parentOffset }
}

/** Offsets of the first character of every line the selection touches. */
function touchedLineStarts(text: string, from: number, to: number) {
  const starts: number[] = []
  let lineStart = text.lastIndexOf('\n', from - 1) + 1
  // A selection that ends at the very start of a line does not include that line.
  const last = to > from && text[to - 1] === '\n' ? to - 1 : to
  while (lineStart <= last) {
    starts.push(lineStart)
    const next = text.indexOf('\n', lineStart)
    if (next === -1) break
    lineStart = next + 1
  }
  return starts
}

/**
 * Tab in a code block. Without a selection it inserts one indent at the cursor. With a selection it indents every
 * line the selection touches and keeps the selection. Returns false outside a code block.
 */
export function indentCodeBlock(editor: Editor, type: NodeType): boolean {
  const block = selectedCodeBlock(editor, type)
  if (!block) return false
  const { state } = editor
  const { text, start, from, to } = block

  if (from === to) {
    editor.view.dispatch(state.tr.insertText(CODE_INDENT, start + from))
    return true
  }

  const tr = state.tr
  const starts = touchedLineStarts(text, from, to)
  for (const lineStart of [...starts].reverse()) tr.insertText(CODE_INDENT, start + lineStart)
  // Keep the first line's new indent inside the selection and the end after the last indent.
  const anchor = tr.mapping.map(state.selection.anchor, state.selection.anchor <= state.selection.head ? -1 : 1)
  const head = tr.mapping.map(state.selection.head, state.selection.head < state.selection.anchor ? -1 : 1)
  tr.setSelection(TextSelection.create(tr.doc, anchor, head))
  editor.view.dispatch(tr)
  return true
}

/** Leading whitespace to remove from a line: one indent, one tab, or the spaces that are there. */
function removableIndent(text: string, lineStart: number) {
  if (text[lineStart] === '\t') return 1
  let count = 0
  while (count < CODE_INDENT.length && text[lineStart + count] === ' ') count++
  return count
}

/**
 * Shift-Tab in a code block: removes one indent from every line the selection (or the cursor) touches.
 * Returns true inside a code block even when there is nothing to remove, so focus stays in the editor.
 */
export function outdentCodeBlock(editor: Editor, type: NodeType): boolean {
  const block = selectedCodeBlock(editor, type)
  if (!block) return false
  const { text, start, from, to } = block
  const tr = editor.state.tr
  for (const lineStart of [...touchedLineStarts(text, from, to)].reverse()) {
    const length = removableIndent(text, lineStart)
    if (length) tr.delete(start + lineStart, start + lineStart + length)
  }
  if (tr.docChanged) editor.view.dispatch(tr)
  return true
}

/** Enter in a code block: starts the new line with the indentation of the current line. */
export function newlineKeepingIndent(editor: Editor, type: NodeType): boolean {
  const block = selectedCodeBlock(editor, type)
  if (!block) return false
  const { text, start, from, to } = block
  const lineStart = text.lastIndexOf('\n', from - 1) + 1
  // Only the whitespace before the cursor counts, so Enter inside the indent does not add more.
  const indent = /^[ \t]*/.exec(text.slice(lineStart, from))?.[0] ?? ''
  const tr: Transaction = editor.state.tr.insertText(`\n${indent}`, start + from, start + to)
  editor.view.dispatch(tr)
  return true
}
