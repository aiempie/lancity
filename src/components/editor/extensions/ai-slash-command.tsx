import type { Editor } from '@tiptap/core'
import { translateEditor } from '@/components/editor/i18n'
import { AiStarFourOutline } from '@/components/editor/icons'
import type { TSlashCommandAdditionalOption } from '@/components/editor/extensions/slash-commands/root'

/** Lancity: DOM event on the editor element that opens its AI menu (`AIFeaturesMenu`) at the element in `detail`. */
export const AI_MENU_EVENT = 'lancity:open-ai-menu'

/** Lancity: open the editor's AI menu below the block where the cursor is. */
export function openAiMenu(editor: Editor) {
  const { node } = editor.view.domAtPos(editor.state.selection.from)
  const anchor = node instanceof Element ? node : node.parentElement
  // After the click or key that picked the command, so the menu's own outside-click and key handlers do not close it.
  if (anchor)
    setTimeout(() => editor.view.dom.dispatchEvent(new CustomEvent<Element>(AI_MENU_EVENT, { detail: anchor })), 0)
}

/** Lancity: "/AI": removes the typed command and opens the AI menu at the cursor. Only added when AI is on. */
export const aiSlashCommand = (): TSlashCommandAdditionalOption => ({
  commandKey: 'ai',
  key: 'ai',
  // Read when the menu opens: the extension is built before the editor registers its translations.
  get title() {
    return translateEditor('slashCommands.ai.title')
  },
  get description() {
    return translateEditor('slashCommands.ai.description')
  },
  searchTerms: ['ai', 'write', 'gpt', 'viết', 'trí tuệ'],
  icon: <AiStarFourOutline className='size-3.5' />,
  command: ({ editor, range }) => {
    editor.chain().focus().deleteRange(range).run()
    openAiMenu(editor)
  },
  section: 'general',
  pushAfter: 'text'
})
