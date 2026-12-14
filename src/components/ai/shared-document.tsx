'use client'

import { FileTextIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { asMarkdown, KIND_ICONS, runs, Sandbox } from '@/components/ai/chat/chat-documents'
import { AiMarkdown } from '@/components/ai/markdown'
import { Badge } from '@/components/ui/badge'
import type { AiSharedDocument } from '@/types/ai/schema'

/**
 * A shared chat document on its own page: HTML and React run full size in the sandbox, text and code read in a
 * column. The header names who shared it, when, and who can see it.
 */
export function SharedDocumentView({ document }: { document: AiSharedDocument }) {
  const t = useTranslations('ai.sharedDocument')
  const KindIcon = KIND_ICONS[document.kind] ?? FileTextIcon
  const audience =
    document.audience === 'project'
      ? t('audience.project', { project: document.projectName ?? '' })
      : document.audience === 'workspace'
        ? t('audience.workspace', { workspace: document.workspaceName })
        : t('audience.public')
  return (
    <div className='flex h-svh min-h-0 flex-col'>
      <header className='flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-2'>
        <KindIcon className='size-4 shrink-0 text-muted-foreground' />
        <h1 className='min-w-0 truncate text-sm font-medium'>{document.title}</h1>
        <Badge variant='secondary'>{audience}</Badge>
        <p className='text-xs text-muted-foreground'>
          {t('sharedBy', { name: document.sharedBy, date: new Date(document.updatedAt) })}
          {document.expiresAt && ` · ${t('expiresOn', { date: new Date(document.expiresAt) })}`}
        </p>
        <p className='ml-auto text-xs text-muted-foreground'>{t('madeWith')}</p>
      </header>
      {runs(document.kind) ? (
        <Sandbox kind={document.kind} title={document.title} content={document.content} />
      ) : (
        <main className='min-h-0 flex-1 overflow-y-auto'>
          <div className='mx-auto max-w-3xl px-5 py-8'>
            <AiMarkdown text={asMarkdown(document)} />
          </div>
        </main>
      )}
    </div>
  )
}
