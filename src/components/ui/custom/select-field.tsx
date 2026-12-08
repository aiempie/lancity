'use client'

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'

export type SelectOption = { value: string; label: string }

/** `<Select>` with the `items` list Base UI needs to show the label of the chosen value. */
export function SelectField({
  items,
  value,
  onValueChange,
  id,
  name,
  disabled,
  className,
  'aria-label': ariaLabel
}: {
  items: SelectOption[]
  value: string
  onValueChange: (value: string) => void
  id?: string
  name?: string
  disabled?: boolean
  className?: string
  'aria-label'?: string
}) {
  return (
    <Select
      items={items}
      value={value}
      name={name}
      disabled={disabled}
      onValueChange={next => onValueChange(String(next ?? ''))}
    >
      <SelectTrigger id={id} aria-label={ariaLabel} className={cn('w-full', className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map(item => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
