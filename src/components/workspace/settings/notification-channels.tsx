'use client'

import { PaperPlaneTiltIcon, PlugsConnectedIcon, TrashIcon } from '@phosphor-icons/react'
import { useFormatter, useTranslations } from 'next-intl'
import { useState } from 'react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/custom/confirm-dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { connectSlackAction, disconnectSlackAction, testSlackAction } from '@/server/web/actions/notification'
import type { WorkspaceSlackConnection } from '@/types/notification/schema'

/**
 * Workspace settings, notifications: the bot token the workspace sends Slack DMs with. The token is write only;
 * the page shows the Slack team it belongs to.
 */
export function WorkspaceNotificationSettings({
  slug,
  slack
}: {
  slug: string
  slack: WorkspaceSlackConnection | null
}) {
  const t = useTranslations('workspaceNotifications')
  const tc = useTranslations('common')
  const format = useFormatter()
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [token, setToken] = useState('')
  const [editing, setEditing] = useState(!slack)
  const [disconnecting, setDisconnecting] = useState(false)
  const value = token.trim()

  return (
    <div className='space-y-6'>
      <div className='space-y-1'>
        <h2 className='text-lg font-semibold'>{t('title')}</h2>
        <p className='text-sm text-muted-foreground'>{t('description')}</p>
      </div>
      <section className='space-y-4 rounded-lg border p-4'>
        <div className='flex flex-wrap items-start justify-between gap-3'>
          <div className='min-w-0 space-y-1'>
            <div className='flex items-center gap-2'>
              <h3 className='font-medium'>{t('slack.title')}</h3>
              {slack && (
                <Badge variant={slack.active ? 'default' : 'destructive'}>
                  {slack.active ? t('slack.active') : t('slack.inactive')}
                </Badge>
              )}
            </div>
            <p className='text-sm text-muted-foreground'>{t('slack.description')}</p>
          </div>
        </div>
        {slack && (
          <div className='space-y-1 text-sm'>
            <p>{t('slack.connected', { team: slack.teamName || slack.teamId })}</p>
            <p className='text-xs text-muted-foreground'>
              {t('slack.updatedOn', { date: format.dateTime(new Date(slack.updatedAt), { dateStyle: 'medium' }) })}
            </p>
            {!slack.active && (
              <p role='alert' className='text-sm text-destructive'>
                {t('slack.rejected')}
              </p>
            )}
          </div>
        )}
        {editing ? (
          <form
            className='space-y-3'
            onSubmit={event => {
              event.preventDefault()
              run(
                () => connectSlackAction(slug, value),
                () => {
                  setToken('')
                  setEditing(false)
                  toast.success(t('slack.saved'))
                  router.refresh()
                }
              )
            }}
          >
            <div className='space-y-1.5'>
              <Label htmlFor='slack-token'>{t('slack.token')}</Label>
              <Input
                id='slack-token'
                type='password'
                autoComplete='off'
                spellCheck={false}
                required
                placeholder='xoxb-…'
                value={token}
                onChange={event => setToken(event.target.value)}
                className='font-mono'
              />
              <p className='text-xs text-muted-foreground'>{t('slack.tokenHint')}</p>
            </div>
            <div className='flex flex-wrap gap-2'>
              <Button type='submit' disabled={pending || !value}>
                <PlugsConnectedIcon />
                {slack ? t('slack.replace') : t('slack.connect')}
              </Button>
              {slack && (
                <Button
                  type='button'
                  variant='secondary'
                  onClick={() => {
                    setToken('')
                    setEditing(false)
                  }}
                >
                  {tc('cancel')}
                </Button>
              )}
            </div>
          </form>
        ) : (
          slack && (
            <div className='flex flex-wrap gap-2'>
              <Button
                variant='secondary'
                disabled={pending || !slack.active}
                onClick={() =>
                  run(
                    () => testSlackAction(slug),
                    () => toast.success(t('slack.testSent'))
                  )
                }
              >
                <PaperPlaneTiltIcon />
                {t('slack.test')}
              </Button>
              <Button variant='secondary' onClick={() => setEditing(true)}>
                {t('slack.replace')}
              </Button>
              <Button variant='destructive' onClick={() => setDisconnecting(true)}>
                <TrashIcon />
                {t('slack.disconnect')}
              </Button>
            </div>
          )
        )}
      </section>
      <ConfirmDialog
        open={disconnecting}
        onOpenChange={setDisconnecting}
        title={t('slack.disconnectTitle')}
        description={t('slack.disconnectDescription')}
        confirmLabel={t('slack.disconnect')}
        pending={pending}
        onConfirm={() =>
          run(
            () => disconnectSlackAction(slug),
            () => {
              setDisconnecting(false)
              setEditing(true)
              toast.success(t('slack.disconnected'))
              router.refresh()
            }
          )
        }
      />
    </div>
  )
}
