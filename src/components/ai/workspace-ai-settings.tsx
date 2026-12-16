'use client'

import { useTranslations } from 'next-intl'
import { McpValuesEditor } from '@/components/ai/mcp-values-editor'
import { OwnedMcpServers } from '@/components/ai/owned-mcp-servers'
import type { AiMcpValueEditor } from '@/types/ai/schema'

/**
 * Workspace settings, AI tab: values of the MCP servers the workspace's agents use, for everyone in it, and the MCP
 * servers the workspace adds itself.
 */
export function WorkspaceAiSettings({ slug, editors }: { slug: string; editors: AiMcpValueEditor[] }) {
  const t = useTranslations('ai.workspaceSettings')
  const withFields = editors.filter(editor => editor.fields.length)
  return (
    <div className='space-y-6'>
      <div className='space-y-1'>
        <h2 className='text-lg font-semibold'>{t('title')}</h2>
        <p className='text-sm text-muted-foreground'>{t('description')}</p>
      </div>
      {withFields.length ? (
        withFields.map(editor => (
          <McpValuesEditor key={editor.serverId} editor={editor} scope='workspace' workspaceSlug={slug} />
        ))
      ) : (
        <p className='rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground'>{t('empty')}</p>
      )}
      <div className='border-t pt-6'>
        <OwnedMcpServers owner={{ scope: 'workspace', workspaceSlug: slug }} />
      </div>
    </div>
  )
}
