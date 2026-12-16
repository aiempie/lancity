'use client'

import { useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'
import { McpValuesEditor } from '@/components/ai/mcp-values-editor'
import { OwnedMcpServers } from '@/components/ai/owned-mcp-servers'
import { getMemberMcpEditorsAction } from '@/server/web/actions/ai'
import type { AiMcpValueEditor } from '@/types/ai/schema'

/**
 * MCP tab: the member's own values for the MCP servers they reach in the current workspace (for example a personal
 * token), and the MCP servers they add for themself.
 */
export function McpTab({ workspaceSlug }: { workspaceSlug: string }) {
  const t = useTranslations('ai.member')
  const [editors, setEditors] = useState<AiMcpValueEditor[]>([])
  const withFields = editors.filter(editor => editor.fields.length)

  useEffect(() => {
    void getMemberMcpEditorsAction(workspaceSlug).then(result => result.ok && setEditors(result.data))
  }, [workspaceSlug])

  return (
    <div className='space-y-6'>
      <div className='space-y-1'>
        <h2 className='text-lg font-semibold'>{t('mcpTabTitle')}</h2>
        <p className='text-sm text-muted-foreground'>{t('mcpTabDescription')}</p>
      </div>
      {withFields.length > 0 && (
        <section className='space-y-3'>
          <div className='space-y-0.5'>
            <h3 className='text-sm font-medium'>{t('mcpTitle')}</h3>
            <p className='text-xs text-muted-foreground'>{t('mcpDescription')}</p>
          </div>
          {withFields.map(editor => (
            <McpValuesEditor key={editor.serverId} editor={editor} scope='user' workspaceSlug={workspaceSlug} />
          ))}
        </section>
      )}
      <div className={withFields.length > 0 ? 'border-t pt-6' : undefined}>
        <OwnedMcpServers owner={{ scope: 'user', workspaceSlug }} />
      </div>
    </div>
  )
}
