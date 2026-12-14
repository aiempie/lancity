'use client'

import {
  CaretDownIcon,
  FolderSimpleIcon,
  GlobeHemisphereWestIcon,
  HandPalmIcon,
  LightningIcon,
  ShieldCheckIcon
} from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import type { AiChatProject } from '@/components/ai/chat/chat-history'
import { pickValue } from '@/components/ai/chat/chat-utils'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { InputGroupButton } from '@/components/ui/input-group'
import { cn } from '@/lib/utils'
import { AI_APPROVAL_MODES, type AiApprovalMode, type AiMemberOptions } from '@/types/ai/schema'

/** Model Selector: one menu with the agents as groups and their models as choices. */
export function ModelMenu({
  options,
  value,
  onChange
}: {
  options: AiMemberOptions
  value: string
  onChange: (value: string) => void
}) {
  const t = useTranslations('ai.chat')
  const [agentId, modelId] = value.split(':').map(Number)
  const agent = options.agents.find(item => item.id === agentId)
  const model = agent?.models.find(item => item.id === modelId)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <InputGroupButton
            size='xs'
            variant='ghost'
            aria-label={t('agentModel')}
            className='ml-auto min-w-0 max-w-56 shrink'
          />
        }
      >
        <span className='truncate'>
          {agent?.name} · {model?.label || model?.modelId}
        </span>
        <CaretDownIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent side='top' align='end' className='w-64'>
        <DropdownMenuRadioGroup value={value} onValueChange={next => onChange(String(next))}>
          {options.agents.map((item, index) => (
            <DropdownMenuGroup key={item.id}>
              {index > 0 && <DropdownMenuSeparator />}
              <DropdownMenuLabel>{item.name}</DropdownMenuLabel>
              {item.models.map(option => (
                <DropdownMenuRadioItem key={option.id} value={pickValue(item.id, option.id)} closeOnClick>
                  <span className='truncate'>{option.label || option.modelId}</span>
                  <span className='ml-auto text-xs text-muted-foreground'>{option.providerName}</span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuGroup>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** The project the agent works in, in the same style as the model menu. */
export function ProjectMenu({
  projects,
  value,
  onChange
}: {
  projects: AiChatProject[]
  value: number | null
  onChange: (value: number | null) => void
}) {
  const t = useTranslations('ai.chat')
  const current = projects.find(project => project.id === value)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<InputGroupButton size='xs' variant='ghost' aria-label={t('project')} className='min-w-0 max-w-48' />}
      >
        <FolderSimpleIcon />
        <span className='truncate'>{current?.name ?? t('noProject')}</span>
        <CaretDownIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent side='top' align='start' className='w-56'>
        <DropdownMenuRadioGroup
          value={value === null ? 'none' : String(value)}
          onValueChange={next => onChange(next === 'none' ? null : Number(next))}
        >
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t('project')}</DropdownMenuLabel>
            <DropdownMenuRadioItem value='none' closeOnClick>
              {t('noProject')}
            </DropdownMenuRadioItem>
            {projects.map(project => (
              <DropdownMenuRadioItem key={project.id} value={String(project.id)} closeOnClick>
                <span className='truncate'>{project.name}</span>
                <span className='ml-auto font-mono text-xs text-muted-foreground'>{project.identifier}</span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Web search on or off for the chat's replies; shown when the model supports the provider's web search. */
export function WebSearchToggle({ value, onChange }: { value: boolean; onChange: (value: boolean) => void }) {
  const t = useTranslations('ai.chat')
  return (
    <InputGroupButton
      size='xs'
      variant='ghost'
      aria-pressed={value}
      title={value ? t('webSearch.on') : t('webSearch.off')}
      className={cn('min-w-0', value && 'bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary')}
      onClick={() => onChange(!value)}
    >
      <GlobeHemisphereWestIcon weight={value ? 'fill' : 'regular'} />
      <span className='truncate @max-lg/prompt:hidden'>{t('webSearch.label')}</span>
    </InputGroupButton>
  )
}

const APPROVAL_ICONS = { ask: HandPalmIcon, auto: ShieldCheckIcon, yolo: LightningIcon } satisfies Record<
  AiApprovalMode,
  typeof ShieldCheckIcon
>

/** When the chat asks before a function or MCP tool runs. */
export function ApprovalMenu({
  value,
  onChange
}: {
  value: AiApprovalMode
  onChange: (value: AiApprovalMode) => void
}) {
  const t = useTranslations('ai.chat')
  const Icon = APPROVAL_ICONS[value]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <InputGroupButton
            size='xs'
            variant='ghost'
            aria-label={`${t('approvalMode')}: ${t(`approvalModes.${value}.label`)}`}
            className={cn('min-w-0 max-w-40', value === 'yolo' && 'text-destructive')}
          />
        }
      >
        <Icon />
        <span className='truncate @max-lg/prompt:hidden'>{t(`approvalModes.${value}.label`)}</span>
        <CaretDownIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent side='top' align='start' className='w-72'>
        <DropdownMenuRadioGroup value={value} onValueChange={next => onChange(next as AiApprovalMode)}>
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t('approvalMode')}</DropdownMenuLabel>
            {AI_APPROVAL_MODES.map(mode => {
              const ModeIcon = APPROVAL_ICONS[mode]
              return (
                <DropdownMenuRadioItem key={mode} value={mode} closeOnClick className='items-start'>
                  <ModeIcon className='mt-0.5' />
                  <span className='grid gap-0.5'>
                    <span>{t(`approvalModes.${mode}.label`)}</span>
                    <span className='text-xs text-muted-foreground'>{t(`approvalModes.${mode}.description`)}</span>
                  </span>
                </DropdownMenuRadioItem>
              )
            })}
          </DropdownMenuGroup>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
