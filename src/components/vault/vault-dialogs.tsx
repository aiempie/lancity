'use client'

import { CopyIcon, DownloadSimpleIcon, FingerprintIcon, LockKeyIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { UnsafeKdfError, WrongSecretError, preloadKdf } from '@/lib/vault/crypto'
import { PasskeyCancelledError, PasskeyNoPrfError } from '@/lib/vault/passkeys'
import { MIN_NOTE_PASSWORD, type VaultRecord } from '@/types/vault/schema'
import { getErrorMessage } from '@/data/i18n/config'
import { VaultActionError } from './vault-errors'

/** The `vault` message key for an error of a vault operation. */
export function vaultErrorKey(error: unknown) {
  if (error instanceof WrongSecretError) return 'wrongSecret'
  if (error instanceof UnsafeKdfError) return 'unsafeKdf'
  if (error instanceof PasskeyNoPrfError) return 'passkeyNoPrf'
  if (error instanceof VaultActionError) return `error.${error.key}`
  return 'failed'
}

/** Use a vault message key from `vaultErrorKey`, falling back to the generic failure. */
export function useVaultError() {
  const t = useTranslations('vault')
  const te = useTranslations('errors')
  return (error: unknown) => {
    const key = vaultErrorKey(error)
    if (key.startsWith('error.')) return getErrorMessage(te, key.slice(6))
    return t(key as 'wrongSecret')
  }
}

export function PasswordField({
  id,
  label,
  value,
  onChange,
  autoFocus,
  autoComplete = 'current-password',
  hint
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  autoFocus?: boolean
  autoComplete?: string
  hint?: ReactNode
}) {
  return (
    <div className='space-y-1.5'>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type='password'
        value={value}
        autoFocus={autoFocus}
        autoComplete={autoComplete}
        onChange={event => onChange(event.target.value)}
      />
      {hint && <p className='text-xs text-muted-foreground'>{hint}</p>}
    </div>
  )
}

/** A new note password and its confirmation; returns the message to show, or null when they are fine. */
export function useNewPasswordCheck() {
  const t = useTranslations('vault')
  return (password: string, confirm: string) =>
    password.length < MIN_NOTE_PASSWORD
      ? t('passwordTooShort', { min: MIN_NOTE_PASSWORD })
      : password !== confirm
        ? t('passwordMismatch')
        : null
}

/**
 * Open the vault: a passkey first when this browser and the vault have one, the note password below, and the
 * recovery code (with a new note password) as a last resort.
 */
export function UnlockVaultDialog({
  record,
  passkeySupport,
  onPassword,
  onPasskey,
  onRecover,
  onDone
}: {
  record: VaultRecord
  passkeySupport: boolean
  onPassword: (password: string) => Promise<void>
  onPasskey: () => Promise<void>
  onRecover: (code: string, password: string) => Promise<void>
  onDone: (unlocked: boolean) => void
}) {
  const t = useTranslations('vault')
  const errorText = useVaultError()
  const checkNew = useNewPasswordCheck()
  const [mode, setMode] = useState<'password' | 'recovery'>('password')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => void preloadKdf(), [])

  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await work()
      onDone(true)
    } catch (caught) {
      if (!(caught instanceof PasskeyCancelledError)) setError(errorText(caught))
    } finally {
      setBusy(false)
    }
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (mode === 'password') {
      if (!password) return setError(t('enterPassword'))
      return void run(() => onPassword(password))
    }
    const problem = checkNew(next, confirm)
    if (!code.trim()) return setError(t('enterRecoveryCode'))
    if (problem) return setError(problem)
    void run(() => onRecover(code, next))
  }
  const canPasskey = passkeySupport && record.passkeys.length > 0

  return (
    <Dialog open onOpenChange={open => !open && !busy && onDone(false)}>
      <DialogContent className='sm:max-w-md'>
        <form onSubmit={submit} className='space-y-4'>
          <DialogHeader>
            <DialogTitle className='flex items-center gap-2'>
              <LockKeyIcon />
              {mode === 'password' ? t('unlockTitle') : t('recoverTitle')}
            </DialogTitle>
            <DialogDescription>
              {mode === 'password' ? t('unlockDescription') : t('recoverDescription')}
            </DialogDescription>
          </DialogHeader>
          {mode === 'password' ? (
            <>
              {canPasskey && (
                <Button type='button' className='w-full' disabled={busy} onClick={() => void run(onPasskey)}>
                  <FingerprintIcon />
                  {t('usePasskey')}
                </Button>
              )}
              <PasswordField
                id='vault-password'
                label={t('password')}
                value={password}
                onChange={setPassword}
                autoFocus={!canPasskey}
              />
            </>
          ) : (
            <>
              <div className='space-y-1.5'>
                <Label htmlFor='vault-recovery'>{t('recoveryCode')}</Label>
                <Input
                  id='vault-recovery'
                  value={code}
                  autoFocus
                  autoComplete='off'
                  spellCheck={false}
                  className='font-mono uppercase'
                  placeholder='XXXXX-XXXXX-XXXXX-XXXXX-XXXXX'
                  onChange={event => setCode(event.target.value)}
                />
              </div>
              <PasswordField
                id='vault-new-password'
                label={t('newPassword')}
                value={next}
                onChange={setNext}
                autoComplete='new-password'
                hint={t('passwordHint', { min: MIN_NOTE_PASSWORD })}
              />
              <PasswordField
                id='vault-new-password-confirm'
                label={t('confirmPassword')}
                value={confirm}
                onChange={setConfirm}
                autoComplete='new-password'
              />
            </>
          )}
          {error && (
            <p role='alert' className='text-sm text-destructive'>
              {error}
            </p>
          )}
          <DialogFooter className='items-center sm:justify-between'>
            <Button
              type='button'
              variant='link'
              className='px-0'
              onClick={() => {
                setMode(mode === 'password' ? 'recovery' : 'password')
                setError(null)
              }}
            >
              {mode === 'password' ? t('useRecoveryCode') : t('usePassword')}
            </Button>
            <div className='flex gap-2'>
              <Button type='button' variant='secondary' disabled={busy} onClick={() => onDone(false)}>
                {t('cancel')}
              </Button>
              <Button type='submit' disabled={busy}>
                {busy ? t('working') : mode === 'password' ? t('unlock') : t('recover')}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Show a recovery code with copy and download, and require the user to confirm they kept it. */
export function RecoveryCodePanel({ code, children }: { code: string; children?: ReactNode }) {
  const t = useTranslations('vault')
  return (
    <div className='space-y-3'>
      <p className='rounded-md border bg-muted px-3 py-2 text-center font-mono text-base tracking-wider select-all'>
        {code}
      </p>
      <div className='flex gap-2'>
        <Button
          type='button'
          variant='secondary'
          size='sm'
          onClick={() => void navigator.clipboard.writeText(code).then(() => toast.success(t('codeCopied')))}
        >
          <CopyIcon />
          {t('copy')}
        </Button>
        <Button
          type='button'
          variant='secondary'
          size='sm'
          onClick={() => {
            const url = URL.createObjectURL(
              new Blob([`${t('recoveryFileTitle')}\n\n${code}\n\n${t('recoveryFileNote')}\n`], { type: 'text/plain' })
            )
            const link = document.createElement('a')
            link.href = url
            link.download = 'lancity-recovery-code.txt'
            link.click()
            URL.revokeObjectURL(url)
          }}
        >
          <DownloadSimpleIcon />
          {t('download')}
        </Button>
      </div>
      {children}
    </div>
  )
}

/** Create the vault: choose a note password, then keep the recovery code shown once. */
export function SetupVaultDialog({
  onCreate,
  onDone
}: {
  onCreate: (password: string) => Promise<{ recoveryCode: string; finish: () => void }>
  onDone: (created: boolean) => void
}) {
  const t = useTranslations('vault')
  const errorText = useVaultError()
  const checkNew = useNewPasswordCheck()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [created, setCreated] = useState<{ recoveryCode: string; finish: () => void } | null>(null)
  const [kept, setKept] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => void preloadKdf(), [])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (created) {
      if (!kept) return
      created.finish()
      return onDone(true)
    }
    const problem = checkNew(password, confirm)
    if (problem) return setError(problem)
    setBusy(true)
    setError(null)
    try {
      setCreated(await onCreate(password))
      setPassword('')
      setConfirm('')
    } catch (caught) {
      setError(errorText(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    // Once the vault exists, the dialog only closes through the confirmation: the code is not shown again.
    <Dialog open onOpenChange={open => !open && !busy && !created && onDone(false)}>
      <DialogContent className='sm:max-w-md' showCloseButton={!created}>
        <form onSubmit={submit} className='space-y-4'>
          <DialogHeader>
            <DialogTitle>{created ? t('recoveryTitle') : t('setupTitle')}</DialogTitle>
            <DialogDescription>{created ? t('recoveryDescription') : t('setupDescription')}</DialogDescription>
          </DialogHeader>
          {created ? (
            <RecoveryCodePanel code={created.recoveryCode}>
              <label className='flex items-start gap-2 text-sm'>
                <Checkbox checked={kept} onCheckedChange={value => setKept(value === true)} className='mt-0.5' />
                {t('keptCode')}
              </label>
            </RecoveryCodePanel>
          ) : (
            <>
              <PasswordField
                id='vault-setup-password'
                label={t('password')}
                value={password}
                onChange={setPassword}
                autoFocus
                autoComplete='new-password'
                hint={t('passwordHint', { min: MIN_NOTE_PASSWORD })}
              />
              <PasswordField
                id='vault-setup-confirm'
                label={t('confirmPassword')}
                value={confirm}
                onChange={setConfirm}
                autoComplete='new-password'
              />
              <p className='rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive'>
                {t('setupWarning')}
              </p>
            </>
          )}
          {error && (
            <p role='alert' className='text-sm text-destructive'>
              {error}
            </p>
          )}
          <DialogFooter>
            {!created && (
              <Button type='button' variant='secondary' disabled={busy} onClick={() => onDone(false)}>
                {t('cancel')}
              </Button>
            )}
            <Button type='submit' disabled={busy || (created !== null && !kept)}>
              {busy ? t('working') : created ? t('finishSetup') : t('createVault')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
