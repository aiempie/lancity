'use client'

import { useTranslations } from 'next-intl'
import { useEffect, useId, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { useServerAction } from '@/hooks/use-server-action'
import { getAiInstructionsAction, saveAiInstructionsAction } from '@/server/web/actions/ai'
import { AI_INSTRUCTIONS_MAX, type AiUserInstructions } from '@/types/ai/schema'

/**
 * Custom instructions: what the member tells the AI about themselves and how to reply, added to every chat reply of
 * theirs in every workspace while turned on.
 */
export function AiInstructions() {
  const t = useTranslations('ai.instructions')
  const tc = useTranslations('common')
  const { pending, run } = useServerAction()
  const [saved, setSaved] = useState<AiUserInstructions | null>(null)
  const [draft, setDraft] = useState<AiUserInstructions | null>(null)

  useEffect(() => {
    // Loaded apart from `run`, which allows one pending action at a time on this tab.
    void getAiInstructionsAction().then(result => {
      if (!result.ok) return
      setSaved(result.data)
      setDraft(result.data)
    })
  }, [])

  if (!draft || !saved)
    return (
      <div className='space-y-3'>
        <Skeleton className='h-24 w-full' />
        <Skeleton className='h-24 w-full' />
      </div>
    )
  const changed = draft.about !== saved.about || draft.style !== saved.style || draft.enabled !== saved.enabled
  const save = (event: FormEvent) => {
    event.preventDefault()
    const next = { ...draft, about: draft.about.trim(), style: draft.style.trim() }
    run(
      () => saveAiInstructionsAction(next),
      () => {
        setSaved(next)
        setDraft(next)
        toast.success(t('saved'))
      }
    )
  }

  return (
    <form onSubmit={save} className='space-y-4'>
      <label className='flex items-center justify-between gap-4'>
        <span className='space-y-0.5'>
          <span className='block text-sm font-medium'>{t('enabled')}</span>
          <span className='block text-xs text-muted-foreground'>{t('enabledHint')}</span>
        </span>
        <Switch checked={draft.enabled} onCheckedChange={enabled => setDraft({ ...draft, enabled })} />
      </label>
      <InstructionField
        label={t('about')}
        placeholder={t('aboutPlaceholder')}
        value={draft.about}
        disabled={pending}
        onChange={about => setDraft({ ...draft, about })}
      />
      <InstructionField
        label={t('style')}
        placeholder={t('stylePlaceholder')}
        value={draft.style}
        disabled={pending}
        onChange={style => setDraft({ ...draft, style })}
      />
      <div className='flex justify-end gap-2'>
        <Button type='button' variant='secondary' disabled={pending || !changed} onClick={() => setDraft(saved)}>
          {tc('cancel')}
        </Button>
        <Button type='submit' disabled={pending || !changed}>
          {pending ? tc('saving') : tc('save')}
        </Button>
      </div>
    </form>
  )
}

function InstructionField({
  label,
  placeholder,
  value,
  disabled,
  onChange
}: {
  label: string
  placeholder: string
  value: string
  disabled: boolean
  onChange: (value: string) => void
}) {
  const id = useId()
  return (
    <div className='space-y-1.5'>
      <div className='flex items-baseline justify-between gap-2'>
        <Label htmlFor={id}>{label}</Label>
        <span className='text-xs text-muted-foreground tabular-nums'>
          {value.length}/{AI_INSTRUCTIONS_MAX}
        </span>
      </div>
      <Textarea
        id={id}
        value={value}
        maxLength={AI_INSTRUCTIONS_MAX}
        placeholder={placeholder}
        disabled={disabled}
        className='max-h-60 min-h-24'
        onChange={event => onChange(event.target.value)}
      />
    </div>
  )
}
