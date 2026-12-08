import { useEditorTranslations } from '@/components/editor/i18n'
import { NodeViewWrapper, NodeViewContent, type NodeViewProps } from '@tiptap/react'
import { CopyOutline, TickOutline } from '@/components/editor/icons'
import { useState } from 'react'
import { CodeLanguageSelect } from './code-language-select'
// ui
import { IconButton } from '@/components/editor/propel/components/icon-button'
// types
import type { TCodeBlockAttributes } from './types'
import { ECodeBlockAttributeNames } from './types'

type Props = Pick<NodeViewProps, 'node' | 'editor' | 'updateAttributes'>

export function CodeBlockComponent({ node, editor, updateAttributes }: Props) {
  const t = useEditorTranslations()
  const [copied, setCopied] = useState(false)
  // derived values
  const attrs = node.attrs as TCodeBlockAttributes

  const copyToClipboard = async (e: React.MouseEvent<HTMLButtonElement, MouseEvent>) => {
    try {
      await navigator.clipboard.writeText(node.textContent)
      setCopied(true)
      setTimeout(() => setCopied(false), 1000)
    } catch {
      setCopied(false)
    }
    e.preventDefault()
    e.stopPropagation()
  }

  return (
    <NodeViewWrapper key={attrs[ECodeBlockAttributeNames.ID]} className='code-block group/code relative isolate'>
      <div contentEditable={false} className='absolute top-2 right-2 z-10 flex items-center gap-1'>
        {editor.isEditable && (
          <CodeLanguageSelect
            language={attrs[ECodeBlockAttributeNames.LANGUAGE]}
            onChange={language => updateAttributes({ [ECodeBlockAttributeNames.LANGUAGE]: language })}
          />
        )}
        <div className='pointer-events-none opacity-0 transition-opacity group-focus-within/code:pointer-events-auto group-focus-within/code:opacity-100 group-hover/code:pointer-events-auto group-hover/code:opacity-100'>
          <IconButton
            aria-label={copied ? t('code.copied') : t('code.copy')}
            variant='secondary'
            size='lg'
            icon={copied ? <TickOutline className='text-success-primary' /> : <CopyOutline />}
            onClick={e => void copyToClipboard(e)}
          />
        </div>
      </div>

      <pre className='my-2 rounded-lg bg-layer-3 p-4 text-fg-primary'>
        <NodeViewContent<'code'> as='code' className='whitespace-pre-wrap' />
      </pre>
    </NodeViewWrapper>
  )
}
