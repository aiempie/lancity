'use client'

import { useTranslations } from 'next-intl'
import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { CopyField, SaveButton, SecretField, SettingRow, TextField } from '@/components/admin/admin-fields'
import { ProviderIcon } from '@/components/admin/admin-provider-icon'
import { PROVIDERS } from '@/components/admin/admin-providers'
import { Button } from '@/components/ui/button'
import { Link } from '@/components/ui/custom/link'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { toggleAdminAuthAction, updateAdminConfigurationAction } from '@/server/web/actions/instance'
import type { AdminOauthProvider, AdminProviderPage } from '@/types/instance/schema'

/**
 * One OAuth provider (upstream `apps/admin` provider pages): on/off switch, client credentials, profile sync and the
 * URLs to paste into the provider's OAuth app.
 */
export function AdminProviderForm({ provider, page }: { provider: AdminOauthProvider; page: AdminProviderPage }) {
  const t = useTranslations('admin.provider')
  const tc = useTranslations('common')
  const meta = PROVIDERS[provider]
  const router = useRouter()
  const { pending, run } = useServerAction()
  const initial = {
    clientId: page.clientId,
    secret: '',
    host: page.host,
    organizationId: page.organizationId,
    sync: page.sync
  }
  const [values, setValues] = useState(initial)
  const set = (patch: Partial<typeof initial>) => setValues(current => ({ ...current, ...patch }))
  const dirty = JSON.stringify(values) !== JSON.stringify(initial)
  function save(event: FormEvent) {
    event.preventDefault()
    run(
      () =>
        updateAdminConfigurationAction({
          [meta.clientIdKey]: values.clientId,
          [meta.syncKey]: values.sync ? '1' : '0',
          ...(values.secret && { [meta.clientSecretKey]: values.secret }),
          ...(meta.hostKey && { [meta.hostKey]: values.host }),
          ...(meta.organizationKey && { [meta.organizationKey]: values.organizationId })
        }),
      () => {
        toast.success(t('saved', { provider: meta.name }))
        router.refresh()
      }
    )
  }

  const docs = (
    <a href={meta.docsUrl} target='_blank' rel='noreferrer' className='text-primary hover:underline'>
      {t('docs', { provider: meta.name })}
    </a>
  )

  return (
    <div className='space-y-8'>
      <SettingRow
        icon={<ProviderIcon provider={provider} />}
        title={meta.name}
        description={page.configured ? t('enableHint', { provider: meta.name }) : t('configureFirst')}
        control={
          <Switch
            aria-label={t('enable', { provider: meta.name })}
            checked={page.enabled}
            disabled={pending || !page.configured}
            onCheckedChange={enabled =>
              run(
                () => toggleAdminAuthAction({ key: meta.enabledKey, enabled }),
                () => {
                  toast.success(t(enabled ? 'enabled' : 'disabled', { provider: meta.name }))
                  router.refresh()
                }
              )
            }
          />
        }
      />

      <form className='space-y-8' onSubmit={save}>
        <fieldset disabled={pending} className='grid gap-4 md:grid-cols-2'>
          {meta.hostKey && (
            <TextField
              label={t('host')}
              hint={provider === 'gitlab' ? t('gitlabHostHint') : t('giteaHostHint')}
              type='url'
              value={values.host}
              onChange={host => set({ host })}
              placeholder={provider === 'gitlab' ? 'https://gitlab.com' : 'https://gitea.example.com'}
              required
            />
          )}
          <TextField
            label={t('clientId')}
            hint={docs}
            value={values.clientId}
            onChange={clientId => set({ clientId })}
            required
          />
          <SecretField
            label={t('clientSecret')}
            hint={docs}
            value={values.secret}
            onChange={secret => set({ secret })}
            isSet={page.secretSet}
            required
          />
          {meta.organizationKey && (
            <TextField
              label={t('organization')}
              hint={t('organizationHint')}
              value={values.organizationId}
              onChange={organizationId => set({ organizationId })}
            />
          )}
        </fieldset>

        <fieldset disabled={pending} className='flex items-center justify-between gap-4 rounded-lg border px-4 py-3'>
          <div>
            <Label htmlFor={`${provider}-sync`}>{t('sync', { provider: meta.name })}</Label>
            <p className='text-xs text-muted-foreground'>{t('syncHint', { provider: meta.name })}</p>
          </div>
          <Switch id={`${provider}-sync`} checked={values.sync} onCheckedChange={sync => set({ sync })} />
        </fieldset>

        <div className='space-y-4 rounded-lg border bg-muted/30 p-4'>
          <div>
            <h2 className='text-sm font-medium'>{t('appSettings', { provider: meta.name })}</h2>
            <p className='text-xs text-muted-foreground'>{t('appSettingsHint')}</p>
          </div>
          <CopyField label={t('originUrl')} value={page.originUrl} />
          <CopyField label={t('callbackUrl')} value={page.callbackUrl} />
        </div>

        <div className='flex flex-wrap gap-2'>
          <SaveButton pending={pending} disabled={!dirty} />
          <Button
            variant='secondary'
            nativeButton={false}
            render={<Link href={linkto.adminSettings('authentication')} />}
          >
            {tc('back')}
          </Button>
        </div>
      </form>
    </div>
  )
}
