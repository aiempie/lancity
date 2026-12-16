'use client'

import { ArrowClockwiseIcon, CopyIcon, FilePlusIcon, SparkleIcon, SpinnerGapIcon } from '@phosphor-icons/react'
import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useAiEnabled } from '@/components/ai/ai-enabled'
import { AiMarkdown } from '@/components/ai/markdown'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { getErrorMessage } from '@/data/i18n/config'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { reviewAiCycleAction, saveAiDocumentPageAction } from '@/server/web/actions/ai'
import type { Locale } from '@/types/i18n/schema'

/** "Review with AI" of a cycle: a review in Markdown to read, copy or save as a page of the project. */
export function CycleReviewButton({
  slug,
  projectId,
  cycleId,
  cycleName
}: {
  slug: string
  projectId: number
  cycleId: number
  cycleName: string
}) {
  const t = useTranslations('ai.planner.cycle')
  const enabled = useAiEnabled()
  const [open, setOpen] = useState(false)
  if (!enabled) return null
  return (
    <>
      <Button size='sm' variant='secondary' onClick={() => setOpen(true)}>
        <SparkleIcon />
        {t('review')}
      </Button>
      {open && (
        <CycleReviewDialog
          slug={slug}
          projectId={projectId}
          cycleId={cycleId}
          cycleName={cycleName}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}

function CycleReviewDialog({
  slug,
  projectId,
  cycleId,
  cycleName,
  onClose
}: {
  slug: string
  projectId: number
  cycleId: number
  cycleName: string
  onClose: () => void
}) {
  const t = useTranslations('ai.planner')
  const tc = useTranslations('ai.chat')
  const te = useTranslations('errors')
  const locale = useLocale() as Locale
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [review, setReview] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let current = true
    void reviewAiCycleAction({ workspaceSlug: slug, projectId, cycleId, locale }).then(
      result => {
        if (!current) return
        if (result.ok) setReview(result.data.markdown)
        else {
          setFailed(true)
          toast.error(getErrorMessage(te, result.error))
        }
      },
      () => current && setFailed(true)
    )
    return () => {
      current = false
    }
    // `te` changes with the language only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, projectId, cycleId, locale, attempt])
  const again = () => {
    setReview(null)
    setFailed(false)
    setAttempt(value => value + 1)
  }
  const save = () =>
    review &&
    run(
      () =>
        saveAiDocumentPageAction({
          workspaceSlug: slug,
          projectId,
          title: t('cycle.pageTitle', { name: cycleName }).slice(0, 255),
          markdown: review
        }),
      pageId =>
        toast.success(t('cycle.saved'), {
          action: {
            label: t('cycle.openPage'),
            onClick: () => router.push(linkto.projectPage(slug, projectId, pageId))
          }
        })
    )

  return (
    <Dialog open onOpenChange={value => !value && onClose()}>
      <DialogContent className='flex max-h-[90svh] flex-col sm:max-w-3xl'>
        <DialogHeader>
          <DialogTitle>{t('cycle.title', { name: cycleName })}</DialogTitle>
        </DialogHeader>
        <div className='min-h-0 flex-1 overflow-y-auto'>
          {review ? (
            <AiMarkdown text={review} />
          ) : (
            <div className='flex flex-col items-center gap-3 py-12 text-sm text-muted-foreground'>
              {failed ? (
                <Button variant='secondary' onClick={again}>
                  {t('retry')}
                </Button>
              ) : (
                <>
                  <SpinnerGapIcon className='size-5 animate-spin' />
                  {t('cycle.writing')}
                </>
              )}
            </div>
          )}
        </div>
        <DialogFooter className='gap-2 sm:justify-between'>
          <Button variant='ghost' disabled={!review} onClick={again}>
            <ArrowClockwiseIcon />
            {t('cycle.rewrite')}
          </Button>
          <div className='flex gap-2 max-sm:flex-col-reverse'>
            <Button
              variant='secondary'
              disabled={!review}
              onClick={() =>
                review &&
                void navigator.clipboard.writeText(review).then(
                  () => toast.success(tc('copied')),
                  () => toast.error(tc('copyFailed'))
                )
              }
            >
              <CopyIcon />
              {tc('copy')}
            </Button>
            <Button disabled={!review || pending} onClick={save}>
              <FilePlusIcon />
              {t('cycle.saveAsPage')}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
