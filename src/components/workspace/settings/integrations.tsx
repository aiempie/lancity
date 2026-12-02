'use client'

import {
  ArrowsClockwiseIcon,
  CopyIcon,
  DownloadSimpleIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon
} from '@phosphor-icons/react'
import { useFormatter, useTranslations } from 'next-intl'
import { useState } from 'react'
import { toast } from 'sonner'
import { OptionPicker } from '@/components/issue/pickers'
import { RelativeTime } from '@/components/issue/issue-detail'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { ConfirmDialog } from '@/components/ui/custom/confirm-dialog'
import { SelectField } from '@/components/ui/custom/select-field'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { Item, ItemGroup } from '@/components/ui/item'
import { ProjectLogo } from '@/components/workspace/logos'
import { apiV1Routes, linkto } from '@/data/linkto'
import { useServerAction } from '@/hooks/use-server-action'
import { cn } from '@/lib/utils'
import {
  createApiTokenAction,
  createWebhookAction,
  deleteApiTokenAction,
  deleteWebhookAction,
  exportIssuesAction,
  rotateWebhookSecretAction,
  updateApiTokenAction,
  updateWebhookAction
} from '@/server/web/actions/integration'
import {
  EXPORT_PROVIDERS,
  WEBHOOK_EVENTS,
  type ApiTokenItem,
  type ExportItem,
  type ExportProviderKey,
  type WebhookEventFlag,
  type WebhookItem
} from '@/types/issue/view-schema'

