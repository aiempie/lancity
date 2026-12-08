'use client'

import {
  CalendarBlankIcon,
  CalendarCheckIcon,
  CheckIcon,
  TagIcon,
  TriangleIcon,
  UserCircleIcon,
  XIcon
} from '@phosphor-icons/react'
import { format as formatDate, parseISO } from 'date-fns'
import { useFormatter, useTranslations } from 'next-intl'
import { useState, type ReactNode } from 'react'
import { PriorityIcon, StateGroupIcon } from '@/components/issue/icons'
import { Calendar } from '@/components/ui/calendar'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Button } from '@/components/ui/button'
import { MemberAvatar } from '@/components/workspace/logos'
import { cn } from '@/lib/utils'
import {
  ISSUE_PRIORITIES,
  type EstimateView,
  type IssuePriority,
  type LabelOption,
  type MemberOption,
  type StateOption
} from '@/types/issue/view-schema'
import { formatEstimateValue } from '@/lib/estimate/value'

/**
 * How a picker's trigger looks: `chip` is the bordered pill of list and board rows, `cell` fills a spreadsheet cell,
 * `field` is a full-width control in forms and the issue detail sidebar.
 */
export type PickerAppearance = 'chip' | 'cell' | 'field'

const triggerClass: Record<PickerAppearance, string> = {
  chip: 'h-6 max-w-48 gap-1 rounded-md border px-1.5 text-xs hover:bg-muted',
  cell: 'h-full min-h-9 w-full gap-1.5 px-2 text-xs hover:bg-muted',
  field: 'h-8 w-full gap-1.5 rounded-md px-2 text-sm hover:bg-muted'
}

export type PickerItem = { value: string; label: string; icon?: ReactNode; keywords?: string[] }

