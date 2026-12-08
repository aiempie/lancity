import { Extension, type KeyboardShortcutCommand } from '@tiptap/core'
// constants
import { CORE_EXTENSIONS } from '@/components/editor/constants/extension'

export const EnterKeyExtension = (onEnterKeyPress?: () => void, submitWith: 'enter' | 'mod-enter' = 'enter') =>
  Extension.create({
    name: CORE_EXTENSIONS.ENTER_KEY,
    // Lancity: ahead of HardBreak, which also binds Mod-Enter.
    priority: submitWith === 'mod-enter' ? 1000 : 100,

    addKeyboardShortcuts(this) {
      // Lancity: with `mod-enter`, Enter keeps its normal meaning and Ctrl/Cmd+Enter submits.
      if (submitWith === 'mod-enter') {
        const shortcuts: Record<string, KeyboardShortcutCommand> = {
          'Mod-Enter': () => {
            if (this.editor.storage.utility.activeDropbarExtensions.length) return false
            onEnterKeyPress?.()
            return true
          }
        }
        return shortcuts
      }
      return {
        Enter: () => {
          const { activeDropbarExtensions } = this.editor.storage.utility

          if (activeDropbarExtensions.length === 0) {
            onEnterKeyPress?.()
            return true
          }

          return false
        },
        'Shift-Enter': ({ editor }) =>
          editor.commands.first(({ commands }) => [
            () => commands.newlineInCode(),
            () => commands.splitListItem(CORE_EXTENSIONS.LIST_ITEM),
            () => commands.splitListItem(CORE_EXTENSIONS.TASK_ITEM),
            () => commands.createParagraphNear(),
            () => commands.liftEmptyBlock(),
            () => commands.splitBlock()
          ])
      }
    }
  })
