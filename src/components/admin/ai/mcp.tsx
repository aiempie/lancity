'use client'

import { ArrowsClockwiseIcon, PencilSimpleIcon, PlusIcon, TrashIcon, XIcon } from '@phosphor-icons/react'
import { useFormatter, useTranslations } from 'next-intl'
import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { SaveButton, TextField } from '@/components/admin/admin-fields'
import { McpValuesEditor } from '@/components/ai/mcp-values-editor'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/custom/confirm-dialog'
import { Link } from '@/components/ui/custom/link'
import { SelectField } from '@/components/ui/custom/select-field'
import { TableLayout } from '@/components/ui/custom/table-layout'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { deleteAiMcpServerAction, loadAiMcpToolsAction, saveAiMcpServerAction } from '@/server/web/actions/ai'
import {
  AI_MCP_TRANSPORTS,
  type AiMcpField,
  type AiMcpHeader,
  type AiMcpServerView,
  type AiMcpTransport,
  type AiMcpValueEditor
} from '@/types/ai/schema'

/** MCP servers page: remote MCP servers agents can use. */
export function AdminAiMcpServers({ servers }: { servers: AiMcpServerView[] }) {
  const t = useTranslations('ai.mcp')
  const tc = useTranslations('common')
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [removing, setRemoving] = useState<AiMcpServerView | null>(null)
  const [search, setSearch] = useState('')
  const rows = servers.filter(item => item.name.toLowerCase().includes(search.trim().toLowerCase()))

  return (
    <>
      <TableLayout
        search={{ value: search, onChange: setSearch, placeholder: t('search') }}
        actions={
          <Button nativeButton={false} render={<Link href={linkto.adminAiMcpServer('new')} />}>
            <PlusIcon />
            {t('add')}
          </Button>
        }
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('name')}</TableHead>
              <TableHead className='w-24 text-right'>{t('tools')}</TableHead>
              <TableHead className='w-24 text-right'>{t('agents')}</TableHead>
              <TableHead className='w-28'>{t('status')}</TableHead>
              <TableHead className='w-24'>
                <span className='sr-only'>{tc('more')}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length ? (
              rows.map(server => (
                <TableRow key={server.id}>
                  <TableCell className='max-w-xl'>
                    <Link href={linkto.adminAiMcpServer(server.id)} className='font-medium hover:underline'>
                      {server.name}
                    </Link>
                    <p className='truncate font-mono text-xs text-muted-foreground'>{server.url}</p>
                  </TableCell>
                  <TableCell className='text-right tabular-nums'>{server.tools.length}</TableCell>
                  <TableCell className='text-right tabular-nums'>{server.agentCount}</TableCell>
                  <TableCell>
                    <Badge variant={server.isActive ? 'secondary' : 'outline'}>
                      {server.isActive ? t('active') : t('inactive')}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className='flex justify-end gap-1'>
                      <Button
                        size='icon-sm'
                        variant='secondary'
                        aria-label={tc('edit')}
                        nativeButton={false}
                        render={<Link href={linkto.adminAiMcpServer(server.id)} />}
                      >
                        <PencilSimpleIcon />
                      </Button>
                      <Button
                        size='icon-sm'
                        variant='destructive'
                        aria-label={tc('delete')}
                        onClick={() => setRemoving(server)}
                      >
                        <TrashIcon />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={5} className='py-10 text-center text-muted-foreground'>
                  {search ? tc('noResults') : t('empty')}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableLayout>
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
            () => deleteAiMcpServerAction(removing.id),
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

const newField = (): AiMcpField => ({ key: '', label: '', type: 'secret', required: true, description: '' })

/**
 * One MCP server: connection (URL and headers with `{{field}}` placeholders), the fields admins and members fill
 * in, default values, and the tool list used to choose tools per agent.
 */
export function AdminAiMcpServerForm({
  server,
  defaults
}: {
  server: AiMcpServerView | null
  defaults: AiMcpValueEditor | null
}) {
  const t = useTranslations('ai.mcp')
  const tc = useTranslations('common')
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [name, setName] = useState(server?.name ?? '')
  const [description, setDescription] = useState(server?.description ?? '')
  const [transport, setTransport] = useState<AiMcpTransport>(server?.transport ?? 'http')
  const [url, setUrl] = useState(server?.url ?? '')
  const [headers, setHeaders] = useState<AiMcpHeader[]>(server?.headers ?? [])
  const [fields, setFields] = useState<AiMcpField[]>(server?.fields ?? [])
  const [isActive, setIsActive] = useState(server?.isActive ?? true)

  function save(event: FormEvent) {
    event.preventDefault()
    run(
      () =>
        saveAiMcpServerAction(server?.id ?? null, {
          name: name.trim(),
          description: description.trim(),
          transport,
          url: url.trim(),
          headers: headers
            .filter(header => header.name.trim())
            .map(header => ({ name: header.name.trim(), value: header.value })),
          fields: fields.map(field => ({
            ...field,
            key: field.key.trim(),
            label: field.label.trim(),
            description: field.description.trim()
          })),
          isActive
        }),
      id => {
        toast.success(t('saved'))
        if (server) router.refresh()
        else router.replace(linkto.adminAiMcpServer(id))
      }
    )
  }

  const setField = (index: number, patch: Partial<AiMcpField>) =>
    setFields(current => current.map((item, i) => (i === index ? { ...item, ...patch } : item)))

  return (
    <div className='space-y-10'>
      <form className='space-y-8' onSubmit={save}>
        <fieldset disabled={pending} className='grid gap-4 md:grid-cols-2'>
          <TextField label={t('name')} value={name} onChange={setName} placeholder='Jira' required />
          <TextField label={t('descriptionLabel')} value={description} onChange={setDescription} />
          <div className='space-y-1.5'>
            <Label htmlFor='mcp-transport'>{t('transport')}</Label>
            <SelectField
              id='mcp-transport'
              value={transport}
              onValueChange={value => setTransport(value as AiMcpTransport)}
              items={AI_MCP_TRANSPORTS.map(value => ({ value, label: t(`transports.${value}`) }))}
            />
          </div>
          <TextField
            label={t('url')}
            hint={t('urlHint')}
            value={url}
            onChange={setUrl}
            placeholder='https://{{site}}.example.com/mcp'
            required
          />
        </fieldset>

        <fieldset disabled={pending} className='space-y-3'>
          <div className='flex items-center justify-between gap-2'>
            <div>
              <p className='text-sm font-medium'>{t('fields')}</p>
              <p className='text-xs text-muted-foreground'>{t('fieldsHint')}</p>
            </div>
            <Button
              type='button'
              size='sm'
              variant='secondary'
              onClick={() => setFields(current => [...current, newField()])}
            >
              <PlusIcon />
              {t('addField')}
            </Button>
          </div>
          {fields.map((field, index) => (
            <div
              key={index}
              className='grid gap-3 rounded-lg border p-3 md:grid-cols-[10rem_1fr_8rem_auto_auto] md:items-end'
            >
              <div className='space-y-1.5'>
                <Label className='text-xs'>{t('fieldKey')}</Label>
                <Input
                  value={field.key}
                  placeholder='api_key'
                  aria-label={t('fieldKey')}
                  onChange={event =>
                    setField(index, { key: event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') })
                  }
                />
              </div>
              <div className='space-y-1.5'>
                <Label className='text-xs'>{t('fieldLabel')}</Label>
                <Input
                  value={field.label}
                  placeholder='API key'
                  aria-label={t('fieldLabel')}
                  onChange={event => setField(index, { label: event.target.value })}
                />
              </div>
              <div className='space-y-1.5'>
                <Label className='text-xs'>{t('fieldType')}</Label>
                {/* Wrapped so the select's hidden input does not add to the column's height. */}
                <div>
                  <SelectField
                    aria-label={t('fieldType')}
                    value={field.type}
                    onValueChange={value => setField(index, { type: value as AiMcpField['type'] })}
                    items={[
                      { value: 'secret', label: t('fieldTypes.secret') },
                      { value: 'text', label: t('fieldTypes.text') }
                    ]}
                  />
                </div>
              </div>
              <label className='flex h-8 items-center gap-2 text-sm'>
                <Switch checked={field.required} onCheckedChange={required => setField(index, { required })} />
                {t('fieldRequired')}
              </label>
              <Button
                type='button'
                size='icon-sm'
                variant='destructive'
                aria-label={t('removeField')}
                onClick={() => setFields(current => current.filter((_, i) => i !== index))}
              >
                <XIcon />
              </Button>
              <div className='md:col-span-5'>
                <Input
                  value={field.description}
                  placeholder={t('fieldDescription')}
                  aria-label={t('fieldDescription')}
                  onChange={event => setField(index, { description: event.target.value })}
                />
              </div>
            </div>
          ))}
        </fieldset>

        <fieldset disabled={pending} className='space-y-3'>
          <div className='flex items-center justify-between gap-2'>
            <div>
              <p className='text-sm font-medium'>{t('headers')}</p>
              <p className='text-xs text-muted-foreground'>{t('headersHint')}</p>
            </div>
            <Button
              type='button'
              size='sm'
              variant='secondary'
              onClick={() => setHeaders(current => [...current, { name: '', value: '' }])}
            >
              <PlusIcon />
              {t('addHeader')}
            </Button>
          </div>
          {headers.map((header, index) => (
            <div key={index} className='flex items-center gap-2'>
              <Input
                className='w-56'
                value={header.name}
                placeholder='Authorization'
                aria-label={t('headerName')}
                onChange={event =>
                  setHeaders(current =>
                    current.map((item, i) => (i === index ? { ...item, name: event.target.value } : item))
                  )
                }
              />
              <Input
                className='flex-1 font-mono text-xs'
                value={header.value}
                placeholder='Bearer {{api_key}}'
                aria-label={t('headerValue')}
                onChange={event =>
                  setHeaders(current =>
                    current.map((item, i) => (i === index ? { ...item, value: event.target.value } : item))
                  )
                }
              />
              <Button
                type='button'
                size='icon-sm'
                variant='destructive'
                aria-label={t('removeHeader')}
                onClick={() => setHeaders(current => current.filter((_, i) => i !== index))}
              >
                <XIcon />
              </Button>
            </div>
          ))}
        </fieldset>

        <fieldset disabled={pending} className='flex items-center justify-between gap-4 rounded-lg border px-4 py-3'>
          <Label htmlFor='mcp-active'>{t('activeLabel')}</Label>
          <Switch id='mcp-active' checked={isActive} onCheckedChange={setIsActive} />
        </fieldset>

        <div className='flex flex-wrap gap-2'>
          <SaveButton pending={pending} disabled={!name.trim() || !url.trim()} />
          <Button variant='secondary' nativeButton={false} render={<Link href={linkto.adminAi('mcp')} />}>
            {tc('back')}
          </Button>
        </div>
      </form>

      {server && defaults && (
        <section className='space-y-3'>
          <div>
            <h2 className='text-sm font-medium'>{t('defaults')}</h2>
            <p className='text-xs text-muted-foreground'>{t('defaultsHint')}</p>
          </div>
          {defaults.fields.length ? (
            <McpValuesEditor
              key={JSON.stringify(defaults.fields)}
              editor={defaults}
              scope='default'
              title={t('defaultsTitle')}
            />
          ) : (
            <p className='text-xs text-muted-foreground'>{t('noFields')}</p>
          )}
        </section>
      )}
      {server && <McpTools server={server} />}
    </div>
  )
}

/** The server's tools from its last listing, and a button to list them again with optional test values. */
function McpTools({ server }: { server: AiMcpServerView }) {
  const t = useTranslations('ai.mcp')
  const format = useFormatter()
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [test, setTest] = useState<Record<string, string>>({})

  return (
    <section className='space-y-3'>
      <div className='flex flex-wrap items-end justify-between gap-2'>
        <div>
          <h2 className='text-sm font-medium'>{t('toolList')}</h2>
          <p className='text-xs text-muted-foreground'>
            {server.toolsFetchedAt
              ? t('toolsFetchedAt', {
                  date: format.dateTime(new Date(server.toolsFetchedAt), { dateStyle: 'medium', timeStyle: 'short' })
                })
              : t('toolsNever')}
          </p>
        </div>
        <Button
          variant='secondary'
          disabled={pending}
          onClick={() =>
            run(
              () => loadAiMcpToolsAction(server.id, test),
              tools => {
                toast.success(t('toolsLoaded', { count: tools.length }))
                router.refresh()
              }
            )
          }
        >
          <ArrowsClockwiseIcon />
          {pending ? t('loadingTools') : t('loadTools')}
        </Button>
      </div>
      {server.fields.length > 0 && (
        <details className='rounded-lg border px-4 py-2 text-sm'>
          <summary className='cursor-pointer text-muted-foreground'>{t('testValues')}</summary>
          <div className='grid gap-3 py-3 md:grid-cols-2'>
            {server.fields.map(field => (
              <TextField
                key={field.key}
                label={field.label}
                type={field.type === 'secret' ? 'password' : 'text'}
                autoComplete={field.type === 'secret' ? 'new-password' : 'off'}
                value={test[field.key] ?? ''}
                onChange={value => setTest(current => ({ ...current, [field.key]: value }))}
              />
            ))}
          </div>
          <p className='pb-2 text-xs text-muted-foreground'>{t('testValuesHint')}</p>
        </details>
      )}
      <div className='overflow-x-auto rounded-lg border'>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className='w-64'>{t('tool')}</TableHead>
              <TableHead>{t('toolDescription')}</TableHead>
              <TableHead className='w-36'>{t('approval')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {server.tools.length ? (
              server.tools.map(tool => (
                <TableRow key={tool.name}>
                  <TableCell className='font-mono text-xs'>{tool.name}</TableCell>
                  <TableCell className='text-xs text-muted-foreground'>{tool.description}</TableCell>
                  <TableCell>
                    <Badge variant={tool.readOnly ? 'secondary' : 'outline'}>
                      {tool.readOnly ? t('readOnly') : t('needsApproval')}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={3} className='py-8 text-center text-muted-foreground'>
                  {t('noTools')}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </section>
  )
}
