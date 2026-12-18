'use client'

import { ArrowDownIcon, ArrowUpIcon, PencilSimpleIcon, PlusIcon, TrashIcon, XIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useState, useTransition, type FormEvent } from 'react'
import { toast } from 'sonner'
import { SaveButton, TextField } from '@/components/admin/admin-fields'
import { McpValuesEditor } from '@/components/ai/mcp-values-editor'
import { OptionPicker } from '@/components/issue/pickers'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { ConfirmDialog } from '@/components/ui/custom/confirm-dialog'
import { Link } from '@/components/ui/custom/link'
import { TableLayout } from '@/components/ui/custom/table-layout'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { getErrorMessage } from '@/data/i18n/config'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { deleteAiAgentAction, saveAiAgentAction } from '@/server/web/actions/ai'
import {
  AI_PROVIDER_LABELS,
  type AiAgentMcpTools,
  type AiAgentModelOption,
  type AiAgentView,
  type AiFunctionView,
  type AiMcpServerView,
  type AiMcpValueEditor,
  type AiSkillView
} from '@/types/ai/schema'

const modelName = (model: AiAgentModelOption) => model.label || model.modelId

/** Agents page: each agent with its models and how many workspaces use it. */
export function AdminAiAgents({ agents }: { agents: AiAgentView[] }) {
  const t = useTranslations('ai.agents')
  const tc = useTranslations('common')
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [removing, setRemoving] = useState<AiAgentView | null>(null)
  const [search, setSearch] = useState('')
  const rows = agents.filter(item => item.name.toLowerCase().includes(search.trim().toLowerCase()))

  return (
    <>
      <TableLayout
        search={{ value: search, onChange: setSearch, placeholder: t('search') }}
        actions={
          <Button nativeButton={false} render={<Link href={linkto.adminAiAgent('new')} />}>
            <PlusIcon />
            {t('add')}
          </Button>
        }
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('name')}</TableHead>
              <TableHead>{t('models')}</TableHead>
              <TableHead className='w-28 text-right'>{t('workspaces')}</TableHead>
              <TableHead className='w-28'>{t('status')}</TableHead>
              <TableHead className='w-24'>
                <span className='sr-only'>{tc('more')}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length ? (
              rows.map(agent => (
                <TableRow key={agent.id}>
                  <TableCell className='max-w-72'>
                    <Link href={linkto.adminAiAgent(agent.id)} className='font-medium hover:underline'>
                      {agent.name}
                    </Link>
                    {agent.description && <p className='truncate text-xs text-muted-foreground'>{agent.description}</p>}
                  </TableCell>
                  <TableCell>
                    <div className='flex flex-wrap gap-1'>
                      {agent.models.length ? (
                        agent.models.map(model => (
                          <Badge key={model.id} variant='outline' title={model.providerName}>
                            {modelName(model)}
                          </Badge>
                        ))
                      ) : (
                        <span className='text-xs text-muted-foreground'>{t('noModels')}</span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className='text-right tabular-nums'>{agent.workspaceCount}</TableCell>
                  <TableCell>
                    <Badge variant={agent.isActive ? 'secondary' : 'outline'}>
                      {agent.isActive ? t('active') : t('inactive')}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className='flex justify-end gap-1'>
                      <Button
                        size='icon-sm'
                        variant='secondary'
                        aria-label={tc('edit')}
                        nativeButton={false}
                        render={<Link href={linkto.adminAiAgent(agent.id)} />}
                      >
                        <PencilSimpleIcon />
                      </Button>
                      <Button
                        size='icon-sm'
                        variant='destructive'
                        aria-label={tc('delete')}
                        onClick={() => setRemoving(agent)}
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
            () => deleteAiAgentAction(removing.id),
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

/** One agent: name, prompt, sampling settings and the models a member may pick from, in order. */
export function AdminAiAgentForm({
  agent,
  modelOptions,
  skills,
  mcpServers,
  functions
}: {
  agent: AiAgentView | null
  modelOptions: AiAgentModelOption[]
  skills: Pick<AiSkillView, 'id' | 'name' | 'description'>[]
  mcpServers: Pick<AiMcpServerView, 'id' | 'name' | 'tools'>[]
  functions: AiFunctionView[]
}) {
  const t = useTranslations('ai.agents')
  const tc = useTranslations('common')
  const te = useTranslations('errors')
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [saveError, setSaveError] = useState<string | null>(null)
  const [name, setName] = useState(agent?.name ?? '')
  const [description, setDescription] = useState(agent?.description ?? '')
  const [systemPrompt, setSystemPrompt] = useState(agent?.systemPrompt ?? '')
  const [temperature, setTemperature] = useState(agent?.temperature === null || !agent ? '' : String(agent.temperature))
  const [maxOutputTokens, setMaxOutputTokens] = useState(agent?.maxOutputTokens ? String(agent.maxOutputTokens) : '')
  const [modelIds, setModelIds] = useState<number[]>(agent?.models.map(model => model.id) ?? [])
  const [skillIds, setSkillIds] = useState<number[]>(agent?.skillIds ?? [])
  const [servers, setServers] = useState<{ serverId: number; tools: AiAgentMcpTools }[]>(agent?.mcpServers ?? [])
  const [enabledFunctions, setEnabledFunctions] = useState<string[]>(agent?.functions ?? [])
  const [isActive, setIsActive] = useState(agent?.isActive ?? true)
  const [allowCustomMcp, setAllowCustomMcp] = useState(agent?.allowCustomMcp ?? false)
  const [imageModelId, setImageModelId] = useState(agent?.imageModelId ?? null)
  const byId = new Map(modelOptions.map(model => [model.id, model]))
  const temperatureValue = temperature === '' ? null : Number(temperature)
  const temperatureValid =
    temperatureValue === null || (Number.isFinite(temperatureValue) && temperatureValue >= 0 && temperatureValue <= 2)

  function save(event: FormEvent) {
    event.preventDefault()
    setSaveError(null)
    startTransition(async () => {
      const result = await saveAiAgentAction(agent?.id ?? null, {
        name: name.trim(),
        description: description.trim(),
        systemPrompt,
        temperature: temperatureValue,
        maxOutputTokens: maxOutputTokens ? Number(maxOutputTokens) : null,
        imageModelId,
        modelIds,
        skillIds,
        mcpServers: servers,
        functions: enabledFunctions,
        allowCustomMcp,
        isActive
      }).catch(() => null)
      if (!result) {
        setSaveError(t('saveUnconfirmed'))
        return
      }
      if (!result.ok) {
        setSaveError(getErrorMessage(te, result.error))
        return
      }
      toast.success(t('saved'))
      if (!agent) router.replace(linkto.adminAiAgent(result.data))
    })
  }

  const move = (index: number, by: number) =>
    setModelIds(current => {
      const next = [...current]
      const [item] = next.splice(index, 1)
      next.splice(index + by, 0, item)
      return next
    })

  return (
    <form className='space-y-8' onSubmit={save}>
      <fieldset disabled={pending} className='grid gap-4 md:grid-cols-2'>
        <TextField label={t('name')} value={name} onChange={setName} placeholder={t('namePlaceholder')} required />
        <TextField
          label={t('descriptionLabel')}
          hint={t('descriptionHint')}
          value={description}
          onChange={setDescription}
        />
      </fieldset>

      <fieldset disabled={pending} className='space-y-1.5'>
        <Label htmlFor='agent-prompt'>{t('systemPrompt')}</Label>
        <Textarea
          id='agent-prompt'
          rows={10}
          className='font-mono text-xs'
          value={systemPrompt}
          onChange={event => setSystemPrompt(event.target.value)}
        />
        <p className='text-xs text-muted-foreground'>{t('systemPromptHint')}</p>
      </fieldset>

      <fieldset disabled={pending} className='grid gap-4 md:grid-cols-2'>
        <div className='space-y-1.5'>
          <Label htmlFor='agent-temperature'>{t('temperature')}</Label>
          <Input
            id='agent-temperature'
            inputMode='decimal'
            placeholder={t('providerDefault')}
            aria-invalid={!temperatureValid}
            value={temperature}
            onChange={event => setTemperature(event.target.value.replace(/[^\d.]/g, ''))}
          />
          <p className='text-xs text-muted-foreground'>{t('temperatureHint')}</p>
        </div>
        <div className='space-y-1.5'>
          <Label htmlFor='agent-max-tokens'>{t('maxOutputTokens')}</Label>
          <Input
            id='agent-max-tokens'
            inputMode='numeric'
            placeholder={t('providerDefault')}
            value={maxOutputTokens}
            onChange={event => setMaxOutputTokens(event.target.value.replace(/\D/g, ''))}
          />
        </div>
        <div className='space-y-1.5 sm:col-span-2'>
          <Label>{t('imageModel')}</Label>
          <OptionPicker
            appearance='input'
            label={t('imageModel')}
            searchPlaceholder={t('searchModels')}
            matching='contains'
            selected={[imageModelId === null ? '' : String(imageModelId)]}
            items={[
              { value: '', label: t('noImageModel') },
              ...modelOptions.map(model => ({
                value: String(model.id),
                label: `${modelName(model)} · ${model.providerName}`,
                keywords: [model.modelId]
              }))
            ]}
            onChange={([value = '']) => setImageModelId(value ? Number(value) : null)}
            trigger={
              <span className='truncate'>
                {imageModelId === null
                  ? t('noImageModel')
                  : (() => {
                      const model = byId.get(imageModelId)
                      return model ? `${modelName(model)} · ${model.providerName}` : t('noImageModel')
                    })()}
              </span>
            }
            contentClassName='w-96'
          />
          <p className='text-xs text-muted-foreground'>{t('imageModelHint')}</p>
        </div>
      </fieldset>

      <fieldset disabled={pending} className='space-y-3'>
        <div className='flex flex-wrap items-end justify-between gap-2'>
          <div>
            <p className='text-sm font-medium'>{t('models')}</p>
            <p className='text-xs text-muted-foreground'>{t('modelsHint')}</p>
          </div>
          <OptionPicker
            appearance='input'
            multiple
            label={t('chooseModels')}
            searchPlaceholder={t('searchModels')}
            selected={modelIds.map(String)}
            items={modelOptions.map(model => ({
              value: String(model.id),
              label: `${modelName(model)} · ${model.providerName}`,
              keywords: [model.modelId, AI_PROVIDER_LABELS[model.providerType]]
            }))}
            // Keep the order of models already chosen and append new ones.
            onChange={values => {
              const ids = values.map(Number)
              setModelIds(current => [
                ...current.filter(id => ids.includes(id)),
                ...ids.filter(id => !current.includes(id))
              ])
            }}
            trigger={<span>{t('chooseModels')}</span>}
            contentClassName='w-96'
          />
        </div>
        {modelIds.length ? (
          <ol className='divide-y rounded-lg border'>
            {modelIds.map((id, index) => {
              const model = byId.get(id)
              return (
                <li key={id} className='flex items-center gap-2 px-3 py-2'>
                  <span className='w-5 text-xs text-muted-foreground tabular-nums'>{index + 1}</span>
                  <span className='min-w-0 flex-1'>
                    <span className='block truncate text-sm font-medium'>{model ? modelName(model) : id}</span>
                    {model && (
                      <span className='block truncate text-xs text-muted-foreground'>
                        {model.providerName} · <span className='font-mono'>{model.modelId}</span>
                      </span>
                    )}
                  </span>
                  <Button
                    type='button'
                    size='icon-sm'
                    variant='ghost'
                    aria-label={t('moveUp')}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUpIcon />
                  </Button>
                  <Button
                    type='button'
                    size='icon-sm'
                    variant='ghost'
                    aria-label={t('moveDown')}
                    disabled={index === modelIds.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDownIcon />
                  </Button>
                  <Button
                    type='button'
                    size='icon-sm'
                    variant='destructive'
                    aria-label={t('removeModel')}
                    onClick={() => setModelIds(current => current.filter(item => item !== id))}
                  >
                    <XIcon />
                  </Button>
                </li>
              )
            })}
          </ol>
        ) : (
          <p className='rounded-lg border border-dashed py-6 text-center text-sm text-muted-foreground'>
            {modelOptions.length ? t('noModels') : t('noModelOptions')}
          </p>
        )}
      </fieldset>

      <fieldset disabled={pending} className='space-y-3'>
        <div className='flex flex-wrap items-end justify-between gap-2'>
          <div>
            <p className='text-sm font-medium'>{t('skills')}</p>
            <p className='text-xs text-muted-foreground'>{t('skillsHint')}</p>
          </div>
          <OptionPicker
            appearance='input'
            multiple
            label={t('chooseSkills')}
            searchPlaceholder={t('searchSkills')}
            selected={skillIds.map(String)}
            items={skills.map(skill => ({ value: String(skill.id), label: skill.name, keywords: [skill.description] }))}
            onChange={values => setSkillIds(values.map(Number))}
            trigger={<span>{t('chooseSkills')}</span>}
            contentClassName='w-80'
          />
        </div>
        <div className='flex flex-wrap gap-1'>
          {skillIds.length ? (
            skillIds.map(id => (
              <Badge key={id} variant='outline'>
                {skills.find(skill => skill.id === id)?.name ?? id}
              </Badge>
            ))
          ) : (
            <span className='text-xs text-muted-foreground'>{skills.length ? t('noSkills') : t('noSkillOptions')}</span>
          )}
        </div>
      </fieldset>

      <fieldset disabled={pending} className='space-y-3'>
        <div className='flex flex-wrap items-end justify-between gap-2'>
          <div>
            <p className='text-sm font-medium'>{t('functions')}</p>
            <p className='text-xs text-muted-foreground'>{t('functionsHint')}</p>
          </div>
          <label className='flex items-center gap-2 text-sm'>
            <Checkbox
              checked={functions.length > 0 && functions.every(item => enabledFunctions.includes(item.name))}
              onCheckedChange={checked => setEnabledFunctions(checked ? functions.map(item => item.name) : [])}
            />
            {t('selectAll')}
          </label>
        </div>
        <ul className='grid gap-1 rounded-lg border p-2 md:grid-cols-2'>
          {functions.map(item => (
            <li key={item.name}>
              <label className='flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted'>
                <Checkbox
                  checked={enabledFunctions.includes(item.name)}
                  onCheckedChange={checked =>
                    setEnabledFunctions(current =>
                      checked ? [...current, item.name] : current.filter(name => name !== item.name)
                    )
                  }
                />
                <span className='min-w-0 flex-1'>
                  <span className='block truncate'>{t(`functionNames.${item.name}` as never)}</span>
                  <span className='block truncate font-mono text-xs text-muted-foreground'>{item.name}</span>
                </span>
                <Badge variant={item.kind === 'write' ? 'outline' : 'secondary'}>
                  {t(item.kind === 'write' ? 'writeFunction' : 'readFunction')}
                </Badge>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>

      <fieldset disabled={pending} className='space-y-3'>
        <div className='flex flex-wrap items-end justify-between gap-2'>
          <div>
            <p className='text-sm font-medium'>{t('mcpServers')}</p>
            <p className='text-xs text-muted-foreground'>{t('mcpServersHint')}</p>
          </div>
          <OptionPicker
            appearance='input'
            multiple
            label={t('chooseMcp')}
            searchPlaceholder={t('searchMcp')}
            selected={servers.map(item => String(item.serverId))}
            items={mcpServers.map(server => ({ value: String(server.id), label: server.name }))}
            onChange={values =>
              setServers(current => {
                const ids = values.map(Number)
                return [
                  ...current.filter(item => ids.includes(item.serverId)),
                  ...ids
                    .filter(id => !current.some(item => item.serverId === id))
                    .map(serverId => ({ serverId, tools: { all: true, names: [] } }))
                ]
              })
            }
            trigger={<span>{t('chooseMcp')}</span>}
            contentClassName='w-80'
          />
        </div>
        {servers.length === 0 && (
          <p className='text-xs text-muted-foreground'>{mcpServers.length ? t('noMcp') : t('noMcpOptions')}</p>
        )}
        {servers.map(item => {
          const server = mcpServers.find(entry => entry.id === item.serverId)
          if (!server) return null
          const update = (tools: AiAgentMcpTools) =>
            setServers(current =>
              current.map(entry => (entry.serverId === item.serverId ? { ...entry, tools } : entry))
            )
          const allListed = server.tools.length > 0 && server.tools.every(tool => item.tools.names.includes(tool.name))
          return (
            <div key={item.serverId} className='space-y-3 rounded-lg border p-3'>
              <div className='flex flex-wrap items-center justify-between gap-2'>
                <p className='text-sm font-medium'>{server.name}</p>
                <label className='flex items-center gap-2 text-sm'>
                  <Switch checked={item.tools.all} onCheckedChange={all => update({ ...item.tools, all })} />
                  {t('allTools')}
                </label>
              </div>
              {!item.tools.all &&
                (server.tools.length ? (
                  <div className='space-y-1'>
                    <label className='flex items-center gap-2 px-2 text-sm font-medium'>
                      <Checkbox
                        checked={allListed}
                        onCheckedChange={checked =>
                          update({ ...item.tools, names: checked ? server.tools.map(tool => tool.name) : [] })
                        }
                      />
                      {t('selectAllTools', { count: server.tools.length })}
                    </label>
                    <ul className='max-h-64 space-y-0.5 overflow-y-auto'>
                      {server.tools.map(tool => (
                        <li key={tool.name}>
                          <label className='flex items-start gap-2 rounded px-2 py-1 text-sm hover:bg-muted'>
                            <Checkbox
                              className='mt-0.5'
                              checked={item.tools.names.includes(tool.name)}
                              onCheckedChange={checked =>
                                update({
                                  ...item.tools,
                                  names: checked
                                    ? [...item.tools.names, tool.name]
                                    : item.tools.names.filter(name => name !== tool.name)
                                })
                              }
                            />
                            <span className='min-w-0 flex-1'>
                              <span className='block font-mono text-xs'>{tool.name}</span>
                              {tool.description && (
                                <span className='block truncate text-xs text-muted-foreground'>{tool.description}</span>
                              )}
                            </span>
                            <Badge variant={tool.readOnly ? 'secondary' : 'outline'}>
                              {t(tool.readOnly ? 'readFunction' : 'needsApproval')}
                            </Badge>
                          </label>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className='text-xs text-muted-foreground'>{t('noToolList')}</p>
                ))}
            </div>
          )
        })}
      </fieldset>

      <fieldset disabled={pending} className='flex items-center justify-between gap-4 rounded-lg border px-4 py-3'>
        <div>
          <Label htmlFor='agent-custom-mcp'>{t('customMcpLabel')}</Label>
          <p className='text-xs text-muted-foreground'>{t('customMcpHint')}</p>
        </div>
        <Switch id='agent-custom-mcp' checked={allowCustomMcp} onCheckedChange={setAllowCustomMcp} />
      </fieldset>

      <fieldset disabled={pending} className='flex items-center justify-between gap-4 rounded-lg border px-4 py-3'>
        <div>
          <Label htmlFor='agent-active'>{t('activeLabel')}</Label>
          <p className='text-xs text-muted-foreground'>{t('activeHint')}</p>
        </div>
        <Switch id='agent-active' checked={isActive} onCheckedChange={setIsActive} />
      </fieldset>

      {saveError && (
        <p role='alert' className='text-sm text-destructive'>
          {saveError}
        </p>
      )}
      <div className='flex flex-wrap gap-2'>
        <SaveButton pending={pending} disabled={!name.trim() || !temperatureValid} />
        <Button variant='secondary' nativeButton={false} render={<Link href={linkto.adminAi('agents')} />}>
          {tc('back')}
        </Button>
      </div>
    </form>
  )
}

/** MCP values set for one agent: they override the server defaults for every workspace using the agent. */
export function AdminAiAgentMcpValues({ agentId, editors }: { agentId: number; editors: AiMcpValueEditor[] }) {
  const t = useTranslations('ai.agents')
  const withFields = editors.filter(editor => editor.fields.length)
  if (!withFields.length) return null
  return (
    <section className='space-y-3 border-t pt-8'>
      <div>
        <h2 className='text-sm font-medium'>{t('agentMcpValues')}</h2>
        <p className='text-xs text-muted-foreground'>{t('agentMcpValuesHint')}</p>
      </div>
      {withFields.map(editor => (
        <McpValuesEditor key={editor.serverId} editor={editor} scope='agent' agentId={agentId} />
      ))}
    </section>
  )
}
