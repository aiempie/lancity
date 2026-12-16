'use client'

import { SpinnerGapIcon } from '@phosphor-icons/react'
import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { DatePicker, LabelsPicker, MembersPicker, PriorityPicker } from '@/components/issue/pickers'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { getErrorMessage } from '@/data/i18n/config'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { createAiWorkItemsAction, proposeAiPageWorkItemsAction } from '@/server/web/actions/ai'
import type { AiWorkItemDraft } from '@/types/ai/schema'
import type { Locale } from '@/types/i18n/schema'
import type { LabelOption, MemberOption } from '@/types/issue/view-schema'

type Row = AiWorkItemDraft & { key: number; keep: boolean }

/**
 * "Create work items with AI" of a page: the model proposes the page's action items, the member keeps, edits or drops
 * each, and the kept ones are created as work items of the project.
 */
export function PageWorkItemsDialog({
  slug,
  projectId,
  pageId,
  members,
  labels,
  onClose
}: {
  slug: string
  projectId: number
  pageId: number
  members: MemberOption[]
  labels: LabelOption[]
  onClose: () => void
}) {
  const t = useTranslations('ai.planner')
  const tc = useTranslations('common')
  const te = useTranslations('errors')
  const locale = useLocale() as Locale
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let current = true
    void proposeAiPageWorkItemsAction({ workspaceSlug: slug, projectId, pageId, locale }).then(
      result => {
        if (!current) return
        if (result.ok) setRows(result.data.map((item, index) => ({ ...item, key: index, keep: true })))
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
  }, [slug, projectId, pageId, locale, attempt])
  const kept = rows?.filter(row => row.keep && row.name.trim()) ?? []
  const change = (key: number, patch: Partial<Row>) =>
    setRows(current => current?.map(row => (row.key === key ? { ...row, ...patch } : row)) ?? null)
  const create = () =>
    run(
      () =>
        createAiWorkItemsAction({
          workspaceSlug: slug,
          projectId,
          items: kept.map(row => ({
            name: row.name.trim(),
            descriptionHtml: row.descriptionHtml,
            priority: row.priority,
            assigneeIds: row.assigneeIds,
            labelIds: row.labelIds,
            startDate: row.startDate,
            targetDate: row.targetDate
          }))
        }),
      created => {
        onClose()
        toast.success(t('page.created', { count: created.length }), {
          action: { label: t('page.view'), onClick: () => router.push(linkto.projectIssues(slug, projectId)) }
        })
      }
    )

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className='flex max-h-[90svh] flex-col sm:max-w-3xl'>
        <DialogHeader>
          <DialogTitle>{t('page.title')}</DialogTitle>
          <DialogDescription>{t('page.description')}</DialogDescription>
        </DialogHeader>
        <div className='-mx-1 min-h-0 flex-1 overflow-y-auto px-1'>
          {rows === null ? (
            <div className='flex flex-col items-center gap-3 py-12 text-sm text-muted-foreground'>
              {failed ? (
                <Button
                  variant='secondary'
                  onClick={() => {
                    setFailed(false)
                    setAttempt(value => value + 1)
                  }}
                >
                  {t('retry')}
                </Button>
              ) : (
                <>
                  <SpinnerGapIcon className='size-5 animate-spin' />
                  {t('page.reading')}
                </>
              )}
            </div>
          ) : rows.length === 0 ? (
            <p className='py-12 text-center text-sm text-muted-foreground'>{t('page.empty')}</p>
          ) : (
            <ul className='space-y-2'>
              {rows.map(row => (
                <li key={row.key} className='flex items-start gap-3 rounded-lg border p-2.5'>
                  <Checkbox
                    checked={row.keep}
                    aria-label={row.name}
                    className='mt-2.5'
                    onCheckedChange={checked => change(row.key, { keep: checked === true })}
                  />
                  <div className='min-w-0 flex-1 space-y-1.5'>
                    <Input
                      value={row.name}
                      maxLength={255}
                      aria-label={t('page.name')}
                      disabled={!row.keep}
                      onChange={event => change(row.key, { name: event.target.value })}
                    />
                    <div className='flex flex-wrap items-center gap-1.5'>
                      <PriorityPicker
                        value={row.priority}
                        showLabel
                        disabled={!row.keep}
                        onChange={priority => change(row.key, { priority })}
                      />
                      <MembersPicker
                        members={members}
                        value={row.assigneeIds}
                        disabled={!row.keep}
                        onChange={assigneeIds => change(row.key, { assigneeIds })}
                      />
                      <LabelsPicker
                        labels={labels}
                        value={row.labelIds}
                        disabled={!row.keep}
                        onChange={labelIds => change(row.key, { labelIds })}
                      />
                      <DatePicker
                        kind='due'
                        value={row.targetDate}
                        min={row.startDate}
                        disabled={!row.keep}
                        onChange={targetDate => change(row.key, { targetDate })}
                      />
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        <DialogFooter>
          <Button variant='secondary' onClick={onClose}>
            {tc('cancel')}
          </Button>
          <Button disabled={pending || !kept.length} onClick={create}>
            {t('page.create', { count: kept.length })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
