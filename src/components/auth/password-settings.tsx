'use client'

import { useState, type FormEvent } from 'react'
import { useLocale } from 'next-intl'
import { changePasswordAction, deactivateAccountAction, setPasswordAction } from '@/app/(auth)/account/actions'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/custom/confirm-dialog'
import { Input } from '@/components/ui/input'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { authMessages } from './auth-messages'

/** Field size of the auth pages, on top of the shared `Input`. */
const inputClass = 'h-10 px-3'

/** Change or set password (PD-1054/1055) and deactivate the account (PD-0821). */
export function PasswordSettings({ passwordAutoset }: { passwordAutoset: boolean }) {
  const locale = useLocale()
  const copy = authMessages[locale]
  const router = useRouter()
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [confirming, setConfirming] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    setPending(true)
    setMessage('')
    setError('')
    const result = passwordAutoset
      ? await setPasswordAction({ password: String(data.get('new_password') ?? '') })
      : await changePasswordAction({
          old_password: String(data.get('old_password') ?? ''),
          new_password: String(data.get('new_password') ?? '')
        })
    setPending(false)
    if (result.ok) {
      form.reset()
      setMessage(copy.passwordUpdated)
    } else
      setError(
        result.error === 'PASSWORD_TOO_WEAK' || result.error === 'INVALID_PASSWORD'
          ? copy.weakPassword
          : copy.passwordFailed
      )
  }

  async function deactivate() {
    setPending(true)
    const result = await deactivateAccountAction()
    setPending(false)
    setConfirming(false)
    if (!result.ok) return setError(copy.deactivateFailed)
    router.replace(linkto.login)
    router.refresh({ showProgress: false })
  }

  return (
    <div className='space-y-4'>
      <form className='space-y-3' onSubmit={submit}>
        <fieldset disabled={pending} className='space-y-3'>
          {!passwordAutoset && (
            <Input
              className={inputClass}
              name='old_password'
              type='password'
              autoComplete='current-password'
              required
              placeholder={copy.oldPassword}
            />
          )}
          <Input
            className={inputClass}
            name='new_password'
            type='password'
            autoComplete='new-password'
            minLength={8}
            maxLength={128}
            required
            placeholder={copy.newPassword}
          />
          <Button type='submit' variant='secondary'>
            {passwordAutoset ? copy.setPassword : copy.changePassword}
          </Button>
        </fieldset>
        {message && <p className='text-sm'>{message}</p>}
        {error && (
          <p role='alert' className='text-sm text-destructive'>
            {error}
          </p>
        )}
      </form>
      <Button variant='destructive' disabled={pending} onClick={() => setConfirming(true)}>
        {copy.deactivate}
      </Button>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={copy.deactivate}
        description={copy.deactivateConfirm}
        confirmLabel={copy.deactivate}
        pending={pending}
        onConfirm={() => void deactivate()}
      />
    </div>
  )
}
