'use client'

import { useFormatter, useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { formatUsd } from '@/components/admin/ai/usage'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { SelectField } from '@/components/ui/custom/select-field'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useServerAction } from '@/hooks/use-server-action'
import { getWorkspaceAiAgentsAction, setWorkspaceAiAgentsAction } from '@/server/web/actions/ai'
import type { AiAgentView, WorkspaceAiAgentView } from '@/types/ai/schema'

type Assignment = { budget: string; defaultModelId: string }

/**
 * Agents a workspace may use: tick an agent to allow it, give it a monthly budget (blank for none) and pick the model
 * members start with. A workspace without agents cannot use AI.
 */
export function WorkspaceAgentsDialog({
  workspace,
  onClose
}: {
  workspace: { id: number; name: string }
  onClose: () => void
}) {
  const t = useTranslations('ai.workspaceAgents')
  const tc = useTranslations('common')
  const format = useFormatter()
  const { pending, run } = useServerAction()
  const [agents, setAgents] = useState<AiAgentView[] | null>(null)
  const [used, setUsed] = useState<Record<number, string>>({})
  const [assigned, setAssigned] = useState<Record<number, Assignment>>({})

  useEffect(() => {
    run(
      () => getWorkspaceAiAgentsAction(workspace.id),
      data => {
        setAgents(data.agents)
        setUsed(Object.fromEntries(data.assigned.map((item: WorkspaceAiAgentView) => [item.agentId, item.usedUsd])))
        setAssigned(
          Object.fromEntries(
            data.assigned.map(item => [
              item.agentId,
              {
                budget: item.monthlyBudgetUsd ?? '',
                defaultModelId: item.defaultModelId ? String(item.defaultModelId) : ''
              }
            ])
          )
        )
      },
      onClose
    )
    // Load once per workspace.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace.id])

  const update = (agentId: number, patch: Partial<Assignment>) =>
    setAssigned(current => ({ ...current, [agentId]: { ...current[agentId], ...patch } }))
  const budgetValid = Object.values(assigned).every(
    item => !item.budget || /^(0|[1-9]\d{0,11})(\.\d{1,2})?$/.test(item.budget)
  )

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className='sm:max-w-2xl'>
        <DialogHeader>
          <DialogTitle>{t('title', { workspace: workspace.name })}</DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>
        {agents === null ? (
          <p className='py-6 text-center text-sm text-muted-foreground'>{t('loading')}</p>
        ) : agents.length === 0 ? (
          <p className='py-6 text-center text-sm text-muted-foreground'>{t('noAgents')}</p>
        ) : (
          <ul className='max-h-[60svh] space-y-2 overflow-y-auto'>
            {agents.map(agent => {
              const item = assigned[agent.id]
              return (
                <li key={agent.id} className='rounded-lg border p-3'>
                  <label className='flex items-start gap-3'>
                    <Checkbox
                      className='mt-0.5'
                      checked={Boolean(item)}
                      onCheckedChange={checked =>
                        setAssigned(current => {
                          const next = { ...current }
                          if (checked)
                            next[agent.id] = {
                              budget: '',
                              defaultModelId: agent.models[0] ? String(agent.models[0].id) : ''
                            }
                          else delete next[agent.id]
                          return next
                        })
                      }
                    />
                    <span className='min-w-0 flex-1'>
                      <span className='block text-sm font-medium'>
                        {agent.name}
                        {!agent.isActive && (
                          <span className='ml-2 text-xs font-normal text-muted-foreground'>{t('inactive')}</span>
                        )}
                      </span>
                      {agent.description && (
                        <span className='block text-xs text-muted-foreground'>{agent.description}</span>
                      )}
                    </span>
                    {used[agent.id] && (
                      <span className='text-xs text-muted-foreground'>
                        {t('used', { amount: formatUsd(format, used[agent.id]) })}
                      </span>
                    )}
                  </label>
                  {item && (
                    <div className='mt-3 grid gap-3 pl-7 sm:grid-cols-2'>
                      <div className='space-y-1.5'>
                        <Label htmlFor={`budget-${agent.id}`}>{t('budget')}</Label>
                        <Input
                          id={`budget-${agent.id}`}
                          inputMode='decimal'
                          placeholder={t('unlimited')}
                          value={item.budget}
                          onChange={event => update(agent.id, { budget: event.target.value.replace(/[^\d.]/g, '') })}
                        />
                      </div>
                      <div className='space-y-1.5'>
                        <Label htmlFor={`model-${agent.id}`}>{t('defaultModel')}</Label>
                        <SelectField
                          id={`model-${agent.id}`}
                          value={item.defaultModelId}
                          disabled={!agent.models.length}
                          onValueChange={value => update(agent.id, { defaultModelId: value })}
                          items={agent.models.map(model => ({
                            value: String(model.id),
                            label: `${model.label || model.modelId} · ${model.providerName}`
                          }))}
                        />
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
        <DialogFooter>
          <Button type='button' variant='secondary' onClick={onClose}>
            {tc('cancel')}
          </Button>
          <Button
            disabled={pending || agents === null || !budgetValid}
            onClick={() =>
              run(
                () =>
                  setWorkspaceAiAgentsAction({
                    workspaceId: workspace.id,
                    agents: Object.entries(assigned).map(([agentId, item]) => ({
                      agentId: Number(agentId),
                      monthlyBudgetUsd: item.budget,
                      defaultModelId: item.defaultModelId ? Number(item.defaultModelId) : null
                    }))
                  }),
                () => {
                  toast.success(t('saved'))
                  onClose()
                }
              )
            }
          >
            {pending ? tc('saving') : tc('save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
