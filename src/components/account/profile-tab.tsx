'use client'

import { useTranslations } from 'next-intl'
import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/custom/confirm-dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MemberAvatar } from '@/components/workspace/logos'
import { getErrorMessage } from '@/data/i18n/config'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { deactivateAccountAction, updateAccountProfileAction } from '@/server/web/actions/account'
import type { SidebarUser } from '@/types/workspace/schema'

/** Profile form: first, last and display name, the email (read only here), and account deactivation. */
export function ProfileTab({ user }: { user: SidebarUser }) {
  const t = useTranslations('accountSettings.profile')
  const te = useTranslations('errors')
  const router = useRouter()
  const initial = { firstName: user.firstName, lastName: user.lastName, displayName: user.name }
  const [value, setValue] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [deactivating, setDeactivating] = useState(false)
  const [pending, setPending] = useState(false)
  const dirty =
    value.firstName !== initial.firstName ||
    value.lastName !== initial.lastName ||
    value.displayName !== initial.displayName
  const valid = value.firstName.trim() !== '' && value.displayName.trim() !== ''

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!dirty || !valid) return
    setSaving(true)
    const result = await updateAccountProfileAction(value)
    setSaving(false)
    if (!result.ok) return toast.error(getErrorMessage(te, result.error))
    toast.success(t('saved'))
    router.refresh({ showProgress: false })
  }

  async function deactivate() {
    setPending(true)
    const result = await deactivateAccountAction()
    setPending(false)
    if (!result.ok) return toast.error(getErrorMessage(te, result.error))
    router.replace(linkto.login)
    router.refresh({ showProgress: false })
  }

  const field = (key: keyof typeof value, label: string, required: boolean) => (
    <div className='space-y-1.5'>
      <Label htmlFor={`account-${key}`}>
        {label}
        {required && (
          <span aria-hidden className='text-destructive'>
            *
          </span>
        )}
      </Label>
      <Input
        id={`account-${key}`}
        value={value[key]}
        maxLength={255}
        required={required}
        onChange={event => setValue(previous => ({ ...previous, [key]: event.target.value }))}
      />
    </div>
  )

  return (
    <div className='space-y-8'>
      <div className='flex items-center gap-3 rounded-xl border bg-linear-to-br from-primary/15 via-muted to-background p-5'>
        <MemberAvatar name={user.name} image={user.image} className='size-12 text-base' />
        <div className='min-w-0'>
          <p className='truncate font-semibold'>{user.name}</p>
          <p className='truncate text-sm text-muted-foreground'>{user.email}</p>
        </div>
      </div>
      <form onSubmit={event => void save(event)} className='space-y-5'>
        <div className='grid gap-5 sm:grid-cols-2'>
          {field('firstName', t('firstName'), true)}
          {field('lastName', t('lastName'), false)}
          {field('displayName', t('displayName'), true)}
          <div className='space-y-1.5'>
            <Label htmlFor='account-email'>{t('email')}</Label>
            <Input id='account-email' value={user.email} readOnly disabled />
            <p className='text-xs text-muted-foreground'>{t('emailHint')}</p>
          </div>
        </div>
        <Button type='submit' disabled={!dirty || !valid || saving}>
          {saving ? t('saving') : t('save')}
        </Button>
      </form>
      <div className='flex flex-wrap items-center gap-4 rounded-xl border p-5'>
        <div className='min-w-0 flex-1 space-y-1'>
          <h3 className='font-semibold'>{t('deactivateTitle')}</h3>
          <p className='text-sm text-muted-foreground'>{t('deactivateDescription')}</p>
        </div>
        <Button variant='destructive' disabled={pending} onClick={() => setDeactivating(true)}>
          {t('deactivateTitle')}
        </Button>
      </div>
      <ConfirmDialog
        open={deactivating}
        onOpenChange={setDeactivating}
        title={t('deactivateTitle')}
        description={t('deactivateConfirm')}
        confirmLabel={t('deactivateTitle')}
        pending={pending}
        onConfirm={() => void deactivate()}
      />
    </div>
  )
}
