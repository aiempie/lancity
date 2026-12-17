'use client'

import { PencilSimpleIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { McpPresetList } from '@/components/ai/mcp-presets'
import { McpServerForm } from '@/components/ai/mcp-server-form'
import { McpValuesEditor } from '@/components/ai/mcp-values-editor'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/custom/confirm-dialog'
import { TableLayout } from '@/components/ui/custom/table-layout'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useServerAction } from '@/hooks/use-server-action'
import {
  deleteOwnedMcpServerAction,
  getOwnedMcpServersAction,
  loadOwnedMcpToolsAction,
  saveOwnedMcpServerAction
} from '@/server/web/actions/ai'
import type { AiMcpOwnedServers, AiMcpOwner, AiMcpPresetId, AiMcpServerView } from '@/types/ai/schema'
import type { ActionResult } from '@/types/common/schema'

type View = { kind: 'list' } | { kind: 'form'; serverId: number | null; presetId: AiMcpPresetId | null }

/**
 * MCP servers added in workspace, project or user settings: the list, the presets to start from and the form, like
 * the admin console's MCP page but on one screen. Agents that allow it get every tool of these servers. Renders
 * nothing when the viewer may not see this place's servers (for example a guest in the account AI tab).
 */
export function OwnedMcpServers({ owner }: { owner: AiMcpOwner }) {
  const t = useTranslations('ai.ownedMcp')
  const tm = useTranslations('ai.mcp')
  const tc = useTranslations('common')
  const { pending, run } = useServerAction()
  const [data, setData] = useState<AiMcpOwnedServers | null>(null)
  const [hidden, setHidden] = useState(false)
  const [view, setView] = useState<View>({ kind: 'list' })
  const [search, setSearch] = useState('')
  const [removing, setRemoving] = useState<AiMcpServerView | null>(null)
  const ownerKey = JSON.stringify(owner)

  const fetchData = useCallback(() => getOwnedMcpServersAction(JSON.parse(ownerKey) as AiMcpOwner), [ownerKey])
  const apply = useCallback((result: ActionResult<AiMcpOwnedServers>) => {
    if (result.ok) setData(result.data)
    else setHidden(true)
  }, [])
  const load = () => fetchData().then(apply)

  useEffect(() => {
    void fetchData().then(apply)
  }, [fetchData, apply])

  if (hidden) return null
  const heading = (
    <div className='space-y-0.5'>
      <h3 className='text-sm font-medium'>{t(`${owner.scope}Title`)}</h3>
      <p className='text-xs text-muted-foreground'>{t(`${owner.scope}Description`)}</p>
    </div>
  )
  if (!data)
    return (
      <section className='space-y-3'>
        {heading}
        <Skeleton className='h-24 w-full' />
      </section>
    )

  const canAdd = data.canEdit && data.enabled
  const slug = owner.workspaceSlug
  const projectId = owner.scope === 'project' ? owner.projectId : undefined

  if (view.kind === 'form' && canAdd) {
    const server = view.serverId === null ? null : (data.servers.find(item => item.id === view.serverId) ?? null)
    const editor = data.editors.find(item => item.serverId === view.serverId)
    return (
      <section className='space-y-6'>
        {heading}
        <McpServerForm
          key={`${view.serverId ?? 'new'}-${view.presetId ?? ''}-${server?.connectionRevision ?? ''}`}
          server={server}
          presetId={view.presetId}
          httpsOnly
          onSave={input => saveOwnedMcpServerAction(owner, view.serverId, input)}
          // Load first, so the form opens on the saved server instead of an empty one.
          onSaved={id => void load().then(() => setView({ kind: 'form', serverId: id, presetId: null }))}
          loadTools={(id, test) => loadOwnedMcpToolsAction(owner, id, test, server?.connectionRevision)}
          onToolsLoaded={() => void load()}
          back={
            <Button type='button' variant='secondary' onClick={() => setView({ kind: 'list' })}>
              {tc('back')}
            </Button>
          }
          values={
            editor && editor.fields.length > 0 ? (
              <section className='space-y-3'>
                <div>
                  <h2 className='text-sm font-medium'>{t('valuesTitle')}</h2>
                  <p className='text-xs text-muted-foreground'>{t(`${owner.scope}ValuesHint`)}</p>
                </div>
                <McpValuesEditor
                  key={JSON.stringify(editor.fields)}
                  editor={editor}
                  scope={owner.scope}
                  workspaceSlug={slug}
                  projectId={projectId}
                  title={server?.name}
                />
              </section>
            ) : null
          }
        />
      </section>
    )
  }

  const rows = data.servers.filter(item => item.name.toLowerCase().includes(search.trim().toLowerCase()))
  return (
    <section className='space-y-6'>
      {heading}
      {!data.enabled && (
        <p className='rounded-lg border border-dashed px-4 py-3 text-sm text-muted-foreground'>{t('disabled')}</p>
      )}
      {!data.canEdit && <p className='text-xs text-muted-foreground'>{t('readOnly')}</p>}
      <TableLayout
        search={{ value: search, onChange: setSearch, placeholder: tm('search') }}
        actions={
          canAdd && (
            <Button onClick={() => setView({ kind: 'form', serverId: null, presetId: null })}>
              <PlusIcon />
              {tm('add')}
            </Button>
          )
        }
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{tm('name')}</TableHead>
              <TableHead className='w-24 text-right'>{tm('tools')}</TableHead>
              <TableHead className='w-28'>{tm('status')}</TableHead>
              {data.canEdit && (
                <TableHead className='w-24'>
                  <span className='sr-only'>{tc('more')}</span>
                </TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length ? (
              rows.map(server => (
                <TableRow key={server.id}>
                  <TableCell className='max-w-xl'>
                    <p className='font-medium'>{server.name}</p>
                    <p className='truncate font-mono text-xs text-muted-foreground'>{server.url}</p>
                  </TableCell>
                  <TableCell className='text-right tabular-nums'>{server.tools.length}</TableCell>
                  <TableCell>
                    <Badge variant={server.isActive ? 'secondary' : 'outline'}>
                      {server.isActive ? tm('active') : tm('inactive')}
                    </Badge>
                  </TableCell>
                  {data.canEdit && (
                    <TableCell>
                      <div className='flex justify-end gap-1'>
                        {canAdd && (
                          <Button
                            size='icon-sm'
                            variant='secondary'
                            aria-label={tc('edit')}
                            onClick={() => setView({ kind: 'form', serverId: server.id, presetId: null })}
                          >
                            <PencilSimpleIcon />
                          </Button>
                        )}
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
                  )}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={data.canEdit ? 4 : 3} className='py-10 text-center text-muted-foreground'>
                  {search ? tc('noResults') : t('empty')}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableLayout>
      {canAdd && (
        <McpPresetList
          action={preset => (
            <Button size='sm' onClick={() => setView({ kind: 'form', serverId: null, presetId: preset.id })}>
              <PlusIcon />
              {tm('presets.use')}
            </Button>
          )}
        />
      )}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={open => !open && setRemoving(null)}
        title={tm('deleteTitle', { name: removing?.name ?? '' })}
        description={t('deleteDescription')}
        confirmLabel={tc('delete')}
        pending={pending}
        onConfirm={() =>
          removing &&
          run(
            () => deleteOwnedMcpServerAction(owner, removing.id),
            () => {
              setRemoving(null)
              toast.success(tm('deleted'))
              void load()
            }
          )
        }
      />
    </section>
  )
}
