import { headers } from 'next/headers'
import { AuthForm } from '@/components/auth/auth-form'
import { getDb } from '@/db/client'
import { loadAuthPageSettings } from '@/server/identity/settings'
import { enabledProviders, isGoogleEnabled } from '@/lib/auth/auth'
import { loadInstanceName } from '@/server/web/context'
import { pageMetadata } from '@/lib/metadata'

export const generateMetadata = () => pageMetadata('auth.register')

export default async function RegisterPage() {
  await headers()
  const [settings, instanceName] = await Promise.all([loadAuthPageSettings(getDb()), loadInstanceName()])
  return (
    <AuthForm
      mode='register'
      instanceName={instanceName}
      googleEnabled={isGoogleEnabled(settings)}
      providers={enabledProviders(settings).filter(id => id !== 'google')}
    />
  )
}
