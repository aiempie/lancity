'use client'

import {
  CalendarDotsIcon,
  ChartBarHorizontalIcon,
  FunnelSimpleIcon,
  KanbanIcon,
  ListBulletsIcon,
  PlusIcon,
  SlidersHorizontalIcon,
  TableIcon,
  XIcon
} from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { SelectField } from '@/components/ui/custom/select-field'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { MemberAvatar } from '@/components/workspace/logos'
import { NONE_GROUP, parseDateFilter } from '@/lib/issue/view'
import { cn } from '@/lib/utils'
import {
  ISSUE_DATE_FILTER_KEYS,
  ISSUE_DISPLAY_PROPERTIES,
  ISSUE_FILTER_KEYS,
  ISSUE_GROUP_BY,
  ISSUE_LAYOUTS,
  ISSUE_ORDER_BY,
  ISSUE_PRIORITIES,
  RELATIVE_DATE_FILTERS,
  STATE_GROUPS,
  type IssueDateFilterKey,
  type IssueFilterKey,
  type IssueLayout
} from '@/types/issue/view-schema'
import { CreateIssueDialog } from './create-issue-dialog'
import { PriorityIcon, StateGroupIcon } from './icons'
import { useDayLabel } from './pickers'
import { CalendarLayout } from './layouts/calendar'
import { GanttLayout } from './layouts/gantt'
import { KanbanLayout } from './layouts/kanban'
import { ListLayout } from './layouts/list'
import { SpreadsheetLayout } from './layouts/spreadsheet'
import { useIssueView } from './view-context'

const GROUP_KEYS = {
  state: 'state',
  'state_detail.group': 'state_detail_group',
  priority: 'priority',
  labels: 'labels',
  assignees: 'assignees',
  created_by: 'created_by'
} as const satisfies Record<(typeof ISSUE_GROUP_BY)[number], string>
const ORDER_KEYS = {
  sort_order: 'sort_order',
  '-created_at': 'created_at',
  '-updated_at': 'updated_at',
  start_date: 'start_date',
  target_date: 'target_date',
  '-priority': 'priority'
} as const satisfies Record<(typeof ISSUE_ORDER_BY)[number], string>

const LAYOUT_ICONS: Record<IssueLayout, ReactNode> = {
  list: <ListBulletsIcon />,
  kanban: <KanbanIcon />,
  spreadsheet: <TableIcon />,
  calendar: <CalendarDotsIcon />,
  gantt_chart: <ChartBarHorizontalIcon />
}

