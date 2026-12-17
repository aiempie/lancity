'use client'

import { PencilSimpleIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { toast } from 'sonner'
import { McpPresetList } from '@/components/ai/mcp-presets'
import { McpServerForm } from '@/components/ai/mcp-server-form'
import { McpValuesEditor } from '@/components/ai/mcp-values-editor'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/custom/confirm-dialog'
import { Link } from '@/components/ui/custom/link'
import { TableLayout } from '@/components/ui/custom/table-layout'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import {
  deleteAiMcpServerAction,
  loadAiMcpToolsAction,
  saveAiMcpServerAction,
  setCustomMcpEnabledAction
} from '@/server/web/actions/ai'
import type { AiMcpPresetId, AiMcpServerView, AiMcpValueEditor } from '@/types/ai/schema'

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

/** Below the servers: ready-made setups (GitHub, Slack…), each opening the new-server form filled in. */
export function AdminAiMcpPresets() {
  const t = useTranslations('ai.mcp')
  return (
    <McpPresetList
      action={preset => (
        <Button size='sm' nativeButton={false} render={<Link href={linkto.adminAiMcpServer('new', preset.id)} />}>
          <PlusIcon />
          {t('presets.use')}
        </Button>
      )}
    />
  )
}

/** `ENABLE_CUSTOM_MCP`: whether workspace admins, project admins and members may add their own MCP servers. */
export function AdminCustomMcpSwitch({ enabled }: { enabled: boolean }) {
  const t = useTranslations('ai.mcp')
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [on, setOn] = useState(enabled)
  return (
    <div className='flex items-center justify-between gap-4 rounded-lg border px-4 py-3'>
      <div>
        <Label htmlFor='mcp-custom'>{t('customLabel')}</Label>
        <p className='text-xs text-muted-foreground'>{t('customHint')}</p>
      </div>
      <Switch
        id='mcp-custom'
        checked={on}
        disabled={pending}
        onCheckedChange={next => {
          setOn(next)
          run(
            () => setCustomMcpEnabledAction(next),
            () => {
              toast.success(t('saved'))
              router.refresh()
            },
            () => setOn(!next)
          )
        }}
      />
    </div>
  )
}

/** One instance MCP server: the shared form, with its default values. */
export function AdminAiMcpServerForm({
  server,
  defaults,
  presetId = null
}: {
  server: AiMcpServerView | null
  defaults: AiMcpValueEditor | null
  /** For a new server: the preset to fill the form from. */
  presetId?: AiMcpPresetId | null
}) {
  const t = useTranslations('ai.mcp')
  const tc = useTranslations('common')
  const router = useRouter()
  return (
    <McpServerForm
      key={server?.connectionRevision}
      server={server}
      presetId={presetId}
      onSave={input => saveAiMcpServerAction(server?.id ?? null, input)}
      onSaved={id => (server ? router.refresh() : router.replace(linkto.adminAiMcpServer(id)))}
      loadTools={(id, test) => loadAiMcpToolsAction(id, test, server?.connectionRevision)}
      onToolsLoaded={() => router.refresh()}
      back={
        <Button variant='secondary' nativeButton={false} render={<Link href={linkto.adminAi('mcp')} />}>
          {tc('back')}
        </Button>
      }
      values={
        defaults && (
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
        )
      }
    />
  )
}
