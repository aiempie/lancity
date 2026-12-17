'use client'

import { useTranslations } from 'next-intl'
import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { SaveButton, SecretField, TextField } from '@/components/admin/admin-fields'
import { Button } from '@/components/ui/button'
import { useServerAction } from '@/hooks/use-server-action'
import { saveAiMcpValuesAction } from '@/server/web/actions/ai'
import type { AiMcpScope, AiMcpValueEditor } from '@/types/ai/schema'

/**
 * Field values of one MCP server at one level (default, agent, workspace, project or member). A blank text field clears this
 * level's value so the less specific level applies; a blank secret keeps the stored one, and "Clear" removes it.
 */
export function McpValuesEditor({
  editor,
  scope,
  agentId,
  workspaceSlug,
  projectId,
  title
}: {
  editor: AiMcpValueEditor
  scope: AiMcpScope
  agentId?: number
  workspaceSlug?: string
  projectId?: number
  /** Heading; defaults to the server name. */
  title?: string
}) {
  const t = useTranslations('ai.mcpValues')
  const { pending, run } = useServerAction()
  const initial = Object.fromEntries(
    editor.fields.map(field => [field.key, field.type === 'secret' ? '' : (editor.values[field.key]?.value ?? '')])
  )
  const [values, setValues] = useState<Record<string, string>>(initial)
  const [saved, setSaved] = useState(initial)
  const [isSet, setIsSet] = useState(
    Object.fromEntries(editor.fields.map(field => [field.key, editor.values[field.key]?.isSet ?? false]))
  )
  const dirty = editor.fields.some(field => values[field.key] !== saved[field.key])

  function store(next: Record<string, string>, onDone?: () => void) {
    run(
      () =>
        saveAiMcpValuesAction({
          serverId: editor.serverId,
          connectionRevision: editor.connectionRevision,
          scope,
          agentId,
          workspaceSlug,
          projectId,
          values: next
        }),
      () => {
        toast.success(t('saved'))
        setIsSet(current => {
          const updated = { ...current }
          for (const [key, value] of Object.entries(next)) updated[key] = Boolean(value.trim())
          return updated
        })
        onDone?.()
      }
    )
  }

  function save(event: FormEvent) {
    event.preventDefault()
    // Secrets are sent only when typed; text fields always, so clearing one takes effect.
    const next = Object.fromEntries(
      editor.fields.flatMap(field =>
        field.type === 'secret' && !values[field.key] ? [] : [[field.key, values[field.key] ?? '']]
      )
    )
    store(next, () => {
      const kept = Object.fromEntries(
        editor.fields.map(field => [field.key, field.type === 'secret' ? '' : values[field.key]])
      )
      setValues(kept)
      setSaved(kept)
    })
  }

  if (!editor.fields.length) return null
  return (
    <form className='space-y-3 rounded-lg border p-4' onSubmit={save}>
      <p className='text-sm font-medium'>{title ?? editor.serverName}</p>
      <fieldset disabled={pending} className='grid gap-4 md:grid-cols-2'>
        {editor.fields.map(field => {
          const fallback =
            !isSet[field.key] && editor.inherited[field.key]
              ? t('inherited')
              : field.required && !editor.inherited[field.key]
                ? t('required')
                : undefined
          const hint = [field.description, fallback].filter(Boolean).join(' ')
          return field.type === 'secret' ? (
            <div key={field.key} className='space-y-1'>
              <SecretField
                label={field.label}
                hint={hint || undefined}
                value={values[field.key] ?? ''}
                onChange={value => setValues(current => ({ ...current, [field.key]: value }))}
                isSet={isSet[field.key]}
              />
              {isSet[field.key] && (
                <Button type='button' size='xs' variant='destructive' onClick={() => store({ [field.key]: '' })}>
                  {t('clear')}
                </Button>
              )}
            </div>
          ) : (
            <TextField
              key={field.key}
              label={field.label}
              hint={hint || undefined}
              value={values[field.key] ?? ''}
              onChange={value => setValues(current => ({ ...current, [field.key]: value }))}
            />
          )
        })}
      </fieldset>
      <SaveButton pending={pending} disabled={!dirty} />
    </form>
  )
}
