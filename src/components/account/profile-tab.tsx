'use client'

import { useTranslations } from 'next-intl'
import { useEffect, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/custom/confirm-dialog'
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
import { MemberAvatar } from '@/components/workspace/logos'
import { getErrorMessage } from '@/data/i18n/config'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import {
  confirmEmailChangeAction,
  deactivateAccountAction,
  getSlackEmailAction,
  requestEmailChangeAction,
  updateAccountProfileAction
} from '@/server/web/actions/account'
import type { SidebarUser } from '@/types/workspace/schema'

/**
 * Profile form: first, last and display name, the email (read only here), the Slack email used to find the user's
 * Slack account, and account deactivation.
 */
export function ProfileTab({ user }: { user: SidebarUser }) {
  const t = useTranslations('accountSettings.profile')
  const te = useTranslations('errors')
  const router = useRouter()
  const initial = { firstName: user.firstName, lastName: user.lastName, displayName: user.name }
  const [value, setValue] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [deactivating, setDeactivating] = useState(false)
  const [changingEmail, setChangingEmail] = useState(false)
  const [pending, setPending] = useState(false)
  // Loaded separately: the Slack email is not part of the sidebar user. Null until it arrives.
  const [savedSlackEmail, setSavedSlackEmail] = useState<string | null>(null)
  const [slackEmail, setSlackEmail] = useState('')
  useEffect(() => {
    void getSlackEmailAction().then(result => {
      if (!result.ok) return
      setSavedSlackEmail(result.data)
      setSlackEmail(result.data)
    })
  }, [])
  const slackDirty = savedSlackEmail !== null && slackEmail.trim() !== savedSlackEmail
  const dirty =
    value.firstName !== initial.firstName ||
    value.lastName !== initial.lastName ||
    value.displayName !== initial.displayName ||
    slackDirty
  const valid = value.firstName.trim() !== '' && value.displayName.trim() !== ''

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!dirty || !valid) return
    setSaving(true)
    const result = await updateAccountProfileAction(slackDirty ? { ...value, slackEmail: slackEmail.trim() } : value)
    setSaving(false)
    if (!result.ok) return toast.error(getErrorMessage(te, result.error))
    if (slackDirty) setSavedSlackEmail(slackEmail.trim().toLowerCase())
    setSlackEmail(current => current.trim().toLowerCase())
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
            <div className='flex gap-2'>
              <Input id='account-email' value={user.email} readOnly disabled />
              <Button type='button' variant='secondary' onClick={() => setChangingEmail(true)}>
                {t('changeEmail')}
              </Button>
            </div>
            <p className='text-xs text-muted-foreground'>{t('emailHint')}</p>
          </div>
          <div className='space-y-1.5'>
            <Label htmlFor='account-slack-email'>{t('slackEmail')}</Label>
            <Input
              id='account-slack-email'
              type='email'
              autoComplete='off'
              maxLength={255}
              placeholder={user.email}
              disabled={savedSlackEmail === null}
              value={slackEmail}
              onChange={event => setSlackEmail(event.target.value)}
            />
            <p className='text-xs text-muted-foreground'>{t('slackEmailHint')}</p>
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
      {changingEmail && <EmailChangeDialog currentEmail={user.email} onClose={() => setChangingEmail(false)} />}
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

/**
 * Change of the sign-in email: a 6-digit code goes to the new address, then the code confirms it. The change signs
 * the user out everywhere, so a confirmed change ends on the sign-in page.
 */
function EmailChangeDialog({ currentEmail, onClose }: { currentEmail: string; onClose: () => void }) {
  const t = useTranslations('accountSettings.profile.emailChange')
  const tc = useTranslations('common')
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const next = email.trim().toLowerCase()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (step === 'email')
      run(
        () => requestEmailChangeAction(next),
        () => {
          setStep('code')
          setCode('')
          toast.success(t('codeSent', { email: next }))
        }
      )
    else
      run(
        () => confirmEmailChangeAction(next, code),
        () => {
          toast.success(t('changed'))
          router.replace(linkto.login)
          router.refresh({ showProgress: false })
        }
      )
  }

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className='sm:max-w-md'>
        <form className='space-y-4' onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{t('title')}</DialogTitle>
            <DialogDescription>
              {step === 'email' ? t('emailHint', { email: currentEmail }) : t('codeHint', { email: next })}
            </DialogDescription>
          </DialogHeader>
          {step === 'email' ? (
            <div className='space-y-1.5'>
              <Label htmlFor='account-new-email'>{t('newEmail')}</Label>
              <Input
                id='account-new-email'
                type='email'
                required
                autoFocus
                autoComplete='email'
                maxLength={255}
                value={email}
                onChange={event => setEmail(event.target.value)}
              />
            </div>
          ) : (
            <div className='space-y-1.5'>
              <Label htmlFor='account-email-code'>{t('code')}</Label>
              <Input
                id='account-email-code'
                required
                autoFocus
                inputMode='numeric'
                autoComplete='one-time-code'
                maxLength={6}
                className='font-mono tracking-widest'
                value={code}
                onChange={event => setCode(event.target.value.replace(/\D/g, ''))}
              />
              <p className='text-xs text-muted-foreground'>{t('signOutHint')}</p>
            </div>
          )}
          <DialogFooter>
            {step === 'code' ? (
              <Button type='button' variant='secondary' disabled={pending} onClick={() => setStep('email')}>
                {tc('back')}
              </Button>
            ) : (
              <Button type='button' variant='secondary' onClick={onClose}>
                {tc('cancel')}
              </Button>
            )}
            <Button
              type='submit'
              disabled={
                pending || (step === 'email' ? !next || next === currentEmail.toLowerCase() : code.length !== 6)
              }
            >
              {step === 'email' ? t('sendCode') : t('confirm')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
