'use client'

import dynamic from 'next/dynamic'
import type { TExtensions, TFileHandler, TMentionHandler } from '@/components/editor'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

// The editor loads only when a page shows one, and never on the server, like the work item editors.
const RichTextEditor = dynamic(() => import('@/components/editor').then(mod => mod.RichTextEditorWithRef), {
  ssr: false,
  loading: () => <Skeleton className='h-28 w-full bg-foreground/5' />
})

// A sticky belongs to the user's workspace, not to a project, and Lancity stores editor images through the project
// asset routes. The sticky editor keeps to text, so images are off and the file handler is never used.
const DISABLED_EXTENSIONS: TExtensions[] = ['image']
const noFiles = () => Promise.reject(new Error('Stickies do not store files'))
const FILE_HANDLER: TFileHandler = {
  assetsUploadStatus: {},
  cancel: () => {},
  checkIfAssetExists: async () => false,
  delete: async () => {},
  getAssetDownloadSrc: async path => path,
  getAssetSrc: async path => path,
  restore: async () => {},
  upload: noFiles,
  duplicate: noFiles,
  validation: { maxFileSize: 0 }
}
// Stickies are private to their owner, so there is nobody to mention and mentions render as nothing.
const MENTION_HANDLER: TMentionHandler = { renderComponent: () => null }
const metaData = () => ({ file_assets: [], user_mentions: [] })

/**
 * The project's rich text editor for a sticky: the formatting bubble menu, `/` commands and Markdown shortcuts,
 * without images, mentions or drag handles. The editor reads `initialValue` when it is created, and again when
 * `editable` flips (the editor is rebuilt then), so pass the latest content.
 */
export function StickyEditor({
  id,
  initialValue,
  editable = true,
  autofocus,
  placeholder,
  onChange,
  className
}: {
  id: string
  initialValue: string
  editable?: boolean
  autofocus?: boolean
  placeholder?: string
  onChange: (html: string) => void
  className?: string
}) {
  return (
    <RichTextEditor
      id={id}
      initialValue={initialValue}
      editable={editable}
      autofocus={autofocus}
      placeholder={placeholder}
      disabledExtensions={DISABLED_EXTENSIONS}
      flaggedExtensions={[]}
      fileHandler={FILE_HANDLER}
      mentionHandler={MENTION_HANDLER}
      getEditorMetaData={metaData}
      extendedEditorProps={{}}
      bubbleMenuEnabled
      onChange={(_json, html, options) => {
        // Block ids the editor adds to stored HTML are not a user edit (`isMigrationUpdate`).
        if (!options?.isMigrationUpdate) onChange(html)
      }}
      containerClassName={cn('min-h-28', className)}
    />
  )
}
