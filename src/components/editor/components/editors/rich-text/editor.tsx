import { forwardRef, useCallback } from 'react'
// components
import { EditorWrapper } from '@/components/editor/components/editors'
import { BlockMenu, EditorBubbleMenu } from '@/components/editor/components/menus'
import { AIFeaturesMenu } from '@/components/editor/components/menus/ai-menu'
// extensions
import { SideMenuExtension } from '@/components/editor/extensions'
// editor imports
import { RichTextEditorAdditionalExtensions } from '@/components/editor/extensions/rich-text-extensions'
// types
import type { EditorRefApi, IRichTextEditorProps } from '@/components/editor/types'

function RichTextEditor(props: IRichTextEditorProps) {
  const {
    aiEnabled: aiRequested = false,
    aiHandler,
    bubbleMenuEnabled = true,
    disabledExtensions,
    dragDropEnabled,
    extensions: externalExtensions = [],
    fileHandler,
    flaggedExtensions,
    extendedEditorProps,
    workItemIdentifier
  } = props
  // Lancity: AI needs a menu to open; editable editors only.
  const aiEnabled = aiRequested && Boolean(aiHandler?.menu) && props.editable !== false

  const getExtensions = useCallback(() => {
    const extensions = [
      ...externalExtensions,
      SideMenuExtension({
        aiEnabled,
        dragDropEnabled: !!dragDropEnabled
      }),
      ...RichTextEditorAdditionalExtensions({
        aiEnabled,
        disabledExtensions,
        fileHandler,
        flaggedExtensions,
        extendedEditorProps
      })
    ]

    return extensions
  }, [
    aiEnabled,
    dragDropEnabled,
    disabledExtensions,
    externalExtensions,
    fileHandler,
    flaggedExtensions,
    extendedEditorProps
  ])

  return (
    <EditorWrapper {...props} extensions={getExtensions()}>
      {editor => (
        <>
          {editor && bubbleMenuEnabled && (
            <EditorBubbleMenu
              disabledExtensions={disabledExtensions}
              editor={editor}
              extendedEditorProps={extendedEditorProps}
              flaggedExtensions={flaggedExtensions}
            />
          )}
          <BlockMenu
            editor={editor}
            flaggedExtensions={flaggedExtensions}
            disabledExtensions={disabledExtensions}
            workItemIdentifier={workItemIdentifier}
          />
          {editor && aiEnabled && aiHandler?.menu && <AIFeaturesMenu editor={editor} menu={aiHandler.menu} />}
        </>
      )}
    </EditorWrapper>
  )
}

const RichTextEditorWithRef = forwardRef(function RichTextEditorWithRef(
  props: IRichTextEditorProps,
  ref: React.ForwardedRef<EditorRefApi>
) {
  return <RichTextEditor {...props} forwardedRef={ref as React.MutableRefObject<EditorRefApi | null>} />
})

RichTextEditorWithRef.displayName = 'RichTextEditorWithRef'

export { RichTextEditorWithRef }
