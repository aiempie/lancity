'use client'

import { ArrowClockwiseIcon, CircleNotchIcon, PaperPlaneRightIcon, SparkleIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { AiRequestError, aiApi, streamAiText } from '@/components/ai/api'
import { useAiEnabled } from '@/components/ai/ai-enabled'
import { AiMarkdown } from '@/components/ai/markdown'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { getErrorMessage } from '@/data/i18n/config'

type Turn = { role: 'user' | 'assistant'; text: string }

/**
 * The AI summary button of a work item, next to "copy link". Opening it shows the member's summary: the stored one
 * while the work item is unchanged, else a new one (the server compares what the summary was made from). Follow-up
 * questions are kept only while the dialog is open.
 */
export function IssueSummaryButton({ slug, projectId, issueId }: { slug: string; projectId: number; issueId: number }) {
  const t = useTranslations('ai.summary')
  const enabled = useAiEnabled()
  const [open, setOpen] = useState(false)
  if (!enabled) return null
  return (
    <>
      <Button
        size='icon-sm'
        variant='secondary'
        aria-label={t('button')}
        title={t('button')}
        onClick={() => setOpen(true)}
      >
        <SparkleIcon />
      </Button>
      {open && <SummaryDialog slug={slug} projectId={projectId} issueId={issueId} onClose={() => setOpen(false)} />}
    </>
  )
}

function SummaryDialog({
  slug,
  projectId,
  issueId,
  onClose
}: {
  slug: string
  projectId: number
  issueId: number
  onClose: () => void
}) {
  const t = useTranslations('ai.summary')
  const te = useTranslations('errors')
  const [summary, setSummary] = useState('')
  const [cached, setCached] = useState(false)
  const [loading, setLoading] = useState(true)
  const [turns, setTurns] = useState<Turn[]>([])
  const [question, setQuestion] = useState('')
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState('')
  const abort = useRef<AbortController | null>(null)
  const bottom = useRef<HTMLDivElement>(null)

  const failed = (failure: unknown) =>
    setError(getErrorMessage(te, failure instanceof AiRequestError ? failure.errorKey : 'aiRequestFailed'))

  /** Fetch the summary; the state is already reset (initial state, or `reload`). */
  const load = (refresh: boolean) => {
    abort.current?.abort()
    const controller = new AbortController()
    abort.current = controller
    const url = `${aiApi.issueSummary(slug, projectId, issueId)}${refresh ? '?refresh=1' : ''}`
    streamAiText(url, {}, setSummary, controller.signal)
      .then(result => {
        setCached(result.cached)
        if (!result.text.trim()) setError(te('aiRequestFailed'))
      })
      .catch(failure => {
        if (!controller.signal.aborted) failed(failure)
      })
      .finally(() => {
        if (abort.current === controller) setLoading(false)
      })
  }

  useEffect(() => {
    load(false)
    return () => abort.current?.abort()
    // Loaded once per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const reload = () => {
    setLoading(true)
    setError('')
    setSummary('')
    setTurns([])
    load(true)
  }

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' })
  }, [turns])

  const ask = async (event: FormEvent) => {
    event.preventDefault()
    const text = question.trim()
    if (!text || asking || loading) return
    const history: Turn[] = [...turns, { role: 'user', text }]
    setTurns([...history, { role: 'assistant', text: '' }])
    setQuestion('')
    setAsking(true)
    setError('')
    const controller = new AbortController()
    abort.current = controller
    try {
      await streamAiText(
        aiApi.issueSummaryAsk(slug, projectId, issueId),
        { summary, messages: history },
        answer => setTurns([...history, { role: 'assistant', text: answer }]),
        controller.signal
      )
    } catch (failure) {
      if (!controller.signal.aborted) {
        failed(failure)
        setTurns(turns)
        setQuestion(text)
      }
    } finally {
      setAsking(false)
    }
  }

  return (
    <Dialog open onOpenChange={next => !next && onClose()}>
      <DialogContent className='flex max-h-[85svh] flex-col sm:max-w-2xl'>
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('askHint')}</DialogDescription>
        </DialogHeader>
        <div className='scrollbar-sm -mx-4 min-h-0 space-y-4 overflow-y-auto px-4 pb-2'>
          {summary ? (
            <AiMarkdown text={summary} />
          ) : (
            loading && (
              <p className='flex items-center gap-2 text-sm text-muted-foreground'>
                <CircleNotchIcon className='size-4 animate-spin' />
                {t('generating')}
              </p>
            )
          )}
          {!loading && summary && (
            <div className='flex items-center gap-2 text-xs text-muted-foreground'>
              {cached && <span>{t('cached')}</span>}
              <Button size='xs' variant='secondary' className='ml-auto' onClick={reload}>
                <ArrowClockwiseIcon />
                {t('regenerate')}
              </Button>
            </div>
          )}
          {turns.map((turn, index) =>
            turn.role === 'user' ? (
              <div
                key={index}
                className='ml-auto max-w-[85%] rounded-2xl bg-muted px-3 py-2 text-sm whitespace-pre-wrap'
              >
                {turn.text}
              </div>
            ) : turn.text ? (
              <AiMarkdown key={index} text={turn.text} />
            ) : (
              <CircleNotchIcon key={index} className='size-4 animate-spin text-muted-foreground' />
            )
          )}
          {error && (
            <p role='alert' className='text-sm text-destructive'>
              {error}
            </p>
          )}
          <div ref={bottom} />
        </div>
        <form onSubmit={ask} className='flex gap-2'>
          <Input
            value={question}
            onChange={event => setQuestion(event.target.value)}
            placeholder={t('askPlaceholder')}
            aria-label={t('askPlaceholder')}
            maxLength={8000}
            disabled={loading || !summary}
          />
          <Button type='submit' aria-label={t('ask')} disabled={!question.trim() || asking || loading || !summary}>
            <PaperPlaneRightIcon />
            {t('ask')}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
