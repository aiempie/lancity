'use client'

import { SparkleIcon, SpinnerGapIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useState, type FormEvent } from 'react'
import { useAiEnabled } from '@/components/ai/ai-enabled'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
import { useServerAction } from '@/hooks/use-server-action'
import { draftAiWorkItemAction } from '@/server/web/actions/ai'
import type { AiWorkItemDraft } from '@/types/ai/schema'

/**
 * "Fill in with AI" in the create work item form: one sentence, and the model fills the name, description, priority,
 * assignees, labels and dates. Nothing is created until the member submits the form.
 */
export function WorkItemDraftField({
  slug,
  projectId,
  onDraft
}: {
  slug: string
  projectId: number
  onDraft: (draft: AiWorkItemDraft) => void
}) {
  const t = useTranslations('ai.planner.draft')
  const enabled = useAiEnabled()
  const { pending, run } = useServerAction()
  const [text, setText] = useState('')
  const [filled, setFilled] = useState(false)
  if (!enabled) return null
  // Its own form would nest in the work item form, so Enter is handled here.
  const fill = (event?: FormEvent) => {
    event?.preventDefault()
    if (!text.trim() || pending) return
    run(
      () => draftAiWorkItemAction({ workspaceSlug: slug, projectId, text: text.trim() }),
      draft => {
        onDraft(draft)
        setFilled(true)
      }
    )
  }
  return (
    <div className='space-y-1'>
      <InputGroup className='bg-muted/40'>
        <InputGroupAddon>
          {pending ? <SpinnerGapIcon className='animate-spin' /> : <SparkleIcon className='text-primary' />}
        </InputGroupAddon>
        <InputGroupInput
          value={text}
          maxLength={4000}
          aria-label={t('label')}
          placeholder={t('placeholder')}
          disabled={pending}
          onChange={event => setText(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) fill(event)
          }}
        />
        <InputGroupAddon align='inline-end'>
          <InputGroupButton size='xs' variant='secondary' disabled={pending || !text.trim()} onClick={() => fill()}>
            {t('fill')}
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      {filled && <p className='px-1 text-xs text-muted-foreground'>{t('filled')}</p>}
    </div>
  )
}