/** Right side of the page header: layouts, filters, display options and the create button, like Plane. */
export function IssueViewControls() {
  const t = useTranslations('issue')
  const { settings, updateSettings, canEdit, openCreate } = useIssueView()
  const layout = settings.displayFilters.layout
  return (
    <>
      <div role='group' aria-label={t('layout.label')} className='hidden items-center rounded-md border p-0.5 sm:flex'>
        {ISSUE_LAYOUTS.map(value => (
          <Tooltip key={value}>
            <TooltipTrigger
              render={
                <button
                  type='button'
                  aria-label={t(`layout.${value}`)}
                  aria-pressed={layout === value}
                  onClick={() => updateSettings({ displayFilters: { layout: value } })}
                  className={cn(
                    'flex size-7 items-center justify-center rounded [&_svg]:size-4',
                    layout === value ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {LAYOUT_ICONS[value]}
                </button>
              }
            />
            <TooltipContent>{t(`layout.${value}`)}</TooltipContent>
          </Tooltip>
        ))}
      </div>
      <SelectField
        aria-label={t('layout.label')}
        className='w-32 sm:hidden'
        value={layout}
        onValueChange={value => updateSettings({ displayFilters: { layout: value as IssueLayout } })}
        items={ISSUE_LAYOUTS.map(value => ({ value, label: t(`layout.${value}`) }))}
      />
      <FiltersMenu />
      <DisplayMenu />
      {canEdit && (
        <Button size='sm' onClick={() => openCreate()}>
          <PlusIcon />
          <span className='hidden md:inline'>{t('add')}</span>
          <span className='sr-only md:hidden'>{t('createTitle')}</span>
        </Button>
      )}
    </>
  )
}

function FiltersMenu() {
  const t = useTranslations('issue')
  const { settings, updateSettings, options } = useIssueView()
  const [query, setQuery] = useState('')
  const filters = settings.filters
  const active = ISSUE_FILTER_KEYS.reduce((sum, key) => sum + (filters[key]?.length ?? 0), 0)
  const needle = query.trim().toLowerCase()

  const toggle = (key: IssueFilterKey, value: string) => {
    const current = filters[key] ?? []
    const next = current.includes(value) ? current.filter(item => item !== value) : [...current, value]
    updateSettings({ filters: { [key]: next.length ? next : null } })
  }
  const sections: {
    key: Exclude<IssueFilterKey, IssueDateFilterKey>
    items: { value: string; label: string; icon?: ReactNode }[]
  }[] = [
    {
      key: 'priority',
      items: ISSUE_PRIORITIES.map(value => ({
        value,
        label: t(`priority.${value}`),
        icon: <PriorityIcon priority={value} />
      }))
    },
    {
      key: 'state_group',
      items: STATE_GROUPS.map(value => ({
        value,
        label: t(`stateGroup.${value}`),
        icon: <StateGroupIcon group={value} color='currentColor' />
      }))
    },
    {
      key: 'state',
      items: options.states.map(state => ({
        value: String(state.id),
        label: state.name,
        icon: <StateGroupIcon group={state.group} color={state.color} />
      }))
    },
    {
      key: 'assignees',
      items: [
        ...options.members.map(member => ({
          value: String(member.id),
          label: member.name,
          icon: <MemberAvatar name={member.name} image={member.image} />
        })),
        { value: NONE_GROUP, label: t('noAssignee') }
      ]
    },
    {
      key: 'labels',
      items: [
        ...options.labels.map(label => ({
          value: String(label.id),
          label: label.name,
          icon: <span aria-hidden className='size-2 rounded-full' style={{ backgroundColor: label.color }} />
        })),
        { value: NONE_GROUP, label: t('noLabel') }
      ]
    },
    {
      key: 'created_by',
      items: options.members.map(member => ({
        value: String(member.id),
        label: member.name,
        icon: <MemberAvatar name={member.name} image={member.image} />
      }))
    }
  ]

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button size='sm' variant='secondary'>
            <FunnelSimpleIcon />
            <span className='hidden md:inline'>{t('filters.label')}</span>
            {active > 0 && (
              <span className='rounded-full bg-primary px-1.5 text-[10px] text-primary-foreground'>{active}</span>
            )}
          </Button>
        }
      />
      <PopoverContent align='end' className='max-h-[70vh] w-72 overflow-y-auto p-2'>
        <Input
          type='search'
          value={query}
          onChange={event => setQuery(event.target.value)}
          placeholder={t('filters.search')}
          aria-label={t('filters.search')}
          className='h-7'
        />
        {sections.map(section => {
          const items = section.items.filter(item => !needle || item.label.toLowerCase().includes(needle))
          if (!items.length) return null
          return (
            <fieldset key={section.key} className='space-y-0.5'>
              <legend className='px-1 pt-2 pb-1 text-xs font-medium text-muted-foreground'>
                {t(`filters.${section.key}`)}
              </legend>
              {items.map(item => {
                const id = `filter-${section.key}-${item.value}`
                return (
                  <label
                    key={item.value}
                    htmlFor={id}
                    className='flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-sm hover:bg-muted'
                  >
                    <Checkbox
                      id={id}
                      checked={filters[section.key]?.includes(item.value) ?? false}
                      onCheckedChange={() => toggle(section.key, item.value)}
                    />
                    {item.icon}
                    <span className='truncate'>{item.label}</span>
                  </label>
                )
              })}
            </fieldset>
          )
        })}
        {ISSUE_DATE_FILTER_KEYS.map(key => (
          <DateFilterSection key={key} filterKey={key} />
        ))}
      </PopoverContent>
    </Popover>
  )
}

