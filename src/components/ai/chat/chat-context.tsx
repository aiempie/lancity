'use client'

import { ArrowsInLineVerticalIcon } from '@phosphor-icons/react'
import { useFormatter, useTranslations } from 'next-intl'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Progress } from '@/components/ui/progress'
import { Separator } from '@/components/ui/separator'
import { cn } from '@/lib/utils'
import { aiAutoCompactPercentSchema, type AiChatUsage } from '@/types/ai/schema'

const RADIUS = 7
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

/** A ring that fills as the context is used. */
function ContextRing({ ratio }: { ratio: number }) {
  return (
    <svg viewBox='0 0 18 18' className='size-4 -rotate-90' aria-hidden>
      <circle cx='9' cy='9' r={RADIUS} fill='none' stroke='currentColor' strokeOpacity={0.25} strokeWidth='2' />
      <circle
        cx='9'
        cy='9'
        r={RADIUS}
        fill='none'
        stroke='currentColor'
        strokeWidth='2'
        strokeLinecap='round'
        strokeDasharray={CIRCUMFERENCE}
        strokeDashoffset={CIRCUMFERENCE * (1 - Math.min(1, ratio))}
        className='transition-[stroke-dashoffset] duration-300'
      />
    </svg>
  )
}

/**
 * Context (AI Elements): a ring with the share of the model's context window the chat uses, and on hover the token
 * counts, the point at which the chat compacts itself, and "compact now". `usage` is the last answer's own count
 * when the total is not an estimate.
 */
export function ContextMeter({
  tokens,
  estimated,
  usage,
  contextWindow,
  autoCompactPercent,
  onAutoCompactPercentChange,
  canCompact,
  compacting,
  onCompact
}: {
  tokens: number
  estimated: boolean
  usage?: AiChatUsage
  contextWindow: number
  autoCompactPercent: number
  onAutoCompactPercentChange: (percent: number) => void
  canCompact: boolean
  compacting: boolean
  onCompact: () => void
}) {
  const t = useTranslations('ai.chat.context')
  const format = useFormatter()
  const ratio = contextWindow > 0 ? tokens / contextWindow : 0
  const percent = Math.min(100, Math.round(ratio * 100))
  const count = (value: number) => format.number(value)
  const used = `${estimated ? '≈' : ''}${count(tokens)}`
  // Close to the compaction point.
  const near = ratio * 100 >= autoCompactPercent * 0.85
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={100}
        closeDelay={150}
        render={
          <InputGroupButton
            size='icon-xs'
            variant='ghost'
            aria-label={t('label', { percent })}
            className={cn('shrink-0', near ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground')}
          />
        }
      >
        <ContextRing ratio={ratio} />
      </PopoverTrigger>
      <PopoverContent side='top' align='end' className='w-72 gap-3'>
        <div className='flex items-center justify-between gap-3 text-sm'>
          <span className='font-medium'>{t('title')}</span>
          <span className='text-muted-foreground tabular-nums'>
            {used} / {count(contextWindow)}
          </span>
        </div>
        <Progress value={percent} aria-label={t('used')} />
        <p className='-mt-1 text-xs text-muted-foreground'>
          {estimated ? t('percentEstimated', { percent }) : t('percent', { percent })}
        </p>
        {usage && !estimated && (
          <dl className='grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-xs'>
            <UsageRow label={t('input')} value={usage.inputTokens} format={count} />
            <UsageRow label={t('output')} value={usage.outputTokens} format={count} />
            <UsageRow label={t('cacheRead')} value={usage.cacheReadTokens} format={count} />
            <UsageRow label={t('reasoning')} value={usage.reasoningTokens} format={count} />
          </dl>
        )}
        <Separator />
        <AutoCompactField value={autoCompactPercent} onChange={onAutoCompactPercentChange} />
        <Button size='sm' variant='secondary' disabled={!canCompact || compacting} onClick={onCompact}>
          <ArrowsInLineVerticalIcon />
          {compacting ? t('compacting') : t('compactNow')}
        </Button>
        <p className='text-xs text-muted-foreground'>{t('hint')}</p>
      </PopoverContent>
    </Popover>
  )
}

function UsageRow({
  label,
  value,
  format
}: {
  label: string
  value: number | null
  format: (value: number) => string
}) {
  if (!value) return null
  return (
    <>
      <dt className='text-muted-foreground'>{label}</dt>
      <dd className='text-right tabular-nums'>{format(value)}</dd>
    </>
  )
}

/** The percent of the context window at which the chat compacts itself (10–100), saved when it changes. */
function AutoCompactField({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const t = useTranslations('ai.chat.context')
  const [draft, setDraft] = useState(String(value))
  const [shown, setShown] = useState(value)
  // Follow the saved value when it changes elsewhere.
  if (shown !== value) {
    setShown(value)
    setDraft(String(value))
  }
  const commit = () => {
    const parsed = aiAutoCompactPercentSchema.safeParse(Number(draft))
    if (parsed.success && parsed.data !== value) onChange(parsed.data)
    else setDraft(String(value))
  }
  return (
    <label className='flex items-center justify-between gap-3 text-xs'>
      <span className='grid gap-0.5'>
        <span className='font-medium'>{t('autoCompact')}</span>
        <span className='text-muted-foreground'>{t('autoCompactHint')}</span>
      </span>
      <InputGroup className='h-7 w-20 shrink-0'>
        <InputGroupInput
          inputMode='numeric'
          value={draft}
          aria-label={t('autoCompact')}
          className='text-right tabular-nums'
          onChange={event => setDraft(event.target.value.replace(/\D/g, '').slice(0, 3))}
          onBlur={commit}
          onKeyDown={event => {
            if (event.key === 'Enter') {
              event.preventDefault()
              commit()
            }
          }}
        />
        <InputGroupAddon align='inline-end'>%</InputGroupAddon>
      </InputGroup>
    </label>
  )
}
