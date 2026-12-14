import type { Editor } from '@tiptap/core'

export type TAIMenuProps = {
  isOpen: boolean
  onClose: () => void
  /** Lancity: the editor the menu works on; its selection is the block whose AI handle was clicked. */
  editor: Editor
}

export type TAIHandler = {
  menu?: (props: TAIMenuProps) => React.ReactNode
}
