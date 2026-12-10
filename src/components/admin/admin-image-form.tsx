'use client'

import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { toast } from 'sonner'
import { SaveButton, SecretField } from '@/components/admin/admin-fields'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { updateAdminConfigurationAction } from '@/server/web/actions/instance'
import type { AdminImageSettings } from '@/types/instance/schema'

/** Images page (upstream `apps/admin` image form): the Unsplash access key used by the cover image picker. */
export function AdminImageForm({ settings }: { settings: AdminImageSettings }) {
  const t = useTranslations('admin.image')
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [accessKey, setAccessKey] = useState('')

  return (
    <form
      className='space-y-8'
      onSubmit={event => {
        event.preventDefault()
        run(
          () => updateAdminConfigurationAction({ UNSPLASH_ACCESS_KEY: accessKey }),
          () => {
            setAccessKey('')
            toast.success(t('saved'))
            router.refresh()
          }
        )
      }}
    >
      <fieldset disabled={pending} className='max-w-md'>
        <SecretField
          label={t('accessKey')}
          hint={
            <a
              href='https://unsplash.com/developers'
              target='_blank'
              rel='noreferrer'
              className='text-primary hover:underline'
            >
              {t('accessKeyHint')}
            </a>
          }
          value={accessKey}
          onChange={setAccessKey}
          isSet={settings.accessKeySet}
          required
        />
      </fieldset>
      <SaveButton pending={pending} disabled={!accessKey.trim()} />
    </form>
  )
}
