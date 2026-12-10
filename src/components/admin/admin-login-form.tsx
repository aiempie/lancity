'use client'

import { EyeIcon, EyeSlashIcon } from '@phosphor-icons/react'
import { useState, type FormEvent } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
import { Label } from '@/components/ui/label'
import { getErrorMessage } from '@/data/i18n/config'
import { apiV1Routes, linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import type { MessageError } from '@/types/i18n/schema'
import { adminLoginSchema } from '@/types/instance/schema'

const fieldClass = 'h-10 px-3 text-base md:text-sm'

/**
 * Admin sign-in error codes (`ADMIN_ERROR_CODES` in `src/server/instance/admin.ts`) and their messages. An unknown
 * email and a non-admin account share one message, so the form does not reveal which accounts exist.
 */
const ADMIN_LOGIN_ERRORS: Record<string, MessageError> = {
  ADMIN_AUTHENTICATION_FAILED: 'adminLoginFailed',
  ADMIN_USER_DOES_NOT_EXIST: 'adminLoginFailed',
  REQUIRED_ADMIN_EMAIL_PASSWORD: 'invalidForm',
  INVALID_ADMIN_EMAIL: 'invalidEmail',
  ADMIN_USER_DEACTIVATED: 'accountDeactivated',
  INSTANCE_NOT_CONFIGURED: 'instanceNotConfigured'
}

/**
 * POST /instances/admins/sign-in. Through the API, not a Server Action: the endpoint returns the Better Auth session
 * cookie, which the browser has to store before the console layout checks the session.
 */
async function signInAdmin(email: string, password: string): Promise<MessageError | null> {
  const response = await fetch(`${linkto.apiV1}${linkto.apiInstances}${apiV1Routes.instanceAdminSignIn}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password })
  }).catch(() => null)
  if (!response) return 'connectionFailed'
  if (response.ok) return null
  if (response.status === 429) return 'tooManyAttempts'
  const body = (await response.json().catch(() => null)) as { error?: { code?: string } } | null
  return ADMIN_LOGIN_ERRORS[body?.error?.code ?? ''] ?? 'actionFailed'
}

/** Email and password sign-in of the instance admin console (upstream `apps/admin` sign-in form). */
export function AdminLoginForm() {
  const router = useRouter()
  const t = useTranslations()
  const tErrors = useTranslations('errors')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const parsed = adminLoginSchema.safeParse(Object.fromEntries(new FormData(event.currentTarget)))
    if (!parsed.success) {
      setError(parsed.error.issues[0].message)
      return
    }

    setPending(true)
    setError('')
    const failure = await signInAdmin(parsed.data.email, parsed.data.password)
    if (failure) {
      setError(failure)
      setPending(false)
      return
    }
    router.replace(linkto.adminSettings())
    router.refresh({ showProgress: false })
  }

  return (
    <Card className='w-full max-w-sm gap-6 shadow-sm [--card-spacing:--spacing(6)]'>
      <CardHeader>
        <CardTitle className='text-xl font-semibold tracking-tight'>
          <h1>{t('admin.login.title')}</h1>
        </CardTitle>
        <CardDescription>{t('admin.login.subtitle')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form className='space-y-4' method='post' onSubmit={submit} noValidate>
          <fieldset disabled={pending} className='space-y-4'>
            <div className='space-y-1.5'>
              <Label htmlFor='admin-email'>{t('auth.email')}</Label>
              <Input
                id='admin-email'
                className={fieldClass}
                name='email'
                type='email'
                autoComplete='email'
                placeholder='name@company.com'
                autoFocus
                required
              />
            </div>
            <div className='space-y-1.5'>
              <Label htmlFor='admin-password'>{t('auth.password')}</Label>
              <InputGroup className='h-10'>
                <InputGroupInput
                  id='admin-password'
                  className={fieldClass}
                  name='password'
                  type={showPassword ? 'text' : 'password'}
                  autoComplete='current-password'
                  maxLength={128}
                  required
                />
                <InputGroupAddon align='inline-end'>
                  <InputGroupButton
                    size='icon-sm'
                    aria-label={t(showPassword ? 'auth.entry.hidePassword' : 'auth.entry.showPassword')}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword(value => !value)}
                  >
                    {showPassword ? <EyeSlashIcon className='size-4' /> : <EyeIcon className='size-4' />}
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
            </div>
            <Button className='h-10 w-full' type='submit'>
              {t('auth.login')}
            </Button>
          </fieldset>
          {error && (
            <p role='alert' className='text-sm text-destructive'>
              {getErrorMessage(tErrors, error)}
            </p>
          )}
        </form>
      </CardContent>
    </Card>
  )
}
