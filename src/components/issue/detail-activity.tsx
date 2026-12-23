'use client'

import { ArrowRightIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useEffect, useState, type ReactNode } from 'react'
import { MemberAvatar } from '@/components/workspace/logos'
import { getErrorMessage } from '@/data/i18n/config'
import type { ViewOptions } from '@/lib/issue/view'
import { listIssueHistoryAction } from '@/server/web/actions/issue'
import type { IssueActivityView, IssueRow, IssueVersionView } from '@/types/issue/view-schema'
import { StateGroupIcon } from './icons'
import { useDayLabel } from './pickers'
import { RelativeTime } from './relative-time'
import { formatEstimateValue } from '@/lib/estimate/value'

/** "2 days", "3 hours", "5 minutes": the largest whole unit of a duration. */
function useDuration() {
  const t = useTranslations('issue.detail')
  return (ms: number) => {
    const minutes = Math.floor(ms / 60_000)
    if (minutes < 1) return t('durationUnderMinute')
    if (minutes < 60) return t('durationMinutes', { count: minutes })
    const hours = Math.floor(minutes / 60)
    if (hours < 24) return t('durationHours', { count: hours })
    return t('durationDays', { count: Math.floor(hours / 24) })
  }
}

function StateChip({ options, id, name }: { options: ViewOptions; id: number | null; name: string }) {
  const state = options.states.find(item => item.id === id) ?? options.states.find(item => item.name === name)
  return (
    <span className='inline-flex items-center gap-1 font-medium text-foreground'>
      {state && <StateGroupIcon group={state.group} color={state.color} className='size-3.5' />}
      {state?.name ?? name}
    </span>
  )
}

/**
 * Transition tab: every state change with who made it, and how
 * long the work item had stayed in the state it left.
 */
export function TransitionList({
  activity,
  options,
  createdAt,
  newestFirst
}: {
  activity: IssueActivityView[]
  options: ViewOptions
  createdAt: string
  newestFirst: boolean
}) {
  const t = useTranslations('issue.detail')
  const duration = useDuration()
  const moves = activity
    .filter(entry => entry.field === 'state')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((entry, index, list) => ({
      entry,
      spent: new Date(entry.createdAt).getTime() - new Date(index ? list[index - 1].createdAt : createdAt).getTime()
    }))
  if (newestFirst) moves.reverse()
  if (!moves.length) return <p className='text-sm text-muted-foreground'>{t('noTransitions')}</p>
  return (
    <ol className='space-y-3'>
      {moves.map(({ entry, spent }) => (
        <li key={entry.id} className='flex items-start gap-2 text-sm text-muted-foreground'>
          <MemberAvatar name={entry.actor?.name ?? '?'} image={entry.actor?.image} className='mt-0.5' />
          <div className='min-w-0 flex-1 space-y-0.5'>
            <p className='flex flex-wrap items-center gap-x-1.5'>
              <span className='font-medium text-foreground'>{entry.actor?.name ?? t('formerMember')}</span>
              <StateChip options={options} id={entry.oldIdentifier} name={entry.oldValue ?? ''} />
              <ArrowRightIcon aria-label={t('movedTo')} className='size-3.5' />
              <StateChip options={options} id={entry.newIdentifier} name={entry.newValue ?? ''} />
              <span className='text-xs'>
                · <RelativeTime at={entry.createdAt} />
              </span>
            </p>
            <p className='text-xs'>{t('spentIn', { duration: duration(spent), state: entry.oldValue ?? '' })}</p>
          </div>
        </li>
      ))}
    </ol>
  )
}

type Change = { field: string; before: ReactNode; after: ReactNode }

/**
 * Lancity's History tab: the saved property snapshots (`issue_versions`) and what changed from the version before.
 * Saves by the same person within 10 minutes share one version.
 */
