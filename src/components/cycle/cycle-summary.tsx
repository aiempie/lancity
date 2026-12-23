'use client'

import { PencilSimpleIcon, PlusIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { CycleReviewButton } from '@/components/ai/planner/cycle-review'
import { useIssueView } from '@/components/issue/view-context'
import { OptionPicker, useDayLabel } from '@/components/issue/pickers'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useServerAction } from '@/hooks/use-server-action'
import { addCycleIssuesAction } from '@/server/web/actions/cycle'
import { getProjectIssuesAction } from '@/server/web/actions/issue'
import type { CycleView, IssueRow } from '@/types/issue/view-schema'
import { CycleDialog } from './cycle-list'

/** Cycle header: dates, status, progress of its work items, and the "Add existing work item" picker. */
export function CycleSummary({ cycle }: { cycle: CycleView }) {
  const t = useTranslations('cycle')
  const tc = useTranslations('common')
  const day = useDayLabel()
  const { slug, project, issues, canEdit, identifierOf } = useIssueView()
  const { run } = useServerAction()
  const [editing, setEditing] = useState(false)
  const [projectIssues, setProjectIssues] = useState<{ projectId: number; rows: IssueRow[] } | null>(null)
  const scope = { slug, projectId: project.id }
  const done = cycle.completedIssues + cycle.cancelledIssues
  const percent = cycle.totalIssues ? Math.round((done / cycle.totalIssues) * 100) : 0
  const closed = cycle.status === 'COMPLETED'
  const inCycle = new Set(issues.map(issue => issue.id))
  const candidates = (projectIssues?.projectId === project.id ? projectIssues.rows : []).filter(
    issue => issue.id > 0 && issue.cycleId !== cycle.id && !inCycle.has(issue.id)
  )

  return (
    <div className='flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-2 text-sm'>
      <span className='text-muted-foreground'>
        {cycle.startDate && cycle.endDate
          ? `${day(cycle.startDate, true)} – ${day(cycle.endDate, true)}`
          : t('noDates')}
      </span>
      <Badge variant='secondary' className='rounded-md px-1.5'>
        {t(`status.${cycle.status}`)}
      </Badge>
      <div className='flex items-center gap-2' title={t('progress', { done, total: cycle.totalIssues })}>
        <div className='h-1.5 w-32 overflow-hidden rounded-full bg-muted'>
          <div className='h-full rounded-full bg-primary' style={{ width: `${percent}%` }} />
        </div>
        <span className='text-xs text-muted-foreground'>{t('progress', { done, total: cycle.totalIssues })}</span>
      </div>
      {canEdit && (
        <div className='ml-auto flex items-center gap-2'>
          {!closed && (
            <OptionPicker
              appearance='chip'
              label={t('addExisting')}
              searchPlaceholder={t('searchWorkItems')}
              selected={[]}
              onOpenChange={open => {
                if (!open) return
                setProjectIssues(null)
                run(
                  () => getProjectIssuesAction(scope),
                  rows => setProjectIssues({ projectId: project.id, rows })
                )
              }}
              onChange={([id]) => run(() => addCycleIssuesAction(scope, cycle.id, [Number(id)]))}
              items={candidates.map(issue => ({
                value: String(issue.id),
                label: `${identifierOf(issue)} ${issue.name}`
              }))}
              trigger={
                <>
                  <PlusIcon className='size-3' />
                  {t('addExisting')}
                </>
              }
            />
          )}
          <CycleReviewButton slug={slug} projectId={project.id} cycleId={cycle.id} cycleName={cycle.name} />
          <Button size='sm' variant='secondary' onClick={() => setEditing(true)}>
            <PencilSimpleIcon />
            {tc('edit')}
          </Button>
        </div>
      )}
      {editing && <CycleDialog scope={scope} cycle={cycle} onClose={() => setEditing(false)} />}
    </div>
  )
}
