'use client'

import { CaretLeftIcon, CaretRightIcon, MagnifyingGlassIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { TablePaginationProps } from '@/types/common/schema'

/**
 * Frame of every data table with search or pagination: search box and actions on top, the table, then the page
 * switcher. The caller filters and slices the rows; this component only renders the controls.
 */
export function TableLayout({
  search,
  actions,
  pagination,
  children
}: {
  search?: { value: string; onChange: (value: string) => void; placeholder: string }
  actions?: ReactNode
  pagination?: TablePaginationProps
  children: ReactNode
}) {
  return (
    <div className='flex flex-col gap-3'>
      {(search || actions) && (
        <div className='flex flex-wrap items-center gap-2'>
          {search && (
            <div className='relative min-w-48 flex-1 sm:max-w-72'>
              <MagnifyingGlassIcon className='absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground' />
              <Input
                type='search'
                value={search.value}
                onChange={event => search.onChange(event.target.value)}
                placeholder={search.placeholder}
                aria-label={search.placeholder}
                className='pl-8'
              />
            </div>
          )}
          {actions && <div className='ml-auto flex items-center gap-2'>{actions}</div>}
        </div>
      )}
      <div className='overflow-x-auto rounded-lg border'>{children}</div>
      {pagination && <TablePagination {...pagination} />}
    </div>
  )
}

export function TablePagination({ page, pageCount, onPageChange }: TablePaginationProps) {
  const t = useTranslations('common')
  if (pageCount <= 1) return null
  return (
    <div className='flex items-center justify-end gap-2 text-sm'>
      <span className='text-muted-foreground'>{t('page', { page, total: pageCount })}</span>
      <Button
        size='icon-sm'
        variant='secondary'
        aria-label={t('previous')}
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        <CaretLeftIcon />
      </Button>
      <Button
        size='icon-sm'
        variant='secondary'
        aria-label={t('next')}
        disabled={page >= pageCount}
        onClick={() => onPageChange(page + 1)}
      >
        <CaretRightIcon />
      </Button>
    </div>
  )
}