/** Plane's date filters: relative presets plus a custom range ("on or after", "on or before"). */
function DateFilterSection({ filterKey }: { filterKey: IssueDateFilterKey }) {
  const t = useTranslations('issue')
  const { settings, updateSettings } = useIssueView()
  const values = settings.filters[filterKey] ?? []
  const set = (next: string[]) => updateSettings({ filters: { [filterKey]: next.length ? next : null } })
  const custom = (type: 'after' | 'before') =>
    values.find(value => /^\d{4}-\d{2}-\d{2};/.test(value) && value.endsWith(`;${type}`))
  const setCustom = (type: 'after' | 'before', day: string) =>
    set([
      ...values.filter(value => !(/^\d{4}-\d{2}-\d{2};/.test(value) && value.endsWith(`;${type}`))),
      ...(day ? [`${day};${type}`] : [])
    ])
  return (
    <fieldset className='space-y-0.5'>
      <legend className='px-1 pt-2 pb-1 text-xs font-medium text-muted-foreground'>{t(`filters.${filterKey}`)}</legend>
      {RELATIVE_DATE_FILTERS.map(value => {
        const id = `filter-${filterKey}-${value}`
        return (
          <label
            key={value}
            htmlFor={id}
            className='flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-sm hover:bg-muted'
          >
            <Checkbox
              id={id}
              checked={values.includes(value)}
              onCheckedChange={checked => set(checked ? [...values, value] : values.filter(item => item !== value))}
            />
            {t(`filters.relative.${value.split(';').slice(0, 2).join('_') as RelativeKey}`)}
          </label>
        )
      })}
      <div className='grid grid-cols-2 gap-1.5 px-1 pt-1'>
        {(['after', 'before'] as const).map(type => (
          <label key={type} className='space-y-0.5 text-xs text-muted-foreground'>
            {t(`filters.${type}`)}
            <Input
              type='date'
              className='h-7 text-xs'
              value={custom(type)?.split(';')[0] ?? ''}
              onChange={event => setCustom(type, event.target.value)}
            />
          </label>
        ))}
      </div>
    </fieldset>
  )
}

type RelativeKey =
  '1_weeks_after' | '2_weeks_after' | '1_months_after' | '1_weeks_before' | '2_weeks_before' | '1_months_before'

function DisplayMenu() {
  const t = useTranslations('issue')
  const { settings, updateSettings } = useIssueView()
  const display = settings.displayFilters
  const grouped = display.layout === 'list' || display.layout === 'kanban'
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button size='sm' variant='secondary'>
            <SlidersHorizontalIcon />
            <span className='hidden md:inline'>{t('display.label')}</span>
          </Button>
        }
      />
      <PopoverContent align='end' className='w-80 space-y-3'>
        {display.layout === 'kanban' && (
          <div className='space-y-1'>
            <p className='text-xs font-medium text-muted-foreground'>{t('display.subGroupBy')}</p>
            <SelectField
              aria-label={t('display.subGroupBy')}
              value={display.sub_group_by ?? ''}
              onValueChange={value =>
                updateSettings({
                  displayFilters: { sub_group_by: value ? (value as typeof display.sub_group_by) : null }
                })
              }
              items={[
                { value: '', label: t('display.noGrouping') },
                ...ISSUE_GROUP_BY.filter(value => value !== (display.group_by ?? 'state')).map(value => ({
                  value,
                  label: t(`display.group.${GROUP_KEYS[value]}`)
                }))
              ]}
            />
          </div>
        )}
        {grouped && (
          <div className='space-y-1'>
            <p className='text-xs font-medium text-muted-foreground'>{t('display.groupBy')}</p>
            <SelectField
              aria-label={t('display.groupBy')}
              value={display.group_by ?? (display.layout === 'kanban' ? 'state' : '')}
              onValueChange={value => {
                const group = value ? (value as typeof display.group_by) : null
                // Swimlanes can't use the grouping of the columns.
                updateSettings({
                  displayFilters: { group_by: group, ...(display.sub_group_by === group && { sub_group_by: null }) }
                })
              }}
              items={[
                ...(display.layout === 'kanban' ? [] : [{ value: '', label: t('display.noGrouping') }]),
                ...ISSUE_GROUP_BY.map(value => ({ value, label: t(`display.group.${GROUP_KEYS[value]}`) }))
              ]}
            />
          </div>
        )}
        <div className='space-y-1'>
          <p className='text-xs font-medium text-muted-foreground'>{t('display.orderBy')}</p>
          <SelectField
            aria-label={t('display.orderBy')}
            value={display.order_by}
            onValueChange={value => updateSettings({ displayFilters: { order_by: value as typeof display.order_by } })}
            items={ISSUE_ORDER_BY.map(value => ({ value, label: t(`display.order.${ORDER_KEYS[value]}`) }))}
          />
        </div>
        <div className='space-y-1.5'>
          <label className='flex items-center gap-2 text-sm'>
            <Checkbox
              checked={display.sub_issue}
              onCheckedChange={checked => updateSettings({ displayFilters: { sub_issue: Boolean(checked) } })}
            />
            {t('display.showSubIssues')}
          </label>
          {grouped && (
            <label className='flex items-center gap-2 text-sm'>
              <Checkbox
                checked={display.show_empty_groups}
                onCheckedChange={checked => updateSettings({ displayFilters: { show_empty_groups: Boolean(checked) } })}
              />
              {t('display.showEmptyGroups')}
            </label>
          )}
        </div>
        <div className='space-y-1.5'>
          <p className='text-xs font-medium text-muted-foreground'>{t('display.properties')}</p>
          <div className='flex flex-wrap gap-1'>
            {ISSUE_DISPLAY_PROPERTIES.map(key => {
              const on = settings.displayProperties[key]
              return (
                <button
                  key={key}
                  type='button'
                  aria-pressed={on}
                  onClick={() => updateSettings({ displayProperties: { [key]: !on } })}
                  className={cn(
                    'rounded-md border px-2 py-0.5 text-xs',
                    on ? 'border-primary bg-primary/10 text-foreground' : 'text-muted-foreground hover:bg-muted'
                  )}
                >
                  {t(`display.property.${key}`)}
                </button>
              )
            })}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}

