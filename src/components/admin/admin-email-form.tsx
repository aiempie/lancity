'use client'

import { EnvelopeSimpleIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useId, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { SaveButton, SecretField, SettingRow, TextField } from '@/components/admin/admin-fields'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/custom/confirm-dialog'
import { SelectField } from '@/components/ui/custom/select-field'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import {
  disableAdminEmailAction,
  sendAdminTestEmailAction,
  updateAdminConfigurationAction
} from '@/server/web/actions/instance'
import type { AdminEmailSettings } from '@/types/instance/schema'
import type { SmtpSecurity } from '@/types/mail/schema'

/** Email page (upstream `apps/admin` email page): SMTP switch, SMTP settings and a test email. */
export function AdminEmailForm({ settings }: { settings: AdminEmailSettings }) {
  const t = useTranslations('admin.email')
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [enabled, setEnabled] = useState(settings.enabled)
  const [confirmOff, setConfirmOff] = useState(false)
  const [testing, setTesting] = useState(false)
  const securityId = useId()
  const initial = {
    host: settings.host,
    port: settings.port,
    security: settings.security,
    from: settings.from,
    user: settings.user,
    password: ''
  }
  const [values, setValues] = useState(initial)
  const set = (patch: Partial<typeof initial>) => setValues(current => ({ ...current, ...patch }))
  const dirty = JSON.stringify(values) !== JSON.stringify(initial) || !settings.enabled
  const keepPassword =
    settings.passwordSet &&
    values.host.trim().toLowerCase() === settings.host.toLowerCase() &&
    values.user.trim() === settings.user

  function save(event: FormEvent) {
    event.preventDefault()
    run(
      () =>
        updateAdminConfigurationAction({
          ENABLE_SMTP: '1',
          EMAIL_HOST: values.host,
          EMAIL_PORT: values.port,
          EMAIL_USE_TLS: values.security === 'tls' ? '1' : '0',
          EMAIL_USE_SSL: values.security === 'ssl' ? '1' : '0',
          EMAIL_FROM: values.from,
          EMAIL_HOST_USER: values.user,
          ...(values.password && { EMAIL_HOST_PASSWORD: values.password })
        }),
      () => {
        set({ password: '' })
        toast.success(t('saved'))
        router.refresh()
      }
    )
  }

  function turnOff() {
    run(disableAdminEmailAction, () => {
      setConfirmOff(false)
      setEnabled(false)
      toast.success(t('disabled'))
      router.refresh()
    })
  }

  return (
    <div className='space-y-8'>
      <SettingRow
        icon={<EnvelopeSimpleIcon />}
        title={t('enable')}
        description={t('enableHint')}
        control={
          <Switch
            aria-label={t('enable')}
            checked={enabled}
            disabled={pending}
            // Turning on only opens the form; the settings are stored with `ENABLE_SMTP` on save.
            onCheckedChange={checked =>
              checked ? setEnabled(true) : settings.enabled ? setConfirmOff(true) : setEnabled(false)
            }
          />
        }
      />

      {enabled && (
        <form className='space-y-8' onSubmit={save}>
          <fieldset disabled={pending} className='grid gap-4 md:grid-cols-2'>
            <TextField
              label={t('host')}
              value={values.host}
              onChange={host => set({ host })}
              placeholder='smtp.example.com'
              required
            />
            <TextField
              label={t('port')}
              value={values.port}
              onChange={port => set({ port })}
              placeholder='587'
              required
            />
            <TextField
              label={t('from')}
              hint={t('fromHint')}
              value={values.from}
              onChange={from => set({ from })}
              placeholder='Lancity <no-reply@example.com>'
              required
            />
            <div className='space-y-1.5'>
              <Label htmlFor={securityId}>{t('security')}</Label>
              <SelectField
                id={securityId}
                value={values.security}
                onValueChange={security => set({ security: security as SmtpSecurity })}
                items={[
                  { value: 'tls', label: 'STARTTLS' },
                  { value: 'ssl', label: 'SSL/TLS' },
                  { value: 'none', label: t('securityNone') }
                ]}
              />
            </div>
          </fieldset>

          <fieldset disabled={pending} className='space-y-4 border-t pt-6'>
            <div>
              <h2 className='text-sm font-medium'>{t('authentication')}</h2>
              <p className='text-xs text-muted-foreground'>{t('authenticationHint')}</p>
            </div>
            <div className='grid gap-4 md:grid-cols-2'>
              <TextField
                label={t('user')}
                value={values.user}
                onChange={user => set({ user })}
                autoComplete='username'
              />
              <SecretField
                label={t('password')}
                value={values.password}
                onChange={password => set({ password })}
                isSet={keepPassword}
                required={Boolean(values.user.trim())}
                disabled={!values.user.trim()}
              />
            </div>
          </fieldset>

          <div className='flex flex-wrap gap-2'>
            {/* Required fields are checked by the browser on submit, which points at the empty one. */}
            <SaveButton pending={pending} disabled={!dirty} />
            <Button
              type='button'
              variant='secondary'
              disabled={pending || dirty || !settings.configured}
              onClick={() => setTesting(true)}
            >
              {t('sendTest')}
            </Button>
          </div>
        </form>
      )}

      <ConfirmDialog
        open={confirmOff}
        onOpenChange={setConfirmOff}
        title={t('disableTitle')}
        description={t('disableDescription')}
        confirmLabel={t('disableConfirm')}
        pending={pending}
        onConfirm={turnOff}
      />
      <TestEmailDialog open={testing} onOpenChange={setTesting} />
    </div>
  )
}

/** Upstream `SendTestEmailModal`: the address to send the sample message to. */
function TestEmailDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations('admin.email')
  const tc = useTranslations('common')
  const { pending, run } = useServerAction()
  const [email, setEmail] = useState('')

  return (
    <Dialog
      open={open}
      onOpenChange={next => {
        if (!next) setEmail('')
        onOpenChange(next)
      }}
    >
      <DialogContent>
        <form
          className='space-y-4'
          onSubmit={event => {
            event.preventDefault()
            run(
              () => sendAdminTestEmailAction({ email: email.trim() }),
              () => {
                toast.success(t('testSent', { email: email.trim() }))
                onOpenChange(false)
                setEmail('')
              }
            )
          }}
        >
          <DialogHeader>
            <DialogTitle>{t('sendTest')}</DialogTitle>
            <DialogDescription>{t('testDescription')}</DialogDescription>
          </DialogHeader>
          <TextField
            label={t('receiver')}
            type='email'
            value={email}
            onChange={setEmail}
            placeholder='name@company.com'
            required
          />
          <DialogFooter>
            <Button type='button' variant='secondary' onClick={() => onOpenChange(false)}>
              {tc('cancel')}
            </Button>
            <Button type='submit' disabled={pending || !email.trim()}>
              {pending ? t('sending') : t('send')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
