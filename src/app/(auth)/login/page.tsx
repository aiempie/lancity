import { AuthForm } from '@/components/auth/auth-form'
import { PasswordResetForm } from '@/components/auth/auth-extras'
import { enabledProviders, isGoogleEnabled } from '@/lib/auth/auth'
import { getDb } from '@/db/client'
import { loadAuthPageSettings } from '@/server/identity/settings'
import { loadInstanceName } from '@/server/web/context'
import { pageMetadata } from '@/lib/metadata'

export const generateMetadata = () => pageMetadata('auth.login')

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const { error, token, forgot } = await searchParams
  const oauthError = error === 'account_not_linked' ? 'googleAccountNotLinked' : error ? 'googleLoginFailed' : undefined

  // `?token=` comes from the emailed reset link; `?forgot=1` asks for one.
  if (typeof token === 'string' && token) {
    return (
      <main className='mx-auto w-full max-w-md space-y-5 px-5 py-12'>
        <PasswordResetForm token={token} />
      </main>
    )
  }
  if (forgot) {
    return (
      <main className='mx-auto w-full max-w-md space-y-5 px-5 py-12'>
        <PasswordResetForm />
      </main>
    )
  }

  const [settings, instanceName] = await Promise.all([loadAuthPageSettings(getDb()), loadInstanceName()])
  return (
    <AuthForm
      mode='login'
      instanceName={instanceName}
      googleEnabled={isGoogleEnabled(settings)}
      oauthError={oauthError}
      providers={enabledProviders(settings).filter(id => id !== 'google')}
      magicEnabled={settings.magicLinkEnabled && settings.smtpConfigured}
    />
  )
}
