'use client'

import dynamic from 'next/dynamic'
import { useTranslations } from 'next-intl'
import { useEffect, useMemo, useRef } from 'react'
import { useAiEnabled } from '@/components/ai/ai-enabled'
import { AiWriterMenu } from '@/components/ai/writer-menu'
import type { TAIHandler, TMentionHandler } from '@/components/editor'
import { Skeleton } from '@/components/ui/skeleton'
import { MemberAvatar } from '@/components/workspace/logos'
import { useEditorFileHandler } from '@/hooks/use-editor-file-handler'
import { cn } from '@/lib/utils'
import type { TEditorAssetType } from '@/types/editor/schema'
import type { MemberOption } from '@/types/issue/view-schema'

// The editor (~620 kB gzip) loads only when a page shows one, and never on the server.
const loading = () => <Skeleton className='h-24 w-full' />
const RichTextEditor = dynamic(() => import('@/components/editor').then(mod => mod.RichTextEditorWithRef), {
  ssr: false,
  loading
})
const LiteTextEditor = dynamic(() => import('@/components/editor').then(mod => mod.LiteTextEditorWithRef), {
  ssr: false,
  loading
})

export type EditorScope = { workspaceSlug: string; projectId: number; entityType: TEditorAssetType; entityId?: number }

/**
 * Issue description or comment editor. Images upload to R2 through the project asset routes; `@` mentions the
 * project members. The editor keeps the handler it mounted with, so give it a `key` that changes with the entity.
 */
export function IssueTextEditor({
  id,
  variant,
  scope,
  members,
  initialValue,
  editable,
  placeholder,
  onChange,
  onSubmit,
  submitWith,
  className
}: {
  id: string
  variant: 'rich' | 'lite'
  scope: EditorScope
  members: MemberOption[]
  initialValue: string
  editable: boolean
  placeholder?: string
  /** `idsOnly` is true when the editor only added block ids to the stored HTML (`isMigrationUpdate`), not a user edit. */
  onChange?: (html: string, idsOnly: boolean) => void
  onSubmit?: () => void
  /** Lite editor: Enter (default) or Ctrl/Cmd+Enter submits. */
  submitWith?: 'enter' | 'mod-enter'
  className?: string
}) {
  const fileHandler = useEditorFileHandler(scope)
  // The editor keeps the key handler it was created with; call the latest `onSubmit` so it sees current state.
  const submitRef = useRef(onSubmit)
  useEffect(() => {
    submitRef.current = onSubmit
  })
  const mentionHandler = useMemberMentions(members)
  const getEditorMetaData = useMemberMetaData(members)
  // The description gets the AI writer (side menu AI handle and "/AI"), when the workspace has an AI agent.
  const aiEnabled = useAiEnabled() && editable
  const slug = scope.workspaceSlug
  const aiHandler = useMemo<TAIHandler>(() => ({ menu: props => <AiWriterMenu slug={slug} {...props} /> }), [slug])
  const common = {
    id,
    initialValue,
    editable,
    placeholder,
    disabledExtensions: [],
    flaggedExtensions: [],
    fileHandler,
    mentionHandler,
    getEditorMetaData,
    extendedEditorProps: {},
    onChange: (_json: object, html: string, options?: { isMigrationUpdate?: boolean }) =>
      onChange?.(html, options?.isMigrationUpdate === true),
    containerClassName: cn('min-h-24', className)
  }
  return variant === 'rich' ? (
    <RichTextEditor {...common} bubbleMenuEnabled dragDropEnabled aiEnabled={aiEnabled} aiHandler={aiHandler} />
  ) : (
    <LiteTextEditor {...common} submitWith={submitWith} onEnterKeyPress={() => submitRef.current?.()} />
  )
}

/** `@` mentions of the project members: search, chip and display name. */
export function useMemberMentions(members: MemberOption[]) {
  const t = useTranslations('issue')
  return useMemo<TMentionHandler>(
    () => ({
      renderComponent: ({ entity_identifier }) => {
        const member = members.find(item => String(item.id) === entity_identifier)
        return (
          <span className='rounded-sm bg-primary/10 px-1 font-medium text-primary'>
            @{member?.name ?? t('unknownMember')}
          </span>
        )
      },
      getMentionedEntityDetails: (id, entityName) => {
        if (entityName && entityName !== 'user_mention') return undefined
        const member = members.find(item => String(item.id) === id)
        return member ? { display_name: member.name } : undefined
      },
      searchCallback: async query => [
        {
          key: 'members',
          title: t('properties.members'),
          items: members
            .filter(member => `${member.name} ${member.email}`.toLowerCase().includes(query.trim().toLowerCase()))
            .map(member => ({
              id: String(member.id),
              entity_identifier: String(member.id),
              entity_name: 'user_mention' as const,
              title: member.name,
              subTitle: member.email,
              icon: <MemberAvatar name={member.name} image={member.image} />
            }))
        }
      ]
    }),
    [members, t]
  )
}

/** Member names for the editor's markdown and copy output. */
export function useMemberMetaData(members: MemberOption[]) {
  return useMemo(
    () => () => ({
      file_assets: [],
      user_mentions: members.map(member => ({ id: String(member.id), display_name: member.name, url: '' }))
    }),
    [members]
  )
}

/** Whether editor HTML has any content worth saving: text, an image or a mention. */
export function hasEditorContent(html: string) {
  return /<(image-component|img|mention-component)\b/.test(html) || html.replace(/<[^>]*>/g, '').trim().length > 0
}

/** Whether an image in the HTML is still uploading (no asset id yet). Wait for uploads before submitting. */
export function hasPendingUploads(html: string) {
  return /<image-component\b(?![^>]*\bsrc="[^"]+")[^>]*>/.test(html) || /status="(uploading|duplicating)"/.test(html)
}
