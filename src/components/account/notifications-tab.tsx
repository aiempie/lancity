'use client'

import { useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { getErrorMessage } from '@/data/i18n/config'
import { useServerAction } from '@/hooks/use-server-action'
import { cn } from '@/lib/utils'
import { getNotificationSettingsAction, updateNotificationSettingsAction } from '@/server/web/actions/account'
import {
  NOTIFICATION_CHANNELS,
  NOTIFICATION_PREFERENCE_KEYS,
  type NotificationChannel,
  type NotificationPreferenceKey,
  type NotificationSettings
} from '@/types/notification/schema'

const sameSettings = (a: NotificationSettings, b: NotificationSettings) =>
  NOTIFICATION_CHANNELS.every(channel => NOTIFICATION_PREFERENCE_KEYS.every(key => a[channel][key] === b[channel][key]))

/**
 * Notification settings: one row per kind of update, one column per channel. Changes stay local until "Save";
 * "Cancel" goes back to the stored settings. "Completed" sits under state changes.
 */
export function NotificationsTab() {
  const t = useTranslations('accountSettings.notifications')
  const tc = useTranslations('common')
  const te = useTranslations('errors')
  const { pending, run } = useServerAction()
  const [stored, setStored] = useState<NotificationSettings | null>(null)
  const [draft, setDraft] = useState<NotificationSettings | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void getNotificationSettingsAction().then(result => {
      if (result.ok) {
        setStored(result.data)
        setDraft(result.data)
      } else setError(getErrorMessage(te, result.error))
    })
  }, [te])

  const dirty = Boolean(stored && draft && !sameSettings(stored, draft))

  function toggle(channel: NotificationChannel, key: NotificationPreferenceKey, value: boolean) {
    setDraft(current => current && { ...current, [channel]: { ...current[channel], [key]: value } })
  }

  function save() {
    if (!stored || !draft) return
    // Only the channels that changed are sent, each with its full set of flags.
    const changed = Object.fromEntries(
      NOTIFICATION_CHANNELS.filter(channel =>
        NOTIFICATION_PREFERENCE_KEYS.some(key => stored[channel][key] !== draft[channel][key])
      ).map(channel => [channel, draft[channel]])
    )
    run(
      () => updateNotificationSettingsAction(changed),
      data => {
        setStored(data)
        setDraft(data)
        toast.success(t('saved'))
      }
    )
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
      {!draft && !error && <Skeleton className='h-48 w-full' />}
      {draft && (
        <form
          className='space-y-4'
          onSubmit={event => {
            event.preventDefault()
            save()
          }}
        >
          <div className='rounded-lg border'>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('kind')}</TableHead>
                  {NOTIFICATION_CHANNELS.map(channel => (
                    <TableHead key={channel} className='w-24 text-center'>
                      {t(`channels.${channel}`)}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {NOTIFICATION_PREFERENCE_KEYS.map(key => (
                  <TableRow key={key}>
                    <TableCell className='whitespace-normal'>
                      <div className={cn('min-w-0 space-y-0.5', key === 'issue_completed' && 'ml-1 border-l-2 pl-4')}>
                        <p className='text-sm font-medium'>{t(`kinds.${key}.title`)}</p>
                        <p className='text-xs text-muted-foreground'>{t(`kinds.${key}.description`)}</p>
                      </div>
                    </TableCell>
                    {NOTIFICATION_CHANNELS.map(channel => (
                      <TableCell key={channel} className='text-center'>
                        <Switch
                          aria-label={t('toggle', { kind: t(`kinds.${key}.title`), channel: t(`channels.${channel}`) })}
                          checked={draft[channel][key]}
                          disabled={pending}
                          onCheckedChange={value => toggle(channel, key, value)}
                        />
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <p className='text-xs text-muted-foreground'>{t('slackHint')}</p>
          <div className='flex justify-end gap-2'>
            <Button type='button' variant='secondary' disabled={pending || !dirty} onClick={() => setDraft(stored)}>
              {tc('cancel')}
            </Button>
            <Button type='submit' disabled={pending || !dirty}>
              {pending ? tc('saving') : tc('save')}
            </Button>
          </div>
        </form>
      )}
    </div>
  )
}
