'use client'

import { CheckCircleIcon, ProhibitIcon, ShieldCheckIcon, WarningCircleIcon, WrenchIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { json, type ToolPartView } from '@/components/ai/chat/chat-utils'
import { Button } from '@/components/ui/button'
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from '@/components/ui/item'
import {
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle
} from '@/components/ui/trace'

/** "github__create_issue" → "Create issue · github", for MCP tool calls stored before tools had titles. */
function readableToolName(name: string) {
  const split = name.indexOf('__')
  const [server, tool] = split > 0 ? [name.slice(0, split), name.slice(split + 2)] : ['', name]
  const words = tool.replace(/[_-]+/g, ' ').trim()
  const title = words.charAt(0).toUpperCase() + words.slice(1)
  return server ? `${title} · ${server}` : title
}

/**
 * The label of a tool: the function's name in the member's language, else the tool's title (an MCP tool and its
 * server), else its name in words.
 */
function useToolName(part: ToolPartView) {
  const t = useTranslations('ai.chat')
  const tf = useTranslations('ai.agents.functionNames')
  const rawName = part.type === 'dynamic-tool' ? (part.toolName ?? '') : part.type.slice('tool-'.length)
  // The provider's web search (see `WEB_SEARCH_TOOL`).
  if (rawName === 'web_search') return t('webSearch.tool')
  if (tf.has(rawName as never)) return tf(rawName as never)
  return part.title || readableToolName(rawName)
}

/** Confirmation: an Item asking to allow a write function or MCP tool, with its input. */
export function Confirmation({
  part,
  onApprove
}: {
  part: ToolPartView
  onApprove: (id: string, approved: boolean) => void
}) {
  const t = useTranslations('ai.chat')
  const name = useToolName(part)
  const approval = part.approval!
  return (
    <Item variant='outline' size='sm' className='flex-wrap'>
      <ItemMedia variant='icon'>
        <ShieldCheckIcon />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>{t('approvalTitle', { name })}</ItemTitle>
        <ItemDescription>{t('approvalDescription')}</ItemDescription>
      </ItemContent>
      <ItemActions>
        <Button size='sm' variant='secondary' onClick={() => onApprove(approval.id, false)}>
          {t('deny')}
        </Button>
        <Button size='sm' onClick={() => onApprove(approval.id, true)}>
          {t('approve')}
        </Button>
      </ItemActions>
      <pre className='scrollbar-sm max-h-48 w-full overflow-auto rounded-md bg-muted p-2 text-xs'>
        {json(part.input)}
      </pre>
    </Item>
  )
}

/** Tool: one Trace line per call, expandable to its input and output once it has a result. */
export function ToolStep({ part, streaming }: { part: ToolPartView; streaming: boolean }) {
  const t = useTranslations('ai.chat')
  const name = useToolName(part)
  const denied =
    part.state === 'output-denied' || (part.state === 'approval-responded' && part.approval?.approved === false)
  const done = part.state === 'output-available'
  const failed = part.state === 'output-error'

  if (!done && !failed) {
    // Running while the reply streams or an approved call waits for the next request; a call left without a
    // result after that is reported as failed.
    const running = !denied && (streaming || part.state === 'approval-responded')
    return (
      <TraceLine status={running ? 'running' : denied ? undefined : 'error'}>
        <TraceIcon>{denied ? <ProhibitIcon /> : <WrenchIcon />}</TraceIcon>
        <TraceTitle>
          {denied ? t('toolDenied', { name }) : running ? t('toolRunning', { name }) : t('toolFailed', { name })}
        </TraceTitle>
      </TraceLine>
    )
  }
  return (
    <TraceCollapsible>
      <TraceCollapsibleTrigger>
        <TraceLine status={failed ? 'error' : undefined}>
          <TraceIcon>{failed ? <WarningCircleIcon /> : <CheckCircleIcon />}</TraceIcon>
          <TraceTitle>{failed ? t('toolFailed', { name }) : t('toolDone', { name })}</TraceTitle>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent className='space-y-2'>
        <p className='text-xs font-medium'>{t('toolInput')}</p>
        <pre className='scrollbar-sm max-h-48 overflow-auto rounded-md bg-muted p-2 text-xs text-foreground'>
          {json(part.input)}
        </pre>
        <p className='text-xs font-medium'>{t('toolOutput')}</p>
        <pre className='scrollbar-sm max-h-64 overflow-auto rounded-md bg-muted p-2 text-xs text-foreground'>
          {failed ? part.errorText : json(part.output)}
        </pre>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  )
}
