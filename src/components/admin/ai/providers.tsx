'use client'

import { PencilSimpleIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { toast } from 'sonner'
import { SecretField, TextField } from '@/components/admin/admin-fields'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/custom/confirm-dialog'
import { Link } from '@/components/ui/custom/link'
import { SelectField } from '@/components/ui/custom/select-field'
import { TableLayout } from '@/components/ui/custom/table-layout'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { deleteAiProviderAction, saveAiProviderAction } from '@/server/web/actions/ai'
import { AI_PROVIDER_LABELS, AI_PROVIDER_TYPES, type AiProviderType, type AiProviderView } from '@/types/ai/schema'

/** Providers page: every AI provider account with its masked key and how many models it has. */
export function AdminAiProviders({ providers }: { providers: AiProviderView[] }) {
  const t = useTranslations('ai.providers')
  const tc = useTranslations('common')
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [editing, setEditing] = useState<AiProviderView | 'new' | null>(null)
  const [removing, setRemoving] = useState<AiProviderView | null>(null)
  const [search, setSearch] = useState('')
  const rows = providers.filter(item => item.name.toLowerCase().includes(search.trim().toLowerCase()))

  return (
    <>
      <TableLayout
        search={{ value: search, onChange: setSearch, placeholder: t('search') }}
        actions={
          <Button onClick={() => setEditing('new')}>
            <PlusIcon />
            {t('add')}
          </Button>
        }
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('name')}</TableHead>
              <TableHead>{t('type')}</TableHead>
              <TableHead>{t('apiKey')}</TableHead>
              <TableHead className='w-24 text-right'>{t('models')}</TableHead>
              <TableHead className='w-28'>{t('status')}</TableHead>
              <TableHead className='w-24'>
                <span className='sr-only'>{tc('more')}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length ? (
              rows.map(provider => (
                <TableRow key={provider.id}>
                  <TableCell>
                    <Link href={linkto.adminAiProvider(provider.id)} className='font-medium hover:underline'>
                      {provider.name}
                    </Link>
                    {provider.baseUrl && <p className='truncate text-xs text-muted-foreground'>{provider.baseUrl}</p>}
                  </TableCell>
                  <TableCell>{AI_PROVIDER_LABELS[provider.type]}</TableCell>
                  <TableCell className='font-mono text-xs'>{provider.apiKeyPreview || '—'}</TableCell>
                  <TableCell className='text-right tabular-nums'>{provider.modelCount}</TableCell>
                  <TableCell>
                    <Badge variant={provider.isActive ? 'secondary' : 'outline'}>
                      {provider.isActive ? t('active') : t('inactive')}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className='flex justify-end gap-1'>
                      <Button
                        size='icon-sm'
                        variant='secondary'
                        aria-label={tc('edit')}
                        onClick={() => setEditing(provider)}
                      >
                        <PencilSimpleIcon />
                      </Button>
                      <Button
                        size='icon-sm'
                        variant='destructive'
                        aria-label={tc('delete')}
                        onClick={() => setRemoving(provider)}
                      >
                        <TrashIcon />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={6} className='py-10 text-center text-muted-foreground'>
                  {search ? tc('noResults') : t('empty')}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableLayout>
      {editing && <ProviderDialog provider={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={open => !open && setRemoving(null)}
        title={t('deleteTitle', { name: removing?.name ?? '' })}
        description={t('deleteDescription')}
        confirmLabel={tc('delete')}
        pending={pending}
        onConfirm={() =>
          removing &&
          run(
            () => deleteAiProviderAction(removing.id),
            () => {
              setRemoving(null)
              toast.success(t('deleted'))
              router.refresh()
            }
          )
        }
      />
    </>
  )
}

/** Create or edit a provider. The API key is write-only: blank keeps the stored key. */
function ProviderDialog({ provider, onClose }: { provider: AiProviderView | null; onClose: () => void }) {
  const t = useTranslations('ai.providers')
  const tc = useTranslations('common')
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [name, setName] = useState(provider?.name ?? '')
  const [type, setType] = useState<AiProviderType>(provider?.type ?? 'openai')
  const [apiKey, setApiKey] = useState('')
  const [baseUrl, setBaseUrl] = useState(provider?.baseUrl ?? '')
  const [isActive, setIsActive] = useState(provider?.isActive ?? true)
  const compatible = type === 'openai_compatible'

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className='sm:max-w-lg'>
        <form
          className='space-y-4'
          onSubmit={event => {
            event.preventDefault()
            run(
              () =>
                saveAiProviderAction(provider?.id ?? null, {
                  name: name.trim(),
                  type,
                  apiKey: apiKey || undefined,
                  baseUrl: compatible ? baseUrl.trim() : '',
                  isActive
                }),
              id => {
                toast.success(t('saved'))
                onClose()
                if (provider) router.refresh()
                else router.push(linkto.adminAiProvider(id))
              }
            )
          }}
        >
          <DialogHeader>
            <DialogTitle>{provider ? t('editTitle') : t('addTitle')}</DialogTitle>
          </DialogHeader>
          <fieldset disabled={pending} className='space-y-4'>
            <TextField label={t('name')} value={name} onChange={setName} placeholder='OpenAI Production' required />
            <div className='space-y-1.5'>
              <Label htmlFor='ai-provider-type'>{t('type')}</Label>
              <SelectField
                id='ai-provider-type'
                value={type}
                disabled={Boolean(provider)}
                onValueChange={value => setType(value as AiProviderType)}
                items={AI_PROVIDER_TYPES.map(value => ({ value, label: AI_PROVIDER_LABELS[value] }))}
              />
            </div>
            {compatible && (
              <TextField
                label={t('baseUrl')}
                hint={t('baseUrlHint')}
                type='url'
                value={baseUrl}
                onChange={setBaseUrl}
                placeholder='https://api.example.com/v1'
                required
              />
            )}
            <SecretField
              label={t('apiKey')}
              hint={compatible ? t('apiKeyOptional') : undefined}
              value={apiKey}
              onChange={setApiKey}
              isSet={Boolean(provider?.hasApiKey)}
              required={!compatible}
            />
            <div className='flex items-center justify-between gap-4'>
              <Label htmlFor='ai-provider-active'>{t('activeLabel')}</Label>
              <Switch id='ai-provider-active' checked={isActive} onCheckedChange={setIsActive} />
            </div>
          </fieldset>
          <DialogFooter>
            <Button type='button' variant='secondary' onClick={onClose}>
              {tc('cancel')}
            </Button>
            <Button type='submit' disabled={pending || !name.trim()}>
              {pending ? tc('saving') : tc('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
