'use client'

import {
  BookOpenTextIcon,
  ChartLineUpIcon,
  CloudIcon,
  FishIcon,
  FlameIcon,
  GithubLogoIcon,
  GlobeIcon,
  KanbanIcon,
  LightningIcon,
  ListChecksIcon,
  MagnifyingGlassIcon,
  MegaphoneIcon,
  NotionLogoIcon,
  RocketLaunchIcon,
  SlackLogoIcon,
  StripeLogoIcon,
  YoutubeLogoIcon,
  type Icon
} from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useState, type ReactNode } from 'react'
import { TableLayout } from '@/components/ui/custom/table-layout'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { mcpPresets } from '@/data/mcp-presets'
import type { AiMcpPreset, AiMcpPresetId } from '@/types/ai/schema'

/** Phosphor has logos for only a few services; the others get an icon for what they do. */
const presetIcons: Record<AiMcpPresetId, Icon> = {
  github: GithubLogoIcon,
  linear: ListChecksIcon,
  atlassian: KanbanIcon,
  notion: NotionLogoIcon,
  slack: SlackLogoIcon,
  supabase: LightningIcon,
  cloudflare: CloudIcon,
  render: RocketLaunchIcon,
  stripe: StripeLogoIcon,
  context7: BookOpenTextIcon,
  exa: MagnifyingGlassIcon,
  firecrawl: FlameIcon,
  tinyfish: FishIcon,
  wix: GlobeIcon,
  metricool: ChartLineUpIcon,
  windsor: MegaphoneIcon,
  vidiq: YoutubeLogoIcon
}

/** Ready-made setups (GitHub, Slack…) with a search box; `action` is each row's button that starts the form. */
export function McpPresetList({ action }: { action: (preset: AiMcpPreset) => ReactNode }) {
  const t = useTranslations('ai.mcp')
  const tc = useTranslations('common')
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const rows = mcpPresets.filter(
    preset => preset.name.toLowerCase().includes(query) || t(`presets.${preset.id}`).toLowerCase().includes(query)
  )

  return (
    <section className='space-y-3'>
      <div>
        <h2 className='text-sm font-medium'>{t('presets.title')}</h2>
        <p className='text-xs text-muted-foreground'>{t('presets.hint')}</p>
      </div>
      <TableLayout search={{ value: search, onChange: setSearch, placeholder: t('presets.search') }}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('name')}</TableHead>
              <TableHead>{t('url')}</TableHead>
              <TableHead className='w-32'>
                <span className='sr-only'>{tc('more')}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length ? (
              rows.map(preset => {
                const PresetIcon = presetIcons[preset.id]
                return (
                  <TableRow key={preset.id}>
                    <TableCell className='max-w-xl'>
                      <div className='flex items-start gap-3'>
                        <PresetIcon className='mt-0.5 size-5 shrink-0' aria-hidden />
                        <div className='min-w-0'>
                          <a
                            href={preset.docsUrl}
                            target='_blank'
                            rel='noreferrer'
                            className='font-medium hover:underline'
                            title={t('presets.docs', { name: preset.name })}
                          >
                            {preset.name}
                          </a>
                          <p className='text-xs whitespace-normal text-muted-foreground'>{t(`presets.${preset.id}`)}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className='font-mono text-xs text-muted-foreground'>{preset.url}</TableCell>
                    <TableCell>
                      <div className='flex justify-end'>{action(preset)} </div>
                    </TableCell>
                  </TableRow>
                )
              })
            ) : (
              <TableRow>
                <TableCell colSpan={3} className='py-10 text-center text-muted-foreground'>
                  {tc('noResults')}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableLayout>
    </section>
  )
}
