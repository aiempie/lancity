'use client'

import { EyeIcon, EyeSlashIcon } from '@phosphor-icons/react'
import { useState, type FormEvent } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Link } from '@/components/ui/custom/link'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
import { Separator } from '@/components/ui/separator'
import { getErrorMessage } from '@/data/i18n/config'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { authClient } from '@/lib/auth/auth-client'
import { loginSchema, registerSchema, type AuthFormMode } from '@/types/auth/schema'
import type { MessageError } from '@/types/i18n/schema'
import { MagicCodeForm, ProviderButtons } from './auth-extras'
import { SignInMethods } from './sign-in-methods'
import { authMessages } from './auth-messages'

const fieldClass = 'h-10 px-3 text-base md:text-sm'

/** Sign-in and sign-up auth screen: a centred column of 22.5rem under the top bar. */
export function AuthForm({
  mode,
  googleEnabled,
  oauthError,
  providers = [],
  magicEnabled = false,
  instanceName
}: {
  mode: AuthFormMode
  /** Instance name used in the greeting (`/admin/general`). */
  instanceName: string
  googleEnabled: boolean
  oauthError?: MessageError
  /** Other enabled OAuth providers (github, gitlab, gitea). */
  providers?: string[]
  magicEnabled?: boolean
}) {
  const router = useRouter()
  const locale = useLocale()
  const t = useTranslations()
  const tErrors = useTranslations('errors')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const registering = mode === 'register'
  const title = t(`auth.${mode}`)
  const activeError = error || oauthError
  const hasOAuth = googleEnabled || providers.length > 0

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    const parsed = registering ? registerSchema.safeParse(fields) : loginSchema.safeParse(fields)
    if (!parsed.success) {
      setError(parsed.error.issues[0].message)
      return
    }

    setPending(true)
    setError('')
    try {
      const data = parsed.data
      const result =
        'identifier' in data
          ? data.identifier.includes('@')
            ? await authClient.signIn.email({ email: data.identifier, password: data.password })
            : await authClient.signIn.username({ username: data.identifier, password: data.password })
          : await authClient.signUp.email(data)

      if (result.error) {
        if (!registering) {
          setError('invalidCredentials')
        } else if (result.error.status >= 500) {
          setError('registerFailed')
        } else {
          setError('registerConflict')
        }
        return
      }

      router.replace(linkto.home)
      router.refresh({ showProgress: false })
    } catch {
      setError('connectionFailed')
    } finally {
      setPending(false)
    }
  }

  async function signInWithGoogle() {
    setPending(true)
    setError('')
    try {
      const result = await authClient.signIn.social({
        provider: 'google',
        callbackURL: linkto.home,
        errorCallbackURL: linkto.login
      })
      if (result.error) setError('googleLoginFailed')
    } catch {
      setError('googleConnectionFailed')
    } finally {
      setPending(false)
    }
  }

  const passwordForm = (
    <form className='space-y-4' method='post' onSubmit={submit} noValidate>
      <fieldset disabled={pending} className='space-y-4'>
        {registering ? (
          <>
            <div className='space-y-1.5'>
              <Label htmlFor='auth-name'>{t('auth.name')}</Label>
              <Input id='auth-name' className={fieldClass} name='name' autoComplete='name' maxLength={100} required />
            </div>
            <div className='space-y-1.5'>
              <Label htmlFor='auth-username'>{t('auth.username')}</Label>
              <Input
                id='auth-username'
                className={fieldClass}
                name='username'
                autoComplete='username'
                minLength={3}
                maxLength={30}
                required
              />
            </div>
            <div className='space-y-1.5'>
              <Label htmlFor='auth-email'>{t('auth.email')}</Label>
              <Input
                id='auth-email'
                className={fieldClass}
                name='email'
                type='email'
                autoComplete='email'
                placeholder='name@company.com'
                required
              />
            </div>
          </>
        ) : (
          <div className='space-y-1.5'>
            <Label htmlFor='auth-identifier'>{t('auth.identifier')}</Label>
            <Input
              id='auth-identifier'
              className={fieldClass}
              name='identifier'
              autoComplete='username'
              autoFocus
              required
            />
          </div>
        )}
        <div className='space-y-1.5'>
          <Label htmlFor='auth-password'>{t('auth.password')}</Label>
          <InputGroup className='h-10'>
            <InputGroupInput
              id='auth-password'
              className={fieldClass}
              name='password'
              type={showPassword ? 'text' : 'password'}
              autoComplete={registering ? 'new-password' : 'current-password'}
              minLength={registering ? 8 : undefined}
              maxLength={128}
              aria-describedby={registering ? 'auth-password-hint' : undefined}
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
          {registering ? (
            <p id='auth-password-hint' className='text-xs text-muted-foreground'>
              {t('auth.entry.passwordHint')}
            </p>
          ) : (
            <Link
              className='inline-block text-xs font-medium text-primary hover:underline'
              href={`${linkto.login}?forgot=1`}
            >
              {authMessages[locale].forgotPassword}
            </Link>
          )}
        </div>
        <Button className='h-10 w-full' type='submit'>
          {title}
        </Button>
      </fieldset>
      {activeError && (
        <p role='alert' className='text-sm text-destructive'>
          {getErrorMessage(tErrors, activeError)}
        </p>
      )}
    </form>
  )

  return (
    // The form sits in a card on a muted background.
    <main className='flex flex-1 items-center justify-center bg-muted/40 px-5 py-10'>
      <Card className='w-full max-w-sm gap-6 shadow-sm [--card-spacing:--spacing(6)]'>
        <CardHeader>
          <CardTitle className='text-xl font-semibold tracking-tight'>
            <h1>{t(`auth.entry.${mode}Title`, { name: instanceName })}</h1>
          </CardTitle>
          <CardDescription>{t(`auth.entry.${mode}Subtitle`, { name: instanceName })}</CardDescription>
        </CardHeader>
        <CardContent className='space-y-6'>
          {hasOAuth && (
            <div className='space-y-2'>
              {googleEnabled && (
                <Button
                  className='h-10 w-full'
                  type='button'
                  variant='outline'
                  disabled={pending}
                  onClick={signInWithGoogle}
                >
                  {t('auth.continueWithGoogle')}
                </Button>
              )}
              {providers.length > 0 && <ProviderButtons providers={providers} />}
              <div className='flex items-center gap-3 pt-2 text-xs text-muted-foreground'>
                <Separator className='flex-1' />
                {t('auth.entry.or')}
                <Separator className='flex-1' />
              </div>
            </div>
          )}

          {magicEnabled && !registering ? (
            <SignInMethods password={passwordForm} code={<MagicCodeForm />} />
          ) : (
            passwordForm
          )}
        </CardContent>
      </Card>
    </main>
  )
}
