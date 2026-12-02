'use client'

import { useFormatter, useTranslations } from 'next-intl'
import type { ReactNode } from 'react'
import { Link } from '@/components/ui/custom/link'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'
import type { IssueDisplayProperty, IssueRow } from '@/types/issue/view-schema'
import { IssueMenu, QuickAdd } from '../issue-parts'
import { DatePicker, EstimatePicker, LabelsPicker, MembersPicker, PriorityPicker, StatePicker } from '../pickers'
import { useIssueView } from '../view-context'
import { EmptyIssues } from './empty'

type Column = { key: IssueDisplayProperty; title: string; width: string; cell: (issue: IssueRow) => ReactNode }

/** Plane's spreadsheet: one row per issue, one column per displayed property, every cell editable in place. */
export function SpreadsheetLayout() {
  const t = useTranslations('issue')
  const format = useFormatter()
  const { visible, settings, options, updateIssue, canEdit, identifierOf, peekHrefOf } = useIssueView()
  const show = settings.displayProperties
  const editable = (issue: IssueRow) => canEdit && issue.id > 0
  const timestamp = (value: string) =>
    format.dateTime(new Date(value), { day: 'numeric', month: 'short', year: 'numeric' })
  const count = (value: number) => <span className='px-2 text-xs text-muted-foreground'>{value || '–'}</span>

  const columns: Column[] = [
    {
      key: 'state',
      title: t('properties.state'),
      width: 'w-40',
      cell: issue => (
        <StatePicker
          appearance='cell'
          states={options.states}
          value={issue.stateId}
          disabled={!editable(issue)}
          onChange={stateId => updateIssue(issue, { stateId })}
        />
      )
    },
    {
      key: 'priority',
      title: t('properties.priority'),
      width: 'w-36',
      cell: issue => (
        <PriorityPicker
          appearance='cell'
          value={issue.priority}
          disabled={!editable(issue)}
          onChange={priority => updateIssue(issue, { priority })}
        />
      )
    },
    {
      key: 'assignee',
      title: t('properties.assignees'),
      width: 'w-44',
      cell: issue => (
        <MembersPicker
          appearance='cell'
          members={options.members}
          value={issue.assigneeIds}
          disabled={!editable(issue)}
          onChange={assigneeIds => updateIssue(issue, { assigneeIds })}
        />
      )
    },
    {
      key: 'labels',
      title: t('properties.labels'),
      width: 'w-48',
      cell: issue => (
        <LabelsPicker
          appearance='cell'
          labels={options.labels}
          value={issue.labelIds}
          disabled={!editable(issue)}
          onChange={labelIds => updateIssue(issue, { labelIds })}
        />
      )
    },
    {
      key: 'start_date',
      title: t('properties.startDate'),
      width: 'w-36',
      cell: issue => (
        <DatePicker
          appearance='cell'
          kind='start'
          value={issue.startDate}
          max={issue.targetDate}
          disabled={!editable(issue)}
          onChange={startDate => updateIssue(issue, { startDate })}
        />
      )
    },
    {
      key: 'due_date',
      title: t('properties.dueDate'),
      width: 'w-36',
      cell: issue => (
        <DatePicker
          appearance='cell'
          kind='due'
          value={issue.targetDate}
          min={issue.startDate}
          disabled={!editable(issue)}
          onChange={targetDate => updateIssue(issue, { targetDate })}
        />
      )
    },
    ...(options.estimate
      ? [
          {
            key: 'estimate' as const,
            title: t('properties.estimate'),
            width: 'w-32',
            cell: (issue: IssueRow) => (
              <EstimatePicker
                appearance='cell'
                estimate={options.estimate!}
                value={issue.estimatePointId}
                disabled={!editable(issue)}
                onChange={estimatePointId => updateIssue(issue, { estimatePointId })}
              />
            )
          }
        ]
      : []),
    {
      key: 'sub_issue_count',
      title: t('properties.subIssues'),
      width: 'w-28',
      cell: issue => count(issue.subIssuesCount)
    },
    { key: 'link', title: t('properties.links'), width: 'w-24', cell: issue => count(issue.linkCount) },
    {
      key: 'attachment_count',
      title: t('properties.attachments'),
      width: 'w-28',
      cell: issue => count(issue.attachmentCount)
    },
    {
      key: 'created_on',
      title: t('properties.createdOn'),
      width: 'w-36',
      cell: issue => <span className='px-2 text-xs text-muted-foreground'>{timestamp(issue.createdAt)}</span>
    },
    {
      key: 'updated_on',
      title: t('properties.updatedOn'),
      width: 'w-36',
      cell: issue => <span className='px-2 text-xs text-muted-foreground'>{timestamp(issue.updatedAt)}</span>
    }
  ]
  const shown = columns.filter(column => show[column.key])

  if (!visible.length) return <EmptyIssues />

  return (
    <div className='min-h-0 flex-1 overflow-auto'>
      {/* The outer div scrolls, so the table container stays visible and the sticky header and first column follow it. */}
      <Table containerClassName='overflow-visible' className='w-max min-w-full border-separate border-spacing-0'>
        <TableHeader className='sticky top-0 z-20 bg-background'>
          <TableRow className='hover:bg-transparent'>
            <TableHead className='sticky left-0 z-10 h-auto w-96 border-r border-b bg-background px-3 py-2 text-xs text-muted-foreground'>
              {t('properties.workItems')}
            </TableHead>
            {shown.map(column => (
              <TableHead
                key={column.key}
                className={cn('h-auto border-r border-b py-2 text-xs text-muted-foreground', column.width)}
              >
                {column.title}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {visible.map(issue => (
            <TableRow key={issue.id} className={cn('group hover:bg-transparent', issue.id < 0 && 'opacity-60')}>
              <TableCell className='sticky left-0 z-10 w-96 max-w-96 border-r border-b bg-background px-3 py-1 group-hover:bg-muted'>
                <div className='flex items-center gap-2'>
                  {show.key && (
                    <span className='w-16 shrink-0 font-mono text-xs text-muted-foreground'>
                      {issue.id < 0 ? '…' : identifierOf(issue)}
                    </span>
                  )}
                  {issue.id < 0 ? (
                    <span className='truncate'>{issue.name}</span>
                  ) : (
                    <Link href={peekHrefOf(issue)} scroll={false} className='min-w-0 flex-1 truncate hover:underline'>
                      {issue.name}
                    </Link>
                  )}
                  <IssueMenu
                    issue={issue}
                    className='opacity-0 group-focus-within:opacity-100 group-hover:opacity-100'
                  />
                </div>
              </TableCell>
              {shown.map(column => (
                <TableCell key={column.key} className={cn('border-r border-b p-0', column.width)}>
                  {column.cell(issue)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <QuickAdd defaults={{}} className='sticky left-0 w-96 border-r' />
    </div>
  )
}
