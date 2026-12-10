'use client'

import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useServerAction } from '@/hooks/use-server-action'
import { updateInstanceGeneralAction } from '@/server/web/actions/instance'
import type { AdminGeneralSettings } from '@/types/instance/schema'

/** General settings of the instance (upstream `apps/admin` general form). Save stays disabled until something changes. */
export function AdminGeneralForm({ settings }: { settings: AdminGeneralSettings }) {
  const t = useTranslations('admin.general')
  const tc = useTranslations('common')
  const { pending, run } = useServerAction()
  const [savedName, setSavedName] = useState(settings.instanceName)
  const [name, setName] = useState(settings.instanceName)
  const dirty = name.trim() !== savedName

  return (
    <form
      className='space-y-8'
      onSubmit={event => {
        event.preventDefault()
        const instanceName = name.trim()
        run(
          () => updateInstanceGeneralAction({ instanceName }),
          () => {
            setSavedName(instanceName)
            setName(instanceName)
            toast.success(t('saved'))
          }
        )
      }}
    >
      <fieldset disabled={pending} className='space-y-4'>
        <h2 className='text-sm font-medium'>{t('details')}</h2>
        <div className='grid gap-4 md:grid-cols-2'>
          <div className='space-y-1.5'>
            <Label htmlFor='instance-name'>{t('name')}</Label>
            <Input
              id='instance-name'
              required
              maxLength={255}
              value={name}
              onChange={event => setName(event.target.value)}
            />
          </div>
          <div className='space-y-1.5'>
            <Label htmlFor='instance-admin-email'>{t('email')}</Label>
            <Input id='instance-admin-email' type='email' value={settings.adminEmail} disabled readOnly />
          </div>
        </div>
      </fieldset>

      <Button type='submit' disabled={pending || !dirty || !name.trim()}>
        {pending ? tc('saving') : tc('save')}
      </Button>
    </form>
  )
}
