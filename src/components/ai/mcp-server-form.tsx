'use client'

import { ArrowsClockwiseIcon, PlusIcon, XIcon } from '@phosphor-icons/react'
import { useFormatter, useTranslations } from 'next-intl'
import { useState, type FormEvent, type ReactNode } from 'react'
import { toast } from 'sonner'
import { SaveButton, TextField } from '@/components/admin/admin-fields'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { SelectField } from '@/components/ui/custom/select-field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { mcpPresets } from '@/data/mcp-presets'
import { useServerAction } from '@/hooks/use-server-action'
import {
  AI_MCP_TRANSPORTS,
  type AiMcpField,
  type AiMcpHeaderView,
  type AiMcpPresetId,
  type AiMcpServerFormValues,
  type AiMcpServerView,
  type AiMcpTool,
  type AiMcpTransport
} from '@/types/ai/schema'
import type { ActionResult } from '@/types/common/schema'

const newField = (): AiMcpField => ({ key: '', label: '', type: 'secret', required: true, description: '' })

/**
 * One MCP server: connection (URL and headers with `{{field}}` placeholders), the fields admins and members fill
 * in, the values at the place it belongs to (`values`), and its tool list. Used in the admin console and in
 * workspace, project and user settings; `onSave` and `loadTools` call the place's actions.
 */
export function McpServerForm({
  server,
  presetId = null,
  onSave,
  onSaved,
  loadTools,
  onToolsLoaded,
  back,
  values,
  httpsOnly = false
}: {
  server: AiMcpServerView | null
  /** For a new server: the preset to fill the form from. */
  presetId?: AiMcpPresetId | null
  onSave: (input: AiMcpServerFormValues) => Promise<ActionResult<number>>
  onSaved: (id: number) => void
  loadTools: (serverId: number, testValues: Record<string, string>) => Promise<ActionResult<AiMcpTool[]>>
  onToolsLoaded: () => void
  /** The button back to the list. */
  back: ReactNode
  /** Where the server's field values are filled in, once it is saved. */
  values?: ReactNode
  /** Outside the admin console only https URLs are accepted. */
  httpsOnly?: boolean
}) {
  const t = useTranslations('ai.mcp')
  const { pending, run } = useServerAction()
  const preset = server ? null : (mcpPresets.find(item => item.id === presetId) ?? null)
  const [name, setName] = useState(server?.name ?? preset?.name ?? '')
  const [description, setDescription] = useState(server?.description ?? (preset ? t(`presets.${preset.id}`) : ''))
  const [transport, setTransport] = useState<AiMcpTransport>(server?.transport ?? preset?.transport ?? 'http')
  const [url, setUrl] = useState(server?.url ?? preset?.url ?? '')
  const [headers, setHeaders] = useState<AiMcpHeaderView[]>(
    server?.headers ?? preset?.headers.map(header => ({ ...header, isSet: false })) ?? []
  )
  // A preset's field labels are filled in the admin's language.
  const [fields, setFields] = useState<AiMcpField[]>(
    server?.fields ??
      preset?.fields.map(({ text, ...field }) => ({
        ...field,
        label: t(`presets.fields.${text}.label`),
        description: t(`presets.fields.${text}.description`)
      })) ??
      []
  )
  const [isActive, setIsActive] = useState(server?.isActive ?? true)

  function save(event: FormEvent) {
    event.preventDefault()
    run(
      () =>
        onSave({
          name: name.trim(),
          description: description.trim(),
          transport,
          url: url.trim(),
          connectionRevision: server?.connectionRevision,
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
        onSaved(id)
      }
    )
  }

  const setField = (index: number, patch: Partial<AiMcpField>) =>
    setFields(current => current.map((item, i) => (i === index ? { ...item, ...patch } : item)))

  return (
    <div className='space-y-10'>
      <form className='space-y-8' onSubmit={save}>
        {preset && (
          <p className='text-sm text-muted-foreground'>
            {t('presets.applied', { name: preset.name })}{' '}
            <a href={preset.docsUrl} target='_blank' rel='noreferrer' className='text-primary hover:underline'>
              {t('presets.docs', { name: preset.name })}
            </a>
          </p>
        )}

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
            hint={httpsOnly ? `${t('urlHint')} ${t('httpsOnly')}` : t('urlHint')}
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
              onClick={() => setHeaders(current => [...current, { name: '', value: '', isSet: false }])}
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
                type={header.isSet ? 'password' : 'text'}
                autoComplete='off'
                className='flex-1 font-mono text-xs'
                value={header.value}
                placeholder={header.isSet ? t('headerValueStored') : 'Bearer {{api_key}}'}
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

        {server && (url.trim() !== server.url || transport !== server.transport) && (
          <p className='text-sm text-muted-foreground'>{t('destinationChanged')}</p>
        )}
        <div className='flex flex-wrap gap-2'>
          <SaveButton pending={pending} disabled={!name.trim() || !url.trim()} />
          {back}
        </div>
      </form>

      {server && values}
      {server && <McpTools server={server} loadTools={loadTools} onLoaded={onToolsLoaded} />}
    </div>
  )
}

/** The server's tools from its last listing, and a button to list them again with optional test values. */
function McpTools({
  server,
  loadTools,
  onLoaded
}: {
  server: AiMcpServerView
  loadTools: (serverId: number, testValues: Record<string, string>) => Promise<ActionResult<AiMcpTool[]>>
  onLoaded: () => void
}) {
  const t = useTranslations('ai.mcp')
  const format = useFormatter()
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
              () => loadTools(server.id, test),
              tools => {
                toast.success(t('toolsLoaded', { count: tools.length }))
                onLoaded()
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