export function HistoryList({
  scope,
  issueId,
  options,
  projectIssues,
  identifier,
  newestFirst
}: {
  scope: { slug: string; projectId: number }
  issueId: number
  options: ViewOptions
  projectIssues: IssueRow[]
  identifier: string
  newestFirst: boolean
}) {
  const t = useTranslations('issue')
  const tp = useTranslations('issue.priority')
  const te = useTranslations('errors')
  const day = useDayLabel()
  const [versions, setVersions] = useState<IssueVersionView[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [parents, setParents] = useState<{ id: number; sequenceId: number; name: string }[]>([])

  useEffect(() => {
    let live = true
    void listIssueHistoryAction(scope, issueId).then(result => {
      if (!live) return
      if (result.ok) {
        setVersions(result.data.versions)
        setParents(result.data.parents)
      } else setError(getErrorMessage(te, result.error))
    })
    return () => {
      live = false
    }
    // `scope` is a new object on every render; its fields are what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope.slug, scope.projectId, issueId, te])

  if (error) return <p className='text-sm text-destructive'>{error}</p>
  if (!versions) return <p className='text-sm text-muted-foreground'>{t('detail.loadingHistory')}</p>
  if (!versions.length) return <p className='text-sm text-muted-foreground'>{t('detail.noHistory')}</p>

  const none = <span className='text-muted-foreground'>{t('detail.noValue')}</span>
  const names = (ids: number[], list: { id: number; name: string }[] | undefined) =>
    ids.length ? ids.map(id => list?.find(item => item.id === id)?.name ?? `#${id}`).join(', ') : none
  const members = options.members.map(member => ({ id: member.id, name: member.name }))
  const parentName = (id: number | null) => {
    const parent = parents.find(item => item.id === id) ?? projectIssues.find(item => item.id === id)
    return id === null ? none : parent ? `${identifier.split('-')[0]}-${parent.sequenceId} ${parent.name}` : `#${id}`
  }
  const changes = (now: IssueVersionView, before: IssueVersionView): Change[] => {
    const list: Change[] = []
    const add = (field: string, a: unknown, b: unknown, show: (version: IssueVersionView) => ReactNode) => {
      if (JSON.stringify(a) !== JSON.stringify(b)) list.push({ field, before: show(before), after: show(now) })
    }
    add(t('properties.title'), now.name, before.name, version => version.name)
    add(t('properties.state'), now.stateId, before.stateId, version =>
      version.stateId ? <StateChip options={options} id={version.stateId} name={`#${version.stateId}`} /> : none
    )
    add(t('properties.priority'), now.priority, before.priority, version => tp(version.priority))
    add(t('properties.assignees'), [...now.assigneeIds].sort(), [...before.assigneeIds].sort(), version =>
      names(version.assigneeIds, members)
    )
    add(t('properties.labels'), [...now.labelIds].sort(), [...before.labelIds].sort(), version =>
      names(version.labelIds, options.labels)
    )
    add(t('properties.startDate'), now.startDate, before.startDate, version =>
      version.startDate ? day(version.startDate, true) : none
    )
    add(t('properties.dueDate'), now.targetDate, before.targetDate, version =>
      version.targetDate ? day(version.targetDate, true) : none
    )
    add(t('properties.parent'), now.parentId, before.parentId, version => parentName(version.parentId))
    add(t('properties.estimate'), now.estimatePointId, before.estimatePointId, version =>
      version.estimatePointId
        ? (() => {
            const point = options.estimate?.points.find(item => item.id === version.estimatePointId)
            return point ? formatEstimateValue(options.estimate?.type, point.value) : none
          })()
        : none
    )
    add(t('cycle'), now.cycleId, before.cycleId, version =>
      version.cycleId ? (options.cycles?.find(cycle => cycle.id === version.cycleId)?.name ?? none) : none
    )
    add(t('modules'), [...now.moduleIds].sort(), [...before.moduleIds].sort(), version =>
      names(version.moduleIds, options.modules)
    )
    return list
  }

  // The list comes newest first; each version is compared with the one saved before it.
  const rows = versions.map((version, index) => ({ version, older: versions[index + 1] }))
  if (!newestFirst) rows.reverse()
  return (
    <ol className='space-y-3'>
      {rows.map(({ version, older }) => {
        const owner = options.members.find(member => member.id === version.ownedById)
        const diff = older ? changes(version, older) : []
        return (
          <li key={version.id} className='space-y-1.5 rounded-lg border bg-card px-3 py-2 text-sm'>
            <p className='flex flex-wrap items-center gap-x-1.5 text-muted-foreground'>
              <MemberAvatar name={owner?.name ?? '?'} image={owner?.image} />
              <span className='font-medium text-foreground'>{owner?.name ?? t('detail.formerMember')}</span>
              <span>{older ? t('detail.versionSaved') : t('detail.firstVersion')}</span>
              <span className='text-xs'>
                · <RelativeTime at={version.savedAt} />
              </span>
            </p>
            {older &&
              (diff.length ? (
                <dl className='grid grid-cols-[minmax(6rem,auto)_1fr] gap-x-3 gap-y-1 text-xs'>
                  {diff.map(change => (
                    <div key={change.field} className='contents'>
                      <dt className='text-muted-foreground'>{change.field}</dt>
                      <dd className='flex min-w-0 flex-wrap items-center gap-1.5'>
                        <span className='line-through decoration-muted-foreground/60'>{change.before}</span>
                        <ArrowRightIcon
                          className='size-3 shrink-0 text-muted-foreground'
                          aria-label={t('detail.movedTo')}
                        />
                        <span>{change.after}</span>
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className='text-xs text-muted-foreground'>{t('detail.noChanges')}</p>
              ))}
          </li>
        )
      })}
    </ol>
  )
}