/** Searchable single or multiple choice property dropdown in a popover. */
export function OptionPicker({
  items,
  selected,
  multiple = false,
  onChange,
  trigger,
  label,
  appearance,
  disabled,
  searchPlaceholder
}: {
  items: PickerItem[]
  selected: string[]
  multiple?: boolean
  onChange: (values: string[]) => void
  trigger: ReactNode
  label: string
  appearance: PickerAppearance
  disabled?: boolean
  searchPlaceholder: string
}) {
  const t = useTranslations('common')
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        disabled={disabled}
        aria-label={label}
        title={label}
        onClick={event => event.stopPropagation()}
        className={cn(
          'inline-flex min-w-0 shrink-0 items-center text-left whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-70',
          triggerClass[appearance]
        )}
      >
        {trigger}
      </PopoverTrigger>
      <PopoverContent className='w-60 p-0' align='start' onClick={event => event.stopPropagation()}>
        <Command>
          <CommandInput placeholder={searchPlaceholder} />
          <CommandList>
            <CommandEmpty>{t('noResults')}</CommandEmpty>
            <CommandGroup>
              {items.map(item => {
                const checked = selected.includes(item.value)
                return (
                  <CommandItem
                    key={item.value}
                    value={`${item.label} ${item.value}`}
                    keywords={item.keywords}
                    onSelect={() => {
                      if (!multiple) {
                        setOpen(false)
                        if (!checked) onChange([item.value])
                        return
                      }
                      onChange(checked ? selected.filter(value => value !== item.value) : [...selected, item.value])
                    }}
                  >
                    {item.icon}
                    <span className='truncate'>{item.label}</span>
                    {checked && <CheckIcon className='ml-auto' />}
                  </CommandItem>
                )
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

export function StatePicker({
  states,
  value,
  onChange,
  appearance = 'chip',
  disabled
}: {
  states: StateOption[]
  value: number | null
  onChange: (stateId: number) => void
  appearance?: PickerAppearance
  disabled?: boolean
}) {
  const t = useTranslations('issue')
  const state = states.find(item => item.id === value)
  return (
    <OptionPicker
      appearance={appearance}
      disabled={disabled}
      label={t('properties.state')}
      searchPlaceholder={t('searchStates')}
      selected={value ? [String(value)] : []}
      onChange={([next]) => onChange(Number(next))}
      items={states.map(item => ({
        value: String(item.id),
        label: item.name,
        icon: <StateGroupIcon group={item.group} color={item.color} />
      }))}
      trigger={
        state ? (
          <>
            <StateGroupIcon group={state.group} color={state.color} />
            <span className='truncate'>{state.name}</span>
          </>
        ) : (
          <span className='text-muted-foreground'>{t('properties.state')}</span>
        )
      }
    />
  )
}

export function PriorityPicker({
  value,
  onChange,
  appearance = 'chip',
  disabled,
  showLabel = appearance !== 'chip'
}: {
  value: IssuePriority
  onChange: (priority: IssuePriority) => void
  appearance?: PickerAppearance
  disabled?: boolean
  showLabel?: boolean
}) {
  const t = useTranslations('issue')
  return (
    <OptionPicker
      appearance={appearance}
      disabled={disabled}
      label={`${t('properties.priority')}: ${t(`priority.${value}`)}`}
      searchPlaceholder={t('searchPriority')}
      selected={[value]}
      onChange={([next]) => onChange(next as IssuePriority)}
      items={ISSUE_PRIORITIES.map(priority => ({
        value: priority,
        label: t(`priority.${priority}`),
        icon: <PriorityIcon priority={priority} />
      }))}
      trigger={
        <>
          <PriorityIcon priority={value} />
          {showLabel && (
            <span className={cn('truncate', value === 'none' && 'text-muted-foreground')}>
              {t(`priority.${value}`)}
            </span>
          )}
        </>
      }
    />
  )
}

export function MembersPicker({
  members,
  value,
  onChange,
  appearance = 'chip',
  disabled,
  label,
  placeholder
}: {
  members: MemberOption[]
  value: number[]
  onChange: (memberIds: number[]) => void
  appearance?: PickerAppearance
  disabled?: boolean
  label?: string
  placeholder?: string
}) {
  const t = useTranslations('issue')
  const chosen = value.map(id => members.find(member => member.id === id)).filter(Boolean) as MemberOption[]
  return (
    <OptionPicker
      multiple
      appearance={appearance}
      disabled={disabled}
      label={label ?? t('properties.assignees')}
      searchPlaceholder={t('searchMembers')}
      selected={value.map(String)}
      onChange={next => onChange(next.map(Number))}
      items={members.map(member => ({
        value: String(member.id),
        label: member.name,
        keywords: [member.email],
        icon: <MemberAvatar name={member.name} image={member.image} />
      }))}
      trigger={
        chosen.length ? (
          <>
            <span className='flex -space-x-1'>
              {chosen.slice(0, 3).map(member => (
                <MemberAvatar key={member.id} name={member.name} image={member.image} />
              ))}
            </span>
            {chosen.length > 3 && <span>+{chosen.length - 3}</span>}
            {appearance !== 'chip' && chosen.length === 1 && <span className='truncate'>{chosen[0].name}</span>}
          </>
        ) : (
          <>
            <UserCircleIcon className='size-4 text-muted-foreground' />
            {appearance !== 'chip' && (
              <span className='text-muted-foreground'>{placeholder ?? t('properties.assignees')}</span>
            )}
          </>
        )
      }
    />
  )
}

export function LabelsPicker({
  labels,
  value,
  onChange,
  appearance = 'chip',
  disabled
}: {
  labels: LabelOption[]
  value: number[]
  onChange: (labelIds: number[]) => void
  appearance?: PickerAppearance
  disabled?: boolean
}) {
  const t = useTranslations('issue')
  const chosen = value.map(id => labels.find(label => label.id === id)).filter(Boolean) as LabelOption[]
  const dot = (color: string) => (
    <span aria-hidden className='size-2 shrink-0 rounded-full' style={{ backgroundColor: color }} />
  )
  return (
    <OptionPicker
      multiple
      appearance={appearance}
      disabled={disabled}
      label={t('properties.labels')}
      searchPlaceholder={t('searchLabels')}
      selected={value.map(String)}
      onChange={next => onChange(next.map(Number))}
      items={labels.map(label => ({ value: String(label.id), label: label.name, icon: dot(label.color) }))}
      trigger={
        chosen.length === 0 ? (
          <>
            <TagIcon className='size-3.5 text-muted-foreground' />
            {appearance !== 'chip' && <span className='text-muted-foreground'>{t('properties.labels')}</span>}
          </>
        ) : chosen.length <= 2 || appearance !== 'chip' ? (
          <span className='flex min-w-0 items-center gap-1.5'>
            {chosen.slice(0, appearance === 'chip' ? 2 : 3).map(label => (
              <span key={label.id} className='flex min-w-0 items-center gap-1'>
                {dot(label.color)}
                <span className='truncate'>{label.name}</span>
              </span>
            ))}
            {appearance !== 'chip' && chosen.length > 3 && <span>+{chosen.length - 3}</span>}
          </span>
        ) : (
          <>
            {dot(chosen[0].color)}
            {t('labelCount', { count: chosen.length })}
          </>
        )
      }
    />
  )
}

/** `YYYY-MM-DD` of a local `Date`, and back. Issue dates are calendar days without a time zone. */
export const toDay = (date: Date) => formatDate(date, 'yyyy-MM-dd')
export const fromDay = (day: string) => parseISO(day)

/** Short label of a calendar day ("27 thg 11"), formatted in UTC so the day never shifts. */
export function useDayLabel() {
  const format = useFormatter()
  return (day: string, withYear = false) =>
    format.dateTime(new Date(`${day}T00:00:00Z`), {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'short',
      ...(withYear && { year: 'numeric' })
    })
}

export function DatePicker({
  value,
  onChange,
  kind,
  appearance = 'chip',
  disabled,
  min,
  max,
  label: customLabel
}: {
  value: string | null
  onChange: (day: string | null) => void
  kind: 'start' | 'due'
  appearance?: PickerAppearance
  disabled?: boolean
  min?: string | null
  max?: string | null
  /** Overrides the start/due wording, e.g. a cycle's end date. */
  label?: string
}) {
  const t = useTranslations('issue')
  const label = useDayLabel()
  const [open, setOpen] = useState(false)
  const name = customLabel ?? (kind === 'start' ? t('properties.startDate') : t('properties.dueDate'))
  const overdue = kind === 'due' && value !== null && value < toDay(new Date())
  const Icon = kind === 'start' ? CalendarBlankIcon : CalendarCheckIcon
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        disabled={disabled}
        aria-label={value ? `${name}: ${label(value, true)}` : name}
        title={name}
        onClick={event => event.stopPropagation()}
        className={cn(
          'inline-flex min-w-0 shrink-0 items-center whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-70',
          triggerClass[appearance],
          overdue && 'text-destructive'
        )}
      >
        <Icon className='size-3.5 shrink-0' />
        {value ? (
          <span>{label(value)}</span>
        ) : (
          appearance !== 'chip' && <span className='text-muted-foreground'>{name}</span>
        )}
      </PopoverTrigger>
      <PopoverContent className='w-auto p-0' align='start' onClick={event => event.stopPropagation()}>
        <Calendar
          mode='single'
          selected={value ? fromDay(value) : undefined}
          defaultMonth={value ? fromDay(value) : undefined}
          disabled={[...(min ? [{ before: fromDay(min) }] : []), ...(max ? [{ after: fromDay(max) }] : [])]}
          onSelect={date => {
            setOpen(false)
            onChange(date ? toDay(date) : null)
          }}
        />
        {value && (
          <div className='border-t p-1'>
            <Button
              variant='ghost'
              size='sm'
              className='w-full text-muted-foreground'
              onClick={() => {
                setOpen(false)
                onChange(null)
              }}
            >
              <XIcon />
              {t('clearDate')}
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}

/** The estimate point of a work item, from the project's active estimate. */
export function EstimatePicker({
  estimate,
  value,
  onChange,
  appearance = 'chip',
  disabled
}: {
  estimate: EstimateView
  value: number | null
  onChange: (pointId: number | null) => void
  appearance?: PickerAppearance
  disabled?: boolean
}) {
  const t = useTranslations('issue')
  const point = estimate.points.find(item => item.id === value)
  const shown = (item: { value: string }) => formatEstimateValue(estimate.type, item.value)
  return (
    <OptionPicker
      appearance={appearance}
      disabled={disabled}
      label={point ? `${t('properties.estimate')}: ${shown(point)}` : t('properties.estimate')}
      searchPlaceholder={t('searchEstimate')}
      selected={value ? [String(value)] : ['none']}
      onChange={([next]) => onChange(next === 'none' ? null : Number(next))}
      items={[
        { value: 'none', label: t('noEstimate') },
        ...estimate.points.map(item => ({ value: String(item.id), label: shown(item) }))
      ]}
      trigger={
        <>
          <TriangleIcon className='size-3.5 shrink-0 text-muted-foreground' />
          {point ? (
            <span className='truncate'>{shown(point)}</span>
          ) : (
            appearance !== 'chip' && <span className='text-muted-foreground'>{t('properties.estimate')}</span>
          )}
        </>
      }
    />
  )
}