/** A secret shown once after it is created, with a copy button. */
function SecretDialog({ title, secret, onClose }: { title: string; secret: string; onClose: () => void }) {
  const t = useTranslations('integrations')
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className='sm:max-w-lg'>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{t('secretOnce')}</DialogDescription>
        </DialogHeader>
        <div className='flex items-center gap-2'>
          <Input readOnly aria-label={t('secret')} value={secret} className='font-mono text-xs' />
          <Button
            variant='secondary'
            onClick={() => void navigator.clipboard.writeText(secret).then(() => toast.success(t('copied')))}
          >
            <CopyIcon />
            {t('copy')}
          </Button>
        </div>
        <DialogFooter>
          <Button onClick={onClose}>{t('done')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function SectionHeader({
  title,
  description,
  action
}: {
  title: string
  description: string
  action?: React.ReactNode
}) {
  return (
    <div className='flex flex-wrap items-start justify-between gap-3'>
      <div>
        <h2 className='text-lg font-semibold'>{title}</h2>
        <p className='text-sm text-muted-foreground'>{description}</p>
      </div>
      {action}
    </div>
  )
}

const EXPIRY_OPTIONS = ['7', '30', '90', '365', 'never'] as const

/** Personal API tokens for this workspace (sent as `X-API-Key`). */
export function ApiTokens({ slug, tokens }: { slug: string; tokens: ApiTokenItem[] }) {
  const t = useTranslations('integrations')
  const tc = useTranslations('common')
  const format = useFormatter()
  const { pending, run } = useServerAction()
  const [editing, setEditing] = useState<ApiTokenItem | 'new' | null>(null)
  const [secret, setSecret] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<ApiTokenItem | null>(null)
  return (
    <div className='space-y-4'>
      <SectionHeader
        title={t('tokens.title')}
        description={t('tokens.description')}
        action={
          <Button onClick={() => setEditing('new')}>
            <PlusIcon />
            {t('tokens.add')}
          </Button>
        }
      />
      {tokens.length === 0 ? (
        <p className='rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground'>
          {t('tokens.empty')}
        </p>
      ) : (
        <ItemGroup render={<ul />} className='gap-0 rounded-lg border'>
          {tokens.map(token => (
            <Item render={<li />} variant='row' key={token.id} className='gap-3'>
              <div className='min-w-0 flex-1'>
                <p className='flex items-center gap-2 font-medium'>
                  <span className='truncate'>{token.label}</span>
                  <Badge variant={token.active ? 'secondary' : 'destructive'}>
                    {token.active ? t('tokens.active') : t('tokens.expired')}
                  </Badge>
                </p>
                <p className='text-xs text-muted-foreground'>
                  {token.expiredAt
                    ? t('tokens.expiresOn', {
                        date: format.dateTime(new Date(token.expiredAt), { dateStyle: 'medium' })
                      })
                    : t('tokens.neverExpires')}
                  {' · '}
                  {token.lastUsed ? (
                    <>
                      {t('tokens.lastUsed')} <RelativeTime at={token.lastUsed} />
                    </>
                  ) : (
                    t('tokens.neverUsed')
                  )}
                </p>
                {token.description && <p className='truncate text-sm text-muted-foreground'>{token.description}</p>}
              </div>
              <Button
                size='icon-sm'
                variant='secondary'
                aria-label={t('tokens.edit', { name: token.label })}
                onClick={() => setEditing(token)}
              >
                <PencilSimpleIcon />
              </Button>
              <Button
                size='icon-sm'
                variant='destructive'
                aria-label={t('tokens.delete', { name: token.label })}
                onClick={() => setDeleting(token)}
              >
                <TrashIcon />
              </Button>
            </Item>
          ))}
        </ItemGroup>
      )}
      {editing && (
        <TokenDialog
          slug={slug}
          token={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onCreated={value => {
            setEditing(null)
            setSecret(value)
          }}
        />
      )}
      {secret && <SecretDialog title={t('tokens.created')} secret={secret} onClose={() => setSecret(null)} />}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={open => !open && setDeleting(null)}
        title={t('tokens.deleteTitle', { name: deleting?.label ?? '' })}
        description={t('tokens.deleteDescription')}
        confirmLabel={tc('delete')}
        pending={pending}
        onConfirm={() =>
          deleting &&
          run(
            () => deleteApiTokenAction(slug, deleting.id),
            () => setDeleting(null)
          )
        }
      />
    </div>
  )
}

function TokenDialog({
  slug,
  token,
  onClose,
  onCreated
}: {
  slug: string
  token: ApiTokenItem | null
  onClose: () => void
  onCreated: (secret: string) => void
}) {
  const t = useTranslations('integrations')
  const tc = useTranslations('common')
  const { pending, run } = useServerAction()
  const [label, setLabel] = useState(token?.label ?? '')
  const [description, setDescription] = useState(token?.description ?? '')
  const [expiry, setExpiry] = useState<(typeof EXPIRY_OPTIONS)[number]>('30')
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className='sm:max-w-md'>
        <form
          className='space-y-4'
          onSubmit={event => {
            event.preventDefault()
            if (token) run(() => updateApiTokenAction(slug, token.id, { label: label.trim(), description }), onClose)
            else
              run(
                () =>
                  createApiTokenAction(slug, {
                    label: label.trim(),
                    description,
                    expiresInDays: expiry === 'never' ? null : Number(expiry)
                  }),
                onCreated
              )
          }}
        >
          <DialogHeader>
            <DialogTitle>{token ? t('tokens.editTitle') : t('tokens.add')}</DialogTitle>
          </DialogHeader>
          <div className='space-y-1.5'>
            <Label htmlFor='token-label'>{t('tokens.label')}</Label>
            <Input
              id='token-label'
              required
              autoFocus
              maxLength={255}
              value={label}
              onChange={e => setLabel(e.target.value)}
            />
          </div>
          <div className='space-y-1.5'>
            <Label htmlFor='token-description'>{tc('description')}</Label>
            <Textarea
              id='token-description'
              maxLength={5000}
              value={description}
              onChange={e => setDescription(e.target.value)}
            />
          </div>
          {!token && (
            <div className='space-y-1.5'>
              <Label htmlFor='token-expiry'>{t('tokens.expiry')}</Label>
              <SelectField
                id='token-expiry'
                value={expiry}
                onValueChange={value => setExpiry(value as typeof expiry)}
                items={EXPIRY_OPTIONS.map(value => ({ value, label: t(`tokens.expiryOption.${value}`) }))}
              />
            </div>
          )}
          <DialogFooter>
            <Button type='button' variant='secondary' onClick={onClose}>
              {tc('cancel')}
            </Button>
            <Button type='submit' disabled={pending || !label.trim()}>
              {token ? tc('save') : t('tokens.generate')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Webhooks of the workspace: URL, events, on/off, signing secret. */
export function Webhooks({ slug, webhooks }: { slug: string; webhooks: WebhookItem[] }) {
  const t = useTranslations('integrations')
  const tc = useTranslations('common')
  const { pending, run } = useServerAction()
  const [editing, setEditing] = useState<WebhookItem | 'new' | null>(null)
  const [secret, setSecret] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<WebhookItem | null>(null)
  return (
    <div className='space-y-4'>
      <SectionHeader
        title={t('webhooks.title')}
        description={t('webhooks.description')}
        action={
          <Button onClick={() => setEditing('new')}>
            <PlusIcon />
            {t('webhooks.add')}
          </Button>
        }
      />
      {webhooks.length === 0 ? (
        <p className='rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground'>
          {t('webhooks.empty')}
        </p>
      ) : (
        <ItemGroup render={<ul />} className='gap-0 rounded-lg border'>
          {webhooks.map(hook => (
            <Item render={<li />} variant='row' key={hook.id} className='gap-3'>
              <div className='min-w-0 flex-1'>
                <p className='truncate font-mono text-sm'>{hook.url}</p>
                <p className='text-xs text-muted-foreground'>
                  {WEBHOOK_EVENTS.filter(event => hook[event])
                    .map(event => t(`webhooks.event.${event}`))
                    .join(', ') || t('webhooks.noEvents')}
                </p>
              </div>
              <Label className='gap-1.5 font-normal'>
                <Checkbox
                  aria-label={t('webhooks.enabled', { url: hook.url })}
                  checked={hook.active}
                  disabled={pending}
                  onCheckedChange={checked =>
                    run(() => updateWebhookAction(slug, hook.id, { isActive: Boolean(checked) }))
                  }
                />
                {hook.active ? t('webhooks.on') : t('webhooks.off')}
              </Label>
              <Button
                size='icon-sm'
                variant='secondary'
                aria-label={t('webhooks.edit', { url: hook.url })}
                onClick={() => setEditing(hook)}
              >
                <PencilSimpleIcon />
              </Button>
              <Button
                size='icon-sm'
                variant='secondary'
                aria-label={t('webhooks.rotate', { url: hook.url })}
                title={t('webhooks.rotate', { url: hook.url })}
                disabled={pending}
                onClick={() => run(() => rotateWebhookSecretAction(slug, hook.id), setSecret)}
              >
                <ArrowsClockwiseIcon />
              </Button>
              <Button
                size='icon-sm'
                variant='destructive'
                aria-label={t('webhooks.delete', { url: hook.url })}
                onClick={() => setDeleting(hook)}
              >
                <TrashIcon />
              </Button>
            </Item>
          ))}
        </ItemGroup>
      )}
      {editing && (
        <WebhookDialog
          slug={slug}
          hook={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onCreated={value => {
            setEditing(null)
            setSecret(value)
          }}
        />
      )}
      {secret && <SecretDialog title={t('webhooks.secretTitle')} secret={secret} onClose={() => setSecret(null)} />}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={open => !open && setDeleting(null)}
        title={t('webhooks.deleteTitle')}
        description={deleting?.url}
        confirmLabel={tc('delete')}
        pending={pending}
        onConfirm={() =>
          deleting &&
          run(
            () => deleteWebhookAction(slug, deleting.id),
            () => setDeleting(null)
          )
        }
      />
    </div>
  )
}

function WebhookDialog({
  slug,
  hook,
  onClose,
  onCreated
}: {
  slug: string
  hook: WebhookItem | null
  onClose: () => void
  onCreated: (secret: string) => void
}) {
  const t = useTranslations('integrations')
  const tc = useTranslations('common')
  const { pending, run } = useServerAction()
  const [url, setUrl] = useState(hook?.url ?? '')
  const [events, setEvents] = useState<Record<WebhookEventFlag, boolean>>(
    () =>
      Object.fromEntries(WEBHOOK_EVENTS.map(event => [event, hook ? hook[event] : true])) as Record<
        WebhookEventFlag,
        boolean
      >
  )
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className='sm:max-w-md'>
        <form
          className='space-y-4'
          onSubmit={event => {
            event.preventDefault()
            const input = { url: url.trim(), ...events }
            if (hook) run(() => updateWebhookAction(slug, hook.id, input), onClose)
            else run(() => createWebhookAction(slug, input), onCreated)
          }}
        >
          <DialogHeader>
            <DialogTitle>{hook ? t('webhooks.editTitle') : t('webhooks.add')}</DialogTitle>
            {!hook && <DialogDescription>{t('webhooks.createHint')}</DialogDescription>}
          </DialogHeader>
          <div className='space-y-1.5'>
            <Label htmlFor='webhook-url'>{t('webhooks.url')}</Label>
            <Input
              id='webhook-url'
              type='url'
              required
              autoFocus
              placeholder='https://example.com/plane-webhook'
              value={url}
              onChange={e => setUrl(e.target.value)}
            />
          </div>
          <fieldset className='space-y-2'>
            <legend className='text-sm font-medium'>{t('webhooks.events')}</legend>
            {WEBHOOK_EVENTS.map(name => (
              <Label key={name} className='font-normal'>
                <Checkbox
                  checked={events[name]}
                  onCheckedChange={checked => setEvents(now => ({ ...now, [name]: Boolean(checked) }))}
                />
                {t(`webhooks.event.${name}`)}
              </Label>
            ))}
          </fieldset>
          <DialogFooter>
            <Button type='button' variant='secondary' onClick={onClose}>
              {tc('cancel')}
            </Button>
            <Button type='submit' disabled={pending || !url.trim()}>
              {hook ? tc('save') : t('webhooks.add')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

const statusTone: Record<ExportItem['status'], string> = {
  queued: 'bg-muted text-muted-foreground',
  processing: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
  completed: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  failed: 'bg-destructive/15 text-destructive'
}

/** Plane's work item export: format, projects, one file or one per project, then the history with downloads. */
export function Exports({
  slug,
  projects,
  history
}: {
  slug: string
  projects: { id: number; name: string; identifier: string; logoProps: unknown }[]
  history: ExportItem[]
}) {
  const t = useTranslations('integrations')
  const format = useFormatter()
  const { pending, run } = useServerAction()
  const [provider, setProvider] = useState<ExportProviderKey>('csv')
  const [projectIds, setProjectIds] = useState<number[]>([])
  const [multiple, setMultiple] = useState(false)
  const projectsLabel = projectIds.length
    ? t('exports.projectsSelected', { count: projectIds.length })
    : t('exports.allProjects')
  const nameOf = (id: number) => projects.find(project => project.id === id)?.name ?? `#${id}`
  return (
    <div className='space-y-6'>
      <SectionHeader title={t('exports.title')} description={t('exports.description')} />
      <form
        className='flex flex-wrap items-end gap-3 rounded-lg border p-4'
        onSubmit={event => {
          event.preventDefault()
          run(
            () => exportIssuesAction(slug, { provider, projectIds, multiple }),
            () => toast.success(t('exports.queued'))
          )
        }}
      >
        <div className='space-y-1.5'>
          <Label htmlFor='export-format'>{t('exports.format')}</Label>
          <SelectField
            id='export-format'
            className='w-32'
            value={provider}
            onValueChange={value => setProvider(value as ExportProviderKey)}
            items={EXPORT_PROVIDERS.map(value => ({ value, label: value.toUpperCase() }))}
          />
        </div>
        <div className='space-y-1.5'>
          <p className='text-sm font-medium'>{t('exports.projects')}</p>
          <OptionPicker
            multiple
            appearance='field'
            label={`${t('exports.projects')}: ${projectsLabel}`}
            searchPlaceholder={t('exports.searchProjects')}
            selected={projectIds.map(String)}
            items={projects.map(project => ({
              value: String(project.id),
              label: project.name,
              icon: <ProjectLogo logoProps={project.logoProps} identifier={project.identifier} />,
              keywords: [project.identifier]
            }))}
            onChange={values => setProjectIds(values.map(Number))}
            trigger={<span className='truncate'>{projectsLabel}</span>}
          />
        </div>
        <Label className='h-8 font-normal'>
          <Checkbox checked={multiple} onCheckedChange={checked => setMultiple(Boolean(checked))} />
          {t('exports.multiple')}
        </Label>
        <Button type='submit' variant='secondary' disabled={pending} className='ml-auto'>
          <DownloadSimpleIcon />
          {t('exports.start')}
        </Button>
      </form>
      <section aria-labelledby='export-history' className='space-y-2'>
        <h3 id='export-history' className='font-semibold'>
          {t('exports.history')}
        </h3>
        {history.length === 0 ? (
          <p className='text-sm text-muted-foreground'>{t('exports.empty')}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('exports.projects')}</TableHead>
                <TableHead className='w-20'>{t('exports.format')}</TableHead>
                <TableHead className='w-32'>{t('exports.status')}</TableHead>
                <TableHead className='w-40'>{t('exports.date')}</TableHead>
                <TableHead className='w-12'>
                  <span className='sr-only'>{t('exports.download')}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {history.map(item => (
                <TableRow key={item.id}>
                  <TableCell className='max-w-64 truncate'>{item.projectIds.map(nameOf).join(', ')}</TableCell>
                  <TableCell className='font-mono text-xs'>{item.provider.toUpperCase()}</TableCell>
                  <TableCell>
                    <Badge className={cn('border-0', statusTone[item.status])}>
                      {t(`exports.statusValue.${item.status}`)}
                    </Badge>
                  </TableCell>
                  <TableCell className='text-sm text-muted-foreground'>
                    {format.dateTime(new Date(item.createdAt), { dateStyle: 'medium', timeStyle: 'short' })}
                  </TableCell>
                  <TableCell>
                    {item.downloadable && (
                      <a
                        href={`${linkto.apiV1}${linkto.workspaces}/${encodeURIComponent(slug)}${apiV1Routes.exportIssueDownload.replace(':exportId', String(item.id))}`}
                        aria-label={t('exports.downloadItem', { id: item.id })}
                        className={buttonVariants({ size: 'icon-sm', variant: 'secondary' })}
                      >
                        <DownloadSimpleIcon />
                      </a>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  )
}
