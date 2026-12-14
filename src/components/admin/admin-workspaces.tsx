'use client'

import { PlusIcon, SparkleIcon } from '@phosphor-icons/react'
import { useFormatter, useTranslations } from 'next-intl'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { SettingRow } from '@/components/admin/admin-fields'
import { WorkspaceAgentsDialog } from '@/components/admin/ai/workspace-agents-dialog'
import { Button } from '@/components/ui/button'
import { Link } from '@/components/ui/custom/link'
import { TableLayout } from '@/components/ui/custom/table-layout'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { WorkspaceLogo } from '@/components/workspace/logos'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { updateAdminConfigurationAction } from '@/server/web/actions/instance'
import type { AdminWorkspacesPage } from '@/types/instance/schema'

/**
 * Workspaces page (upstream `apps/admin` workspace page): who may create workspaces, then every workspace on the
 * instance. The server pages and searches; search and page live in the URL.
 */
export function AdminWorkspaces({ data }: { data: AdminWorkspacesPage }) {
  const t = useTranslations('admin.workspace')
  const format = useFormatter()
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [search, setSearch] = useState(data.search)
  const typed = useRef(false)
  const [agentsFor, setAgentsFor] = useState<{ id: number; name: string } | null>(null)

  // Search after a short pause in typing, back on the first page.
  useEffect(() => {
    if (!typed.current) return
    const timer = setTimeout(() => router.replace(linkto.adminWorkspaces(search.trim())), 300)
    return () => clearTimeout(timer)
  }, [search, router])

  return (
    <div className='space-y-8'>
      <SettingRow
        title={t('restrictCreation')}
        description={t('restrictCreationHint')}
        control={
          <Switch
            aria-label={t('restrictCreation')}
            checked={data.creationDisabled}
            disabled={pending}
            onCheckedChange={checked =>
              run(
                () => updateAdminConfigurationAction({ DISABLE_WORKSPACE_CREATION: checked ? '1' : '0' }),
                () => {
                  toast.success(t('saved'))
                  router.refresh()
                }
              )
            }
          />
        }
      />

      <div className='space-y-3'>
        <div>
          <h2 className='text-sm font-medium'>{t('listTitle', { count: data.total })}</h2>
          <p className='text-xs text-muted-foreground'>{t('listHint')}</p>
        </div>
        <TableLayout
          search={{
            value: search,
            onChange: value => {
              typed.current = true
              setSearch(value)
            },
            placeholder: t('search')
          }}
          actions={
            <Button render={<Link href={linkto.adminWorkspaceCreate} />} nativeButton={false}>
              <PlusIcon />
              {t('create')}
            </Button>
          }
          pagination={{
            page: data.page,
            pageCount: data.pageCount,
            onPageChange: page => router.push(linkto.adminWorkspaces(data.search, page))
          }}
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('name')}</TableHead>
                <TableHead>{t('owner')}</TableHead>
                <TableHead className='w-24 text-right'>{t('projects')}</TableHead>
                <TableHead className='w-24 text-right'>{t('members')}</TableHead>
                <TableHead className='w-32'>{t('created')}</TableHead>
                <TableHead className='w-28'>
                  <span className='sr-only'>{t('aiAgents')}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.rows.length ? (
                data.rows.map(row => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <Link
                        href={linkto.workspace(row.slug)}
                        className='flex min-w-0 items-center gap-2 hover:underline'
                      >
                        <WorkspaceLogo name={row.name} />
                        <span className='grid min-w-0'>
                          <span className='truncate font-medium'>{row.name}</span>
                          <span className='truncate text-xs text-muted-foreground'>/{row.slug}</span>
                        </span>
                      </Link>
                    </TableCell>
                    <TableCell>
                      <span className='grid min-w-0'>
                        <span className='truncate'>{row.ownerName}</span>
                        <span className='truncate text-xs text-muted-foreground'>{row.ownerEmail}</span>
                      </span>
                    </TableCell>
                    <TableCell className='text-right tabular-nums'>{row.totalProjects}</TableCell>
                    <TableCell className='text-right tabular-nums'>{row.totalMembers}</TableCell>
                    <TableCell>{format.dateTime(new Date(row.createdAt), { dateStyle: 'medium' })}</TableCell>
                    <TableCell className='text-right'>
                      <Button
                        size='sm'
                        variant='secondary'
                        onClick={() => setAgentsFor({ id: row.id, name: row.name })}
                      >
                        <SparkleIcon />
                        {t('aiAgents')}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={6} className='py-10 text-center text-muted-foreground'>
                    {data.search ? t('noResults') : t('empty')}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableLayout>
      </div>
      {agentsFor && <WorkspaceAgentsDialog workspace={agentsFor} onClose={() => setAgentsFor(null)} />}
    </div>
  )
}
