'use client'

import { useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { getErrorMessage } from '@/data/i18n/config'
import { cn } from '@/lib/utils'
import { getEmailNotificationsAction, updateEmailNotificationsAction } from '@/server/web/actions/account'
import {
  EMAIL_NOTIFICATION_KEYS,
  type EmailNotificationKey,
  type EmailNotificationSettings
} from '@/types/workspace/schema'

/** Email notification settings: one switch per kind of update; "completed" sits under state changes. */
export function NotificationsTab() {
  const t = useTranslations('accountSettings.notifications')
  const te = useTranslations('errors')
  const [settings, setSettings] = useState<EmailNotificationSettings | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void getEmailNotificationsAction().then(result => {
      if (result.ok) setSettings(result.data)
      else setError(getErrorMessage(te, result.error))
    })
  }, [te])

  async function toggle(key: EmailNotificationKey, value: boolean) {
    if (!settings) return
    const previous = settings
    setSettings({ ...settings, [key]: value })
    const result = await updateEmailNotificationsAction({ [key]: value })
    if (result.ok) setSettings(result.data)
    else {
      setSettings(previous)
      toast.error(getErrorMessage(te, result.error))
    }
  }

  return (
    <div className='space-y-6'>
      <div className='space-y-1'>
        <h2 className='text-lg font-semibold'>{t('title')}</h2>
        <p className='text-sm text-muted-foreground'>{t('description')}</p>
      </div>
      {error && (
        <p role='alert' className='text-sm text-destructive'>
          {error}
        </p>
      )}
      {!settings && !error && <Skeleton className='h-48 w-full' />}
      {settings && (
        <ul className='space-y-1'>
          {EMAIL_NOTIFICATION_KEYS.map(key => (
            <li
              key={key}
              className={cn(
                'flex items-center justify-between gap-6 py-3',
                key === 'issue_completed' && 'ml-1 border-l-2 pl-4'
              )}
            >
              <div className='min-w-0 space-y-0.5'>
                <p id={`email-${key}`} className='text-sm font-medium'>
                  {t(`kinds.${key}.title`)}
                </p>
                <p className='text-xs text-muted-foreground'>{t(`kinds.${key}.description`)}</p>
              </div>
              <Switch
                aria-labelledby={`email-${key}`}
                checked={settings[key]}
                onCheckedChange={value => void toggle(key, value)}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
