'use client'

import { GearSixIcon, KeyIcon, PasswordIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { SettingRow } from '@/components/admin/admin-fields'
import { ProviderIcon } from '@/components/admin/admin-provider-icon'
import { PROVIDERS } from '@/components/admin/admin-providers'
import { Button } from '@/components/ui/button'
import { Link } from '@/components/ui/custom/link'
import { Switch } from '@/components/ui/switch'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { toggleAdminAuthAction } from '@/server/web/actions/instance'
import { ADMIN_OAUTH_PROVIDERS, type AdminAuthMethodKey, type AdminAuthSettings } from '@/types/instance/schema'

/** Authentication page (upstream `apps/admin` authentication page): sign-up policy and every sign-in method. */
export function AdminAuthentication({ settings }: { settings: AdminAuthSettings }) {
  const t = useTranslations('admin.authentication')
  const router = useRouter()
  const { pending, run } = useServerAction()

  function toggle(input: { key: AdminAuthMethodKey | 'ENABLE_SIGNUP'; enabled: boolean }) {
    run(
      () => toggleAdminAuthAction(input),
      () => {
        toast.success(t('saved'))
        router.refresh()
      }
    )
  }

  return (
    <div className='space-y-8'>
      <SettingRow
        title={t('signup')}
        description={t('signupHint')}
        control={
          <Switch
            aria-label={t('signup')}
            checked={settings.signupEnabled}
            disabled={pending}
            onCheckedChange={enabled => toggle({ key: 'ENABLE_SIGNUP', enabled })}
          />
        }
      />

      <div className='space-y-3'>
        <div>
          <h2 className='text-sm font-medium'>{t('methods')}</h2>
          <p className='text-xs text-muted-foreground'>{t('methodsHint')}</p>
        </div>
        <SettingRow
          icon={<KeyIcon />}
          title={t('magic')}
          description={settings.smtpConfigured ? t('magicHint') : t('magicNeedsSmtp')}
          control={
            <Switch
              aria-label={t('magic')}
              checked={settings.magicEnabled}
              disabled={pending}
              onCheckedChange={enabled => toggle({ key: 'ENABLE_MAGIC_LINK_LOGIN', enabled })}
            />
          }
        />
        <SettingRow
          icon={<PasswordIcon />}
          title={t('password')}
          description={settings.passwordEnabled ? t('passwordLocked') : t('passwordHint')}
          control={
            <Switch
              aria-label={t('password')}
              checked={settings.passwordEnabled}
              // Admins sign in to the console with a password, so it can be turned on here but not off.
              disabled={pending || settings.passwordEnabled}
              onCheckedChange={enabled => toggle({ key: 'ENABLE_EMAIL_PASSWORD', enabled })}
            />
          }
        />
        {ADMIN_OAUTH_PROVIDERS.map(provider => {
          const meta = PROVIDERS[provider]
          const state = settings.providers[provider]
          return (
            <SettingRow
              key={provider}
              icon={<ProviderIcon provider={provider} />}
              title={meta.name}
              description={t('providerHint', { provider: meta.name })}
              control={
                state.configured ? (
                  <>
                    <Button
                      variant='secondary'
                      size='sm'
                      nativeButton={false}
                      render={<Link href={linkto.adminAuthProvider(provider)} />}
                    >
                      {t('edit')}
                    </Button>
                    <Switch
                      aria-label={t('enableProvider', { provider: meta.name })}
                      checked={state.enabled}
                      disabled={pending}
                      onCheckedChange={enabled => toggle({ key: meta.enabledKey, enabled })}
                    />
                  </>
                ) : (
                  <Button
                    variant='secondary'
                    size='sm'
                    nativeButton={false}
                    render={<Link href={linkto.adminAuthProvider(provider)} />}
                  >
                    <GearSixIcon />
                    {t('configure')}
                  </Button>
                )
              }
            />
          )
        })}
      </div>
    </div>
  )
}
