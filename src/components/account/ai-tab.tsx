'use client'

import { useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { SelectField } from '@/components/ui/custom/select-field'
import { Skeleton } from '@/components/ui/skeleton'
import { useServerAction } from '@/hooks/use-server-action'
import { AiInstructions } from '@/components/account/ai-instructions'
import { NOTIFY_KEY } from '@/components/ai/chat/notify'
import { Switch } from '@/components/ui/switch'
import { useStoredChoice } from '@/hooks/use-stored-choice'
import { McpValuesEditor } from '@/components/ai/mcp-values-editor'
import { getMemberAiOptionsAction, getMemberMcpEditorsAction, saveAiPreferenceAction } from '@/server/web/actions/ai'
import { AI_SLOTS, type AiMcpValueEditor, type AiMemberOptions, type AiSlot } from '@/types/ai/schema'

/**
 * AI tab: for each place that uses AI (chat, writing, work item summaries), the agent and model this member uses in
 * the current workspace. Changes save at once; places without a choice use the workspace's first agent.
 */
export function AiTab({ workspaceSlug }: { workspaceSlug: string }) {
  const t = useTranslations('ai.member')
  const { pending, run } = useServerAction()
  const [options, setOptions] = useState<AiMemberOptions | null>(null)
  const [mcpEditors, setMcpEditors] = useState<AiMcpValueEditor[]>([])

  useEffect(() => {
    run(() => getMemberAiOptionsAction(workspaceSlug), setOptions)
    // Loaded apart from `run`, which allows one pending action at a time.
    void getMemberMcpEditorsAction(workspaceSlug).then(result => result.ok && setMcpEditors(result.data))
    // Load once per workspace.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceSlug])

  function choose(slot: AiSlot, agentId: number, modelId: number) {
    setOptions(current =>
      current ? { ...current, slots: { ...current.slots, [slot]: { agentId, modelId } } } : current
    )
    run(
      () => saveAiPreferenceAction({ workspaceSlug, slot, agentId, modelId }),
      () => toast.success(t('saved'))
    )
  }

  return (
    <div className='space-y-6'>
      <div className='space-y-1'>
        <h2 className='text-lg font-semibold'>{t('title')}</h2>
        <p className='text-sm text-muted-foreground'>{t('description')}</p>
      </div>
      {options === null ? (
        <div className='space-y-3'>
          {AI_SLOTS.map(slot => (
            <Skeleton key={slot} className='h-16 w-full' />
          ))}
        </div>
      ) : options.agents.length === 0 ? (
        <p className='rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground'>
          {t('unavailable')}
        </p>
      ) : (
        <div className='divide-y'>
          {AI_SLOTS.map(slot => {
            const choice = options.slots[slot]
            const agent = options.agents.find(item => item.id === choice?.agentId) ?? options.agents[0]
            return (
              <div key={slot} className='grid gap-3 py-4 md:grid-cols-[1fr_14rem_14rem] md:items-center'>
                <div className='min-w-0 space-y-0.5'>
                  <p className='text-sm font-medium'>{t(`slots.${slot}`)}</p>
                  <p className='text-xs text-muted-foreground'>{t(`slotHints.${slot}`)}</p>
                </div>
                <SelectField
                  aria-label={t('agent', { place: t(`slots.${slot}`) })}
                  disabled={pending}
                  value={String(agent.id)}
                  items={options.agents.map(item => ({ value: String(item.id), label: item.name }))}
                  onValueChange={value => {
                    const next = options.agents.find(item => String(item.id) === value)
                    if (next?.defaultModelId) choose(slot, next.id, next.defaultModelId)
                  }}
                />
                <SelectField
                  aria-label={t('model', { place: t(`slots.${slot}`) })}
                  disabled={pending}
                  value={String(choice?.agentId === agent.id ? choice.modelId : (agent.defaultModelId ?? ''))}
                  items={agent.models.map(model => ({
                    value: String(model.id),
                    label: `${model.label || model.modelId} · ${model.providerName}`
                  }))}
                  onValueChange={value => choose(slot, agent.id, Number(value))}
                />
              </div>
            )
          })}
        </div>
      )}
      <ReplyNotifications />
      <section className='space-y-3 border-t pt-6'>
        <div className='space-y-0.5'>
          <h3 className='text-sm font-medium'>{t('instructionsTitle')}</h3>
          <p className='text-xs text-muted-foreground'>{t('instructionsDescription')}</p>
        </div>
        <AiInstructions />
      </section>
      {mcpEditors.some(editor => editor.fields.length) && (
        <section className='space-y-3 border-t pt-6'>
          <div className='space-y-0.5'>
            <h3 className='text-sm font-medium'>{t('mcpTitle')}</h3>
            <p className='text-xs text-muted-foreground'>{t('mcpDescription')}</p>
          </div>
          {mcpEditors
            .filter(editor => editor.fields.length)
            .map(editor => (
              <McpValuesEditor key={editor.serverId} editor={editor} scope='user' workspaceSlug={workspaceSlug} />
            ))}
        </section>
      )}
    </div>
  )
}

/** "Notify me when a reply is done": a browser notification for a reply that finishes while the tab is hidden. */
function ReplyNotifications() {
  const t = useTranslations('ai.member')
  const [value, setValue] = useStoredChoice(NOTIFY_KEY, 'off', ['on', 'off'] as const)
  const change = async (on: boolean) => {
    if (!on) return setValue('off')
    if (!('Notification' in window)) return toast.error(t('notifyUnsupported'))
    const permission =
      Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission
    if (permission !== 'granted') return toast.error(t('notifyBlocked'))
    setValue('on')
  }
  return (
    <section className='border-t pt-6'>
      <label className='flex items-center justify-between gap-4'>
        <span className='space-y-0.5'>
          <span className='block text-sm font-medium'>{t('notify')}</span>
          <span className='block text-xs text-muted-foreground'>{t('notifyHint')}</span>
        </span>
        <Switch checked={value === 'on'} onCheckedChange={on => void change(on)} />
      </label>
    </section>
  )
}
