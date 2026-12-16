'use client'

import { CopyIcon, SparkleIcon, SpinnerGapIcon, XIcon } from '@phosphor-icons/react'
import { useLocale, useTranslations } from 'next-intl'
import { useState } from 'react'
import { toast } from 'sonner'
import { useAiEnabled } from '@/components/ai/ai-enabled'
import { PriorityIcon } from '@/components/issue/icons'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Link } from '@/components/ui/custom/link'
import { Textarea } from '@/components/ui/textarea'
import { linkto } from '@/data/linkto'
import { useServerAction } from '@/hooks/use-server-action'
import { triageAiIntakeAction } from '@/server/web/actions/ai'
import type { AiIntakeTriage } from '@/types/ai/schema'
import type { Locale } from '@/types/i18n/schema'
import type { IssuePriority, LabelOption, MemberOption } from '@/types/issue/view-schema'

/**
 * "Triage with AI" of an intake request: the model suggests the priority, labels and people, points at work items
 * that may be duplicates and drafts a reply to copy. The member applies or marks each of them; nothing changes by
 * itself.
 */
export function IntakeTriage({
  slug,
  projectId,
  projectIdentifier,
  issueId,
  members,
  labels,
  canTriage,
  onApply,
  onDuplicate
}: {
  slug: string
  projectId: number
  projectIdentifier: string
  issueId: number
  members: MemberOption[]
  labels: LabelOption[]
  canTriage: boolean
  onApply: (fields: { priority: IssuePriority; labelIds: number[]; assigneeIds: number[] }) => void
  onDuplicate: (issueId: number) => void
}) {
  const t = useTranslations('ai.planner.intake')
  const ti = useTranslations('issue')
  const tc = useTranslations('ai.chat')
  const locale = useLocale() as Locale
  const enabled = useAiEnabled()
  const { pending, run } = useServerAction()
  const [triage, setTriage] = useState<AiIntakeTriage | null>(null)
  const [reply, setReply] = useState('')
  if (!enabled) return null
  const start = () =>
    run(
      () => triageAiIntakeAction({ workspaceSlug: slug, projectId, issueId, locale }),
      result => {
        setTriage(result)
        setReply(result.reply)
      }
    )
  if (!triage)
    return (
      <Button size='sm' variant='secondary' className='self-start' disabled={pending} onClick={start}>
        {pending ? <SpinnerGapIcon className='animate-spin' /> : <SparkleIcon />}
        {pending ? t('triaging') : t('triage')}
      </Button>
    )
  const names = (ids: number[], list: { id: number; name: string }[]) =>
    ids.map(id => list.find(item => item.id === id)?.name).filter(Boolean)
  return (
    <section aria-label={t('title')} className='space-y-3 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm'>
      <div className='flex items-center gap-2'>
        <SparkleIcon className='size-4 text-primary' />
        <h2 className='font-medium'>{t('title')}</h2>
        <Button
          size='icon-xs'
          variant='ghost'
          className='ml-auto'
          aria-label={t('hide')}
          title={t('hide')}
          onClick={() => setTriage(null)}
        >
          <XIcon />
        </Button>
      </div>
      <p>{triage.summary}</p>
      <div className='flex flex-wrap items-center gap-1.5'>
        <span className='text-muted-foreground'>{t('suggested')}:</span>
        <Badge variant='outline' className='gap-1'>
          <PriorityIcon priority={triage.priority} />
          {ti(`priority.${triage.priority}`)}
        </Badge>
        {names(triage.labelIds, labels).map(name => (
          <Badge key={name} variant='outline'>
            {name}
          </Badge>
        ))}
        {names(triage.assigneeIds, members).map(name => (
          <Badge key={name} variant='secondary'>
            {name}
          </Badge>
        ))}
        <Button
          size='xs'
          className='ml-auto'
          onClick={() => {
            onApply({ priority: triage.priority, labelIds: triage.labelIds, assigneeIds: triage.assigneeIds })
            toast.success(t('applied'))
          }}
        >
          {t('apply')}
        </Button>
      </div>
      {triage.duplicates.length > 0 && (
        <div className='space-y-1'>
          <p className='text-muted-foreground'>{t('duplicates')}</p>
          <ul className='space-y-1'>
            {triage.duplicates.map(duplicate => (
              <li key={duplicate.id} className='flex items-center gap-2'>
                <div className='min-w-0 flex-1'>
                  <Link
                    href={linkto.workItem(slug, `${projectIdentifier}-${duplicate.sequenceId}`)}
                    className='font-medium hover:underline'
                  >
                    {projectIdentifier}-{duplicate.sequenceId} {duplicate.name}
                  </Link>
                  <p className='text-xs text-muted-foreground'>{duplicate.reason}</p>
                </div>
                {canTriage && (
                  <Button size='xs' variant='secondary' onClick={() => onDuplicate(duplicate.id)}>
                    {t('markDuplicate')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className='space-y-1.5'>
        <p className='text-muted-foreground'>{t('reply')}</p>
        <Textarea
          value={reply}
          aria-label={t('reply')}
          onChange={event => setReply(event.target.value)}
          className='min-h-20 bg-background'
        />
        <div className='flex justify-end gap-1.5'>
          <Button
            size='xs'
            variant='ghost'
            onClick={() =>
              void navigator.clipboard.writeText(reply).then(
                () => toast.success(tc('copied')),
                () => toast.error(tc('copyFailed'))
              )
            }
          >
            <CopyIcon />
            {tc('copy')}
          </Button>
        </div>
      </div>
    </section>
  )
}
