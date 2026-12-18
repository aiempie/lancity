'use client'

import { CopyIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useId, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

/** A bordered row with a title, a description and a control on the right (upstream's toggle cards). */
export function SettingRow({
  icon,
  title,
  description,
  control,
  className
}: {
  icon?: ReactNode
  title: ReactNode
  description?: ReactNode
  control: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex items-center justify-between gap-4 rounded-lg border bg-muted/30 px-4 py-3', className)}>
      <div className='flex min-w-0 items-center gap-3'>
        {icon && (
          <span className='flex size-9 shrink-0 items-center justify-center rounded-md border bg-background [&_svg]:size-5'>
            {icon}
          </span>
        )}
        <div className='min-w-0'>
          <p className='text-sm font-medium'>{title}</p>
          {description && <p className='text-xs text-muted-foreground'>{description}</p>}
        </div>
      </div>
      <div className='flex shrink-0 items-center gap-3'>{control}</div>
    </div>
  )
}

/** Labelled text input with an optional hint under it. */
export function TextField({
  label,
  hint,
  value,
  onChange,
  type = 'text',
  placeholder,
  required,
  autoComplete = 'off'
}: {
  label: string
  hint?: ReactNode
  value: string
  onChange: (value: string) => void
  type?: 'text' | 'email' | 'url' | 'password'
  placeholder?: string
  required?: boolean
  autoComplete?: string
}) {
  const id = useId()
  return (
    <div className='space-y-1.5'>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type={type}
        value={value}
        placeholder={placeholder}
        required={required}
        autoComplete={autoComplete}
        maxLength={10_000}
        onChange={event => onChange(event.target.value)}
      />
      {hint && <p className='text-xs text-muted-foreground'>{hint}</p>}
    </div>
  )
}

/**
 * Input for a stored secret. The secret never comes back from the server: when one exists the field stays empty and
 * says so, and a blank field on save keeps it.
 */
export function SecretField({
  label,
  hint,
  value,
  onChange,
  isSet,
  required,
  disabled
}: {
  label: string
  hint?: ReactNode
  value: string
  onChange: (value: string) => void
  isSet: boolean
  required?: boolean
  disabled?: boolean
}) {
  const t = useTranslations('admin.fields')
  const id = useId()
  return (
    <div className='space-y-1.5'>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type='password'
        value={value}
        disabled={disabled}
        required={required && !isSet}
        autoComplete='new-password'
        maxLength={10_000}
        placeholder={isSet ? t('secretSet') : undefined}
        onChange={event => onChange(event.target.value)}
      />
      <p className='text-xs text-muted-foreground'>
        {isSet ? t('secretKeep') : hint}
        {isSet && hint ? <> {hint}</> : null}
      </p>
    </div>
  )
}

/** Read-only value with a copy button, for URLs the admin pastes into a provider's settings. */
export function CopyField({ label, value, hint }: { label: string; value: string; hint?: ReactNode }) {
  const t = useTranslations('admin.fields')
  const id = useId()
  return (
    <div className='space-y-1.5'>
      <Label htmlFor={id}>{label}</Label>
      <InputGroup>
        <InputGroupInput id={id} value={value} readOnly className='font-mono text-xs' />
        <InputGroupAddon align='inline-end'>
          <InputGroupButton
            size='icon-sm'
            aria-label={t('copy')}
            onClick={() => void navigator.clipboard.writeText(value).then(() => toast.success(t('copied')))}
          >
            <CopyIcon />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      {hint && <p className='text-xs text-muted-foreground'>{hint}</p>}
    </div>
  )
}

/** Save button of an admin form: disabled while saving or when nothing changed. */
export function SaveButton({ pending, disabled }: { pending: boolean; disabled?: boolean }) {
  const tc = useTranslations('common')
  return (
    <Button type='submit' disabled={pending || disabled}>
      {pending ? tc('saving') : tc('save')}
    </Button>
  )
}
