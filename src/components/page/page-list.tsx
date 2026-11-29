'use client'

import { FileTextIcon, GlobeIcon, LockIcon, LockSimpleIcon, PlusIcon, StarIcon } from '@phosphor-icons/react'
import { useFormatter, useTranslations } from 'next-intl'
import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Link } from '@/components/ui/custom/link'
import { TableLayout } from '@/components/ui/custom/table-layout'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { MemberAvatar } from '@/components/workspace/logos'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { cn } from '@/lib/utils'
import { createPageAction } from '@/server/web/actions/page'
import type { PageListItem, PageTab } from '@/types/content/schema'
import type { MemberOption } from '@/types/issue/view-schema'
import { PageMenu } from './page-menu'

const PAGE_SIZE = 25
const TABS: PageTab[] = ['public', 'private', 'archived']

/** Plane's project pages: public, private and archived tabs, newest first, favorites on top. */
export function PageList({
  slug,
  projectId,
  tab,
  pages,
  members,
  userId,
  role
}: {
  slug: string
  projectId: number
  tab: PageTab
  pages: PageListItem[]
  members: MemberOption[]
  userId: number
  role: number
}) {
  const t = useTranslations('page')
  const tc = useTranslations('common')
  const format = useFormatter()
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [query, setQuery] = useState('')
  const [pageNumber, setPageNumber] = useState(1)

  const inTab = (page: PageListItem, value: PageTab) =>
    value === 'archived' ? Boolean(page.archivedAt) : !page.archivedAt && page.access === (value === 'public' ? 0 : 1)
  const counts = Object.fromEntries(TABS.map(value => [value, pages.filter(page => inTab(page, value)).length]))
  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return pages
      .filter(page => inTab(page, tab) && (!needle || (page.name || t('untitled')).toLowerCase().includes(needle)))
      .sort((a, b) => Number(b.isFavorite) - Number(a.isFavorite) || b.updatedAt.localeCompare(a.updatedAt))
  }, [pages, tab, query, t])
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const current = Math.min(pageNumber, pageCount)
  const shown = rows.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)
  const memberOf = (id: number) => members.find(member => member.id === id)

  return (
    <div className='flex flex-col gap-4 p-4 md:p-6'>
      <nav aria-label={t('tabs')} className='flex gap-1 border-b'>
        {TABS.map(value => (
          <Link
            key={value}
            href={linkto.projectPagesTab(slug, projectId, value)}
            aria-current={value === tab ? 'page' : undefined}
            className={cn(
              '-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm',
              value === tab
                ? 'border-primary font-medium text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            )}
          >
            {t(`tab.${value}`)}
            <span className='text-xs text-muted-foreground'>{counts[value]}</span>
          </Link>
        ))}
      </nav>
      <TableLayout
        search={{
          value: query,
          onChange: value => {
            setQuery(value)
            setPageNumber(1)
          },
          placeholder: t('search')
        }}
        actions={
          role >= 15 &&
          tab !== 'archived' && (
            <Button
              disabled={pending}
              onClick={() =>
                run(
                  () => createPageAction({ slug, projectId }, { name: '', access: tab === 'private' ? 1 : 0 }),
                  pageId => router.push(linkto.projectPage(slug, projectId, pageId))
                )
              }
            >
              <PlusIcon />
              {t('create')}
            </Button>
          )
        }
        pagination={{ page: current, pageCount, onPageChange: setPageNumber }}
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{tc('name')}</TableHead>
              <TableHead className='w-48'>{t('owner')}</TableHead>
              <TableHead className='w-40'>{t('updated')}</TableHead>
              <TableHead className='w-12'>
                <span className='sr-only'>{tc('more')}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map(page => {
              const owner = memberOf(page.ownedById)
              return (
                <TableRow key={page.id}>
                  <TableCell>
                    <div className='flex min-w-0 items-center gap-2'>
                      <FileTextIcon className='size-4 shrink-0 text-muted-foreground' />
                      <Link
                        href={linkto.projectPage(slug, projectId, page.id)}
                        className={cn('truncate font-medium hover:underline', !page.name && 'text-muted-foreground')}
                      >
                        {page.name || t('untitled')}
                      </Link>
                      {page.isFavorite && (
                        <StarIcon weight='fill' aria-label={t('favorited')} className='shrink-0 text-amber-500' />
                      )}
                      {page.isLocked && (
                        <LockSimpleIcon aria-label={t('locked')} className='shrink-0 text-muted-foreground' />
                      )}
                      {page.access === 1 ? (
                        <LockIcon aria-label={t('tab.private')} className='shrink-0 text-muted-foreground' />
                      ) : (
                        <GlobeIcon aria-label={t('tab.public')} className='shrink-0 text-muted-foreground' />
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <span className='flex items-center gap-1.5 text-sm'>
                      <MemberAvatar name={owner?.name ?? '?'} image={owner?.image} />
                      <span className='truncate'>{owner?.name ?? t('formerMember')}</span>
                    </span>
                  </TableCell>
                  <TableCell className='text-sm text-muted-foreground'>
                    {format.dateTime(new Date(page.updatedAt), { dateStyle: 'medium' })}
                  </TableCell>
                  <TableCell>
                    <PageMenu slug={slug} projectId={projectId} page={page} userId={userId} role={role} />
                  </TableCell>
                </TableRow>
              )
            })}
            {shown.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className='py-10 text-center text-sm text-muted-foreground'>
                  {query ? tc('noResults') : t(`empty.${tab}`)}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableLayout>
    </div>
  )
}
