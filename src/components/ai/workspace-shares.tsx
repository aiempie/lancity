'use client'

import { ArrowSquareOutIcon, FileTextIcon, LinkBreakIcon } from '@phosphor-icons/react'
import { useFormatter, useTranslations } from 'next-intl'
import { useState } from 'react'
import { toast } from 'sonner'
import { KIND_ICONS } from '@/components/ai/chat/chat-documents'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Link } from '@/components/ui/custom/link'
import { TableLayout } from '@/components/ui/custom/table-layout'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { revokeAiDocumentShareAction } from '@/server/web/actions/ai'
import type { AiWorkspaceShare } from '@/types/ai/schema'

const PAGE_SIZE = 20

/** Workspace settings, shared documents: every link to a chat document in the workspace, which an admin can revoke. */
export function WorkspaceShares({ slug, shares }: { slug: string; shares: AiWorkspaceShare[] }) {
  const t = useTranslations('ai.shares')
  const tc = useTranslations('common')
  const td = useTranslations('ai.chat.documents')
  const format = useFormatter()
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [revoking, setRevoking] = useState<AiWorkspaceShare | null>(null)
  const query = search.trim().toLowerCase()
  const rows = shares.filter(
    share => share.title.toLowerCase().includes(query) || share.sharedBy.toLowerCase().includes(query)
  )
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const current = Math.min(page, pageCount)
  const shown = rows.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)
  const date = (value: string) => format.dateTime(new Date(value), { dateStyle: 'medium' })

  return (
    <div className='space-y-6'>
      <div className='space-y-1'>
        <h2 className='text-lg font-semibold'>{t('title')}</h2>
        <p className='text-sm text-muted-foreground'>{t('description')}</p>
      </div>
      <TableLayout
        search={{
          value: search,
          onChange: value => {
            setSearch(value)
            setPage(1)
          },
          placeholder: t('search')
        }}
        pagination={{ page: current, pageCount, onPageChange: setPage }}
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('document')}</TableHead>
              <TableHead>{t('audience')}</TableHead>
              <TableHead>{t('sharedBy')}</TableHead>
              <TableHead>{t('expires')}</TableHead>
              <TableHead className='w-20'>
                <span className='sr-only'>{tc('more')}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.length ? (
              shown.map(share => {
                const KindIcon = KIND_ICONS[share.kind] ?? FileTextIcon
                return (
                  <TableRow key={share.id}>
                    <TableCell className='max-w-56'>
                      <span className='flex min-w-0 items-center gap-2'>
                        <KindIcon className='size-4 shrink-0 text-muted-foreground' />
                        <span className='truncate font-medium'>{share.title}</span>
                      </span>
                    </TableCell>
                    <TableCell>
                      <Badge variant={share.audience === 'public' ? 'default' : 'secondary'}>
                        {td(`audiences.${share.audience}`)}
                      </Badge>
                      {share.projectName && (
                        <span className='ml-1.5 text-xs text-muted-foreground'>{share.projectName}</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <p>{share.sharedBy}</p>
                      <p className='text-xs whitespace-nowrap text-muted-foreground'>
                        {t('updatedOn', { date: new Date(share.updatedAt) })}
                      </p>
                    </TableCell>
                    <TableCell className='whitespace-nowrap'>
                      {share.expired ? (
                        <Badge variant='outline'>{t('expired')}</Badge>
                      ) : share.expiresAt ? (
                        date(share.expiresAt)
                      ) : (
                        <span className='text-muted-foreground'>{t('never')}</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className='flex justify-end gap-1'>
                        <Button
                          size='icon-sm'
                          variant='ghost'
                          aria-label={t('open')}
                          title={t('open')}
                          nativeButton={false}
                          render={<Link href={linkto.sharedDocument(share.token)} target='_blank' rel='noreferrer' />}
                        >
                          <ArrowSquareOutIcon />
                        </Button>
                        <Button
                          size='icon-sm'
                          variant='destructive'
                          aria-label={t('revoke')}
                          title={t('revoke')}
                          onClick={() => setRevoking(share)}
                        >
                          <LinkBreakIcon />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })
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
      <Dialog open={revoking !== null} onOpenChange={open => !open && setRevoking(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('revokeTitle', { title: revoking?.title ?? '' })}</DialogTitle>
            <DialogDescription>{t('revokeDescription')}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant='secondary' onClick={() => setRevoking(null)}>
              {tc('cancel')}
            </Button>
            <Button
              variant='destructive'
              disabled={pending}
              onClick={() =>
                revoking &&
                run(
                  () => revokeAiDocumentShareAction(slug, revoking.id),
                  () => {
                    setRevoking(null)
                    toast.success(t('revoked'))
                    router.refresh()
                  }
                )
              }
            >
              {t('revoke')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
