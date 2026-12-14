'use client'

import { useFormatter, useTranslations } from 'next-intl'
import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { TableLayout } from '@/components/ui/custom/table-layout'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import type { AiUsageRow } from '@/types/ai/schema'

/** USD amount for display: 2 decimals from 1 USD up, up to 6 below so small AI costs stay visible. */
export function formatUsd(format: ReturnType<typeof useFormatter>, value: string) {
  const amount = Number(value)
  return format.number(amount, {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: amount > 0 && amount < 1 ? 6 : 2
  })
}

/** Usage page: cost and tokens per workspace and agent in one month, against the agent's budget there. */
export function AdminAiUsage({ period, rows }: { period: string; rows: AiUsageRow[] }) {
  const t = useTranslations('ai.usage')
  const format = useFormatter()
  const router = useRouter()
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const visible = rows.filter(
    row => row.workspaceName.toLowerCase().includes(query) || row.agentName.toLowerCase().includes(query)
  )
  const total = rows.reduce((sum, row) => sum + Number(row.usedUsd), 0)

  return (
    <div className='space-y-4'>
      <div className='flex flex-wrap items-end gap-4'>
        <label className='space-y-1.5 text-sm font-medium'>
          <span className='block'>{t('month')}</span>
          <Input
            type='month'
            value={period}
            className='w-44'
            onChange={event =>
              event.target.value && router.replace(linkto.adminAi('usage', `period=${event.target.value}`))
            }
          />
        </label>
        <p className='text-sm text-muted-foreground'>
          {t('total')}: <span className='font-medium text-foreground'>{formatUsd(format, String(total))}</span>
        </p>
      </div>
      <TableLayout search={{ value: search, onChange: setSearch, placeholder: t('search') }}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('workspace')}</TableHead>
              <TableHead>{t('agent')}</TableHead>
              <TableHead className='w-24 text-right'>{t('calls')}</TableHead>
              <TableHead className='w-32 text-right'>{t('tokens')}</TableHead>
              <TableHead className='w-32 text-right'>{t('cost')}</TableHead>
              <TableHead className='w-40'>{t('budget')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.length ? (
              visible.map(row => {
                const used = Number(row.usedUsd)
                const budget = row.monthlyBudgetUsd === null ? null : Number(row.monthlyBudgetUsd)
                return (
                  <TableRow key={`${row.workspaceId}:${row.agentId}`}>
                    <TableCell>
                      <p className='font-medium'>{row.workspaceName}</p>
                      <p className='text-xs text-muted-foreground'>/{row.workspaceSlug}</p>
                    </TableCell>
                    <TableCell>{row.agentName || t('deletedAgent')}</TableCell>
                    <TableCell className='text-right tabular-nums'>{format.number(row.calls)}</TableCell>
                    <TableCell className='text-right text-xs tabular-nums'>
                      {format.number(row.inputTokens, { notation: 'compact' })} /{' '}
                      {format.number(row.outputTokens, { notation: 'compact' })}
                    </TableCell>
                    <TableCell className='text-right tabular-nums'>{formatUsd(format, row.usedUsd)}</TableCell>
                    <TableCell>
                      {budget === null ? (
                        <Badge variant='outline'>{t('unlimited')}</Badge>
                      ) : (
                        <Badge variant={used >= budget ? 'destructive' : 'secondary'}>
                          {formatUsd(format, String(budget))}
                          {budget > 0 && ` · ${format.number(Math.min(used / budget, 9.99), { style: 'percent' })}`}
                        </Badge>
                      )}
                    </TableCell>
                  </TableRow>
                )
              })
            ) : (
              <TableRow>
                <TableCell colSpan={6} className='py-10 text-center text-muted-foreground'>
                  {t('empty')}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableLayout>
      <p className='text-xs text-muted-foreground'>{t('hint')}</p>
    </div>
  )
}