/** Chips of the active filters under the header, each removable, with "clear all". */
function AppliedFilters() {
  const t = useTranslations('issue')
  const { settings, updateSettings, options } = useIssueView()
  const dayLabel = useDayLabel()
  const chips = ISSUE_FILTER_KEYS.flatMap(key =>
    (settings.filters[key] ?? []).map(value => {
      let label = value
      const date = ISSUE_DATE_FILTER_KEYS.includes(key as IssueDateFilterKey) ? parseDateFilter(value) : null
      if (date && /^\d{4}/.test(value)) label = `${t(`filters.${date.type}`)} ${dayLabel(date.day, true)}`
      else if (date) label = t(`filters.relative.${value.split(';').slice(0, 2).join('_') as RelativeKey}`)
      else if (key === 'priority') label = t(`priority.${value as (typeof ISSUE_PRIORITIES)[number]}`)
      else if (key === 'state_group') label = t(`stateGroup.${value as (typeof STATE_GROUPS)[number]}`)
      else if (key === 'state') label = options.states.find(state => String(state.id) === value)?.name ?? value
      else if (key === 'labels')
        label =
          value === NONE_GROUP ? t('noLabel') : (options.labels.find(item => String(item.id) === value)?.name ?? value)
      else
        label =
          value === NONE_GROUP
            ? t('noAssignee')
            : (options.members.find(item => String(item.id) === value)?.name ?? t('unknownMember'))
      return { key, value, label }
    })
  )
  if (!chips.length) return null
  const remove = (key: IssueFilterKey, value: string) => {
    const next = (settings.filters[key] ?? []).filter(item => item !== value)
    updateSettings({ filters: { [key]: next.length ? next : null } })
  }
  return (
    <div className='flex flex-wrap items-center gap-1.5 border-b px-3 py-1.5'>
      {chips.map(chip => (
        <span
          key={`${chip.key}-${chip.value}`}
          className='flex items-center gap-1 rounded-md border bg-muted/40 px-1.5 py-0.5 text-xs'
        >
          <span className='text-muted-foreground'>{t(`filters.${chip.key}`)}:</span>
          {chip.label}
          <button
            type='button'
            aria-label={t('filters.remove', { value: chip.label })}
            onClick={() => remove(chip.key, chip.value)}
            className='rounded hover:bg-muted'
          >
            <XIcon className='size-3' />
          </button>
        </span>
      ))}
      <Button
        size='xs'
        variant='ghost'
        onClick={() => updateSettings({ filters: Object.fromEntries(ISSUE_FILTER_KEYS.map(key => [key, null])) })}
      >
        {t('clearFilters')}
      </Button>
    </div>
  )
}

/** The chosen layout under the header, with the active filters and the create dialog. */
export function IssueLayoutView() {
  const { settings } = useIssueView()
  const layout = settings.displayFilters.layout
  return (
    <>
      <AppliedFilters />
      {layout === 'list' && <ListLayout />}
      {layout === 'kanban' && <KanbanLayout />}
      {layout === 'spreadsheet' && <SpreadsheetLayout />}
      {layout === 'calendar' && <CalendarLayout />}
      {layout === 'gantt_chart' && <GanttLayout />}
      <CreateIssueDialog />
    </>
  )
}
