'use client'

import { FunnelSimpleIcon, PlusIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { PriorityIcon, StateGroupIcon } from '@/components/issue/icons'
import { useDayLabel } from '@/components/issue/pickers'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Link } from '@/components/ui/custom/link'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { MemberAvatar } from '@/components/workspace/logos'
import { linkto } from '@/data/linkto'
import { useServerAction } from '@/hooks/use-server-action'
import { cn } from '@/lib/utils'
import { updateViewAction } from '@/server/web/actions/view'
import {
  ISSUE_PRIORITIES,
  STATE_GROUPS,
  WORKSPACE_DEFAULT_VIEWS,
  type MemberOption,
  type SavedViewItem,
  type StateOption,
  type WorkspaceIssueRow
} from '@/types/issue/view-schema'
import { SavedViewHeader, ViewDialog } from './saved-views'

/** Plane's workspace views: built-in lists plus saved views, work items of every project in one table. */
export function WorkspaceViews({
  slug,
  current,
  savedViews,
  view,
  filters,
  isOwner,
  issues,
  projects,
  states,
  members
}: {
  slug: string
  /** A built-in view key or the id of the saved view shown. */
  current: string
  savedViews: SavedViewItem[]
  view: SavedViewItem | null
  filters: Record<string, string[] | null>
  isOwner: boolean
  issues: WorkspaceIssueRow[]
  projects: { id: number; identifier: string; name: string }[]
  states: StateOption[]
  members: MemberOption[]
}) {
  const t = useTranslations('view')
  const ti = useTranslations('issue')
  const day = useDayLabel()
  const [creating, setCreating] = useState(false)
  const tabs = [
    ...WORKSPACE_DEFAULT_VIEWS.map(key => ({ key, label: t(`default.${key}`) })),
    ...savedViews.map(item => ({ key: String(item.id), label: item.name }))
  ]
  const projectOf = (id: number) => projects.find(project => project.id === id)

  return (
    <div className='flex min-h-0 flex-1 flex-col'>
      <nav aria-label={t('workspaceTitle')} className='flex items-center gap-1 overflow-x-auto border-b px-4'>
        {tabs.map(tab => (
          <Link
            key={tab.key}
            href={linkto.workspaceViews(slug, tab.key)}
            aria-current={tab.key === current ? 'page' : undefined}
            className={cn(
              '-mb-px border-b-2 px-3 py-2 text-sm whitespace-nowrap',
              tab.key === current
                ? 'border-primary font-medium'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            )}
          >
            {tab.label}
          </Link>
        ))}
        <Button size='sm' variant='ghost' className='ml-auto shrink-0' onClick={() => setCreating(true)}>
          <PlusIcon />
          {t('create')}
        </Button>
      </nav>
      {view && (
        <div className='flex items-center gap-2 border-b pl-4'>
          {isOwner && <SavedFilters slug={slug} view={view} filters={filters} />}
          <div className='min-w-0 flex-1'>
            <SavedViewHeader
              scope={{ slug }}
              view={view}
              isOwner={isOwner}
              basePath={linkto.workspaceViews(slug, '').replace(/\/$/, '')}
              listHref={linkto.workspaceViews(slug)}
            />
          </div>
        </div>
      )}
      <div className='min-h-0 flex-1 overflow-auto'>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className='w-24'>ID</TableHead>
              <TableHead>{ti('properties.title')}</TableHead>
              <TableHead className='w-40'>{t('project')}</TableHead>
              <TableHead className='w-40'>{ti('properties.state')}</TableHead>
              <TableHead className='w-32'>{ti('properties.priority')}</TableHead>
              <TableHead className='w-32'>{ti('properties.assignees')}</TableHead>
              <TableHead className='w-32'>{ti('properties.dueDate')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {issues.map(issue => {
              const project = projectOf(issue.projectId)
              const state = states.find(item => item.id === issue.stateId)
              const identifier = `${project?.identifier ?? '?'}-${issue.sequenceId}`
              return (
                <TableRow key={issue.id}>
                  <TableCell className='font-mono text-xs text-muted-foreground'>{identifier}</TableCell>
                  <TableCell>
                    <Link href={linkto.workItem(slug, identifier)} className='hover:underline'>
                      {issue.name}
                    </Link>
                  </TableCell>
                  <TableCell className='truncate text-sm'>{project?.name}</TableCell>
                  <TableCell>
                    {state && (
                      <span className='flex items-center gap-1.5 text-sm'>
                        <StateGroupIcon group={state.group} color={state.color} />
                        {state.name}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <span className='flex items-center gap-1.5 text-sm'>
                      <PriorityIcon priority={issue.priority} />
                      {ti(`priority.${issue.priority}`)}
                    </span>
                  </TableCell>
                  <TableCell>
                    <span className='flex -space-x-1'>
                      {issue.assigneeIds.map(id => {
                        const member = members.find(item => item.id === id)
                        return member ? <MemberAvatar key={id} name={member.name} image={member.image} /> : null
                      })}
                    </span>
                  </TableCell>
                  <TableCell className='text-sm text-muted-foreground'>
                    {issue.targetDate ? day(issue.targetDate) : ''}
                  </TableCell>
                </TableRow>
              )
            })}
            {issues.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className='py-10 text-center text-sm text-muted-foreground'>
                  {t('none')}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <p className='border-t px-4 py-1.5 text-xs text-muted-foreground'>{t('count', { count: issues.length })}</p>
      {creating && (
        <ViewDialog
          scope={{ slug }}
          view={null}
          initialFilters={filters}
          basePath={linkto.workspaceViews(slug, '').replace(/\/$/, '')}
          onClose={() => setCreating(false)}
        />
      )}
    </div>
  )
}

/** Priority and state group filters of a saved workspace view; the owner's changes are stored on the view. */
function SavedFilters({
  slug,
  view,
  filters
}: {
  slug: string
  view: SavedViewItem
  filters: Record<string, string[] | null>
}) {
  const ti = useTranslations('issue')
  const { pending, run } = useServerAction()
  const active = (filters.priority?.length ?? 0) + (filters.state_group?.length ?? 0)
  const toggle = (key: 'priority' | 'state_group', value: string) => {
    const now = filters[key] ?? []
    const next = now.includes(value) ? now.filter(item => item !== value) : [...now, value]
    run(() => updateViewAction({ slug }, view.id, { filters: { ...filters, [key]: next.length ? next : null } }))
  }
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button size='sm' variant='secondary' disabled={pending}>
            <FunnelSimpleIcon />
            {ti('filters.label')}
            {active > 0 && (
              <span className='rounded-full bg-primary px-1.5 text-[10px] text-primary-foreground'>{active}</span>
            )}
          </Button>
        }
      />
      <PopoverContent align='start' className='w-64 p-2'>
        <fieldset className='space-y-0.5'>
          <legend className='px-1 pb-1 text-xs font-medium text-muted-foreground'>{ti('filters.priority')}</legend>
          {ISSUE_PRIORITIES.map(value => (
            <label
              key={value}
              className='flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-sm hover:bg-muted'
            >
              <Checkbox
                checked={filters.priority?.includes(value) ?? false}
                onCheckedChange={() => toggle('priority', value)}
              />
              <PriorityIcon priority={value} />
              {ti(`priority.${value}`)}
            </label>
          ))}
        </fieldset>
        <fieldset className='space-y-0.5'>
          <legend className='px-1 pt-2 pb-1 text-xs font-medium text-muted-foreground'>
            {ti('filters.state_group')}
          </legend>
          {STATE_GROUPS.map(value => (
            <label
              key={value}
              className='flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-sm hover:bg-muted'
            >
              <Checkbox
                checked={filters.state_group?.includes(value) ?? false}
                onCheckedChange={() => toggle('state_group', value)}
              />
              <StateGroupIcon group={value} color='currentColor' />
              {ti(`stateGroup.${value}`)}
            </label>
          ))}
        </fieldset>
      </PopoverContent>
    </Popover>
  )
}
