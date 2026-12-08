'use client'

import { EyeIcon, EyeSlashIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useEffect, useId, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { getErrorMessage } from '@/data/i18n/config'
import { authClient } from '@/lib/auth/auth-client'
import { linkto } from '@/data/linkto'
import { getAccountSecurityAction, type AccountSecurity } from '@/server/web/actions/account'

/** Password errors the form explains itself; others use the shared `errors` keys. */
const PASSWORD_ERRORS: Record<string, string> = {
  PASSWORD_TOO_WEAK: 'weakPassword',
  INVALID_PASSWORD: 'weakPassword',
  INCORRECT_OLD_PASSWORD: 'wrongPassword',
  MISSING_PASSWORD: 'wrongPassword'
}

/**
 * POST /auth/change-password or /auth/set-password. Through the API, not a Server Action: changing the password
 * revokes every session and Better Auth sets a new session cookie, which a Server Action would only apply after
 * re-rendering the page with the old (revoked) cookie, sending the user to the sign-in page.
 */
async function savePassword(autoset: boolean, current: string, next: string): Promise<string | null> {
  const path = `${linkto.apiV1}${linkto.apiAuthExtra}/${autoset ? 'set-password' : 'change-password'}`
  const body = autoset ? { password: next } : { old_password: current, new_password: next }
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  }).catch(() => null)
  if (!response) return 'connectionFailed'
  if (response.ok) return null
  const error = (await response.json().catch(() => null)) as { error?: { code?: string } } | null
  return PASSWORD_ERRORS[error?.error?.code ?? ''] ?? (response.status === 401 ? 'sessionExpired' : 'actionFailed')
}

function PasswordField({
  label,
  value,
  onChange,
  autoComplete,
  placeholder
}: {
  label: string
  value: string
  onChange: (value: string) => void
  autoComplete: string
  placeholder: string
}) {
  const t = useTranslations('accountSettings.security')
  const id = useId()
  const [shown, setShown] = useState(false)
  return (
    <div className='space-y-1.5'>
      <Label htmlFor={id}>{label}</Label>
      <InputGroup>
        <InputGroupInput
          id={id}
          type={shown ? 'text' : 'password'}
          autoComplete={autoComplete}
          maxLength={128}
          placeholder={placeholder}
          value={value}
          onChange={event => onChange(event.target.value)}
        />
        <InputGroupAddon align='inline-end'>
          <InputGroupButton
            size='icon-xs'
            aria-label={shown ? t('hide', { field: label }) : t('show', { field: label })}
            aria-pressed={shown}
            onClick={() => setShown(value => !value)}
          >
            {shown ? <EyeSlashIcon /> : <EyeIcon />}
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </div>
  )
}

/** Password change form (requiring the current password) and the Google sign-in link. */
export function SecurityTab() {
  const t = useTranslations('accountSettings.security')
  const te = useTranslations('errors')
  const [security, setSecurity] = useState<AccountSecurity | null>(null)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void getAccountSecurityAction().then(result => {
      if (result.ok) setSecurity(result.data)
      else setError(getErrorMessage(te, result.error))
    })
  }, [te])

  const needsCurrent = security !== null && !security.passwordAutoset
  const mismatch = confirm !== '' && next !== confirm
  const ready = next.length >= 8 && next === confirm && (!needsCurrent || current !== '')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!ready) return
    setPending(true)
    setError(null)
    const failed = await savePassword(!needsCurrent, current, next)
    setPending(false)
    if (failed) return setError(getErrorMessage(te, failed))
    setCurrent('')
    setNext('')
    setConfirm('')
    setSecurity(previous => previous && { ...previous, passwordAutoset: false })
    toast.success(t('changed'))
  }

  async function linkGoogle() {
    setPending(true)
    const { error: failed } = await authClient
      .linkSocial({
        provider: 'google',
        callbackURL: window.location.pathname,
        errorCallbackURL: window.location.pathname
      })
      .catch(() => ({ error: true }))
    setPending(false)
    if (failed) toast.error(te('googleLinkFailed'))
  }

  if (!security)
    return error ? (
      <p role='alert' className='text-sm text-destructive'>
        {error}
      </p>
    ) : (
      <Skeleton className='h-40 w-full' />
    )

  return (
    <div className='space-y-8'>
      <form onSubmit={event => void submit(event)} className='space-y-5'>
        <div className='space-y-1'>
          <h2 className='text-lg font-semibold'>{security.passwordAutoset ? t('setTitle') : t('changeTitle')}</h2>
          <p className='text-sm text-muted-foreground'>{t('hint')}</p>
        </div>
        {needsCurrent && (
          <div className='sm:max-w-[calc(50%-0.625rem)]'>
            <PasswordField
              label={t('current')}
              value={current}
              onChange={setCurrent}
              autoComplete='current-password'
              placeholder={t('currentPlaceholder')}
            />
          </div>
        )}
        <div className='grid gap-5 sm:grid-cols-2'>
          <PasswordField
            label={t('new')}
            value={next}
            onChange={setNext}
            autoComplete='new-password'
            placeholder={t('newPlaceholder')}
          />
          <PasswordField
            label={t('confirm')}
            value={confirm}
            onChange={setConfirm}
            autoComplete='new-password'
            placeholder={t('confirmPlaceholder')}
          />
        </div>
        {mismatch && <p className='text-sm text-destructive'>{t('mismatch')}</p>}
        {error && (
          <p role='alert' className='text-sm text-destructive'>
            {error}
          </p>
        )}
        <Button type='submit' disabled={!ready || pending}>
          {security.passwordAutoset ? t('setTitle') : t('changeTitle')}
        </Button>
      </form>
      {(security.googleLinked || security.canLinkGoogle) && (
        <div className='flex flex-wrap items-center gap-4 rounded-xl border p-5'>
          <div className='min-w-0 flex-1 space-y-1'>
            <h3 className='font-semibold'>{t('google')}</h3>
            <p className='text-sm text-muted-foreground'>
              {security.googleLinked ? t('googleLinked') : t('googleHint')}
            </p>
          </div>
          {security.canLinkGoogle && (
            <Button variant='secondary' disabled={pending} onClick={() => void linkGoogle()}>
              {t('linkGoogle')}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
