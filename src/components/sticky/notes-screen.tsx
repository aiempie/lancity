'use client'

import { EyeSlashIcon, MagnifyingGlassIcon, PlusIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useEffect, useMemo, useState } from 'react'
import { ResponsiveGridLayout, useContainerWidth, type Compactor, type Layout } from 'react-grid-layout'
import {
  absoluteStrategy,
  horizontalCompactor,
  noCompactor,
  transformStrategy,
  verticalCompactor
} from 'react-grid-layout/core'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { SelectField } from '@/components/ui/custom/select-field'
import { Input } from '@/components/ui/input'
import { useVault } from '@/components/vault/vault-provider'
import { VaultMenu } from '@/components/vault/vault-menu'
import { getErrorMessage } from '@/data/i18n/config'
import { useServerAction } from '@/hooks/use-server-action'
import { packUpLeft, stickyLayout, stickyLayoutChanges } from '@/lib/sticky/layout'
import { htmlToText } from '@/lib/text/html'
import { cn } from '@/lib/utils'
import { createStickyAction, saveStickyLayoutAction, setStickyCompactTypeAction } from '@/server/web/actions/home'
import {
  STICKY_COMPACT_TYPES,
  STICKY_GRID,
  type StickyBox,
  type StickyCompactType,
  type StickyItem
} from '@/types/issue/view-schema'
import { STICKY_NO_DRAG, StickyCard, type StickyPatch } from './sticky-card'

/**
 * Breakpoints of the board, by the width of the board itself (it sits next to the sidebar), with the column counts
 * of the react-grid-layout showcase. Only the `lg` layout is stored; smaller ones are worked out from it.
 */
const BREAKPOINTS = { lg: 900, md: 700, sm: 520, xs: 360, xxs: 0 } as const
const COLS = { lg: STICKY_GRID.cols, md: 10, sm: 6, xs: 4, xxs: 2 } as const
type Breakpoint = keyof typeof BREAKPOINTS
const RESIZE_HANDLES = ['s', 'w', 'e', 'n', 'sw', 'nw', 'se', 'ne'] as const
const DROPPING_ID = '__new-sticky__'

const COMPACTORS: Record<StickyCompactType, Compactor> = {
  // Up, then left. `vertical` makes a card that a drag or a resize runs into move down before packing.
  'up-left': { type: 'vertical', allowOverlap: false, compact: (layout, cols) => packUpLeft(layout, cols) },
  vertical: verticalCompactor,
  horizontal: horizontalCompactor,
  // A card stays where it is dropped, and cannot be dropped onto another card.
  none: { ...noCompactor, preventCollision: true }
}

/** Whether the user asked the system for less motion. */
const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Stickies page as a react-grid-layout board: cards can be dragged anywhere and resized from any edge or
 * corner, pinned in place, and packed in the way the user picks. The board follows the window through
 * breakpoints. Dragging "Add sticky" onto the board creates one where it is dropped. A search shows the
 * matching cards packed from the top, without dragging.
 */
export function NotesScreen({
  slug,
  stickies,
  compactType: savedCompactType
}: {
  slug: string
  stickies: StickyItem[]
  compactType: StickyCompactType
}) {
  const t = useTranslations('notes')
  const th = useTranslations('home')
  const te = useTranslations('errors')
  const tv = useTranslations('vault')
  const vault = useVault()
  const { pending, run } = useServerAction()
  const { width, containerRef, mounted } = useContainerWidth()
  const [query, setQuery] = useState('')
  const [compactType, setCompactType] = useState(savedCompactType)
  const [breakpoint, setBreakpoint] = useState<Breakpoint>('lg')
  // Cards first render with top/left, then move to CSS transforms, so they slide into place once (the showcase's
  // mount animation). Skipped for reduced motion.
  const [animate, setAnimate] = useState(false)
  useEffect(() => {
    if (!mounted || prefersReducedMotion()) return
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => setAnimate(true)))
    return () => cancelAnimationFrame(frame)
  }, [mounted])
  // Changes made since the page loaded: saving does not refresh `stickies`, and a card hidden by the search and
  // shown again mounts from these.
  const [patches, setPatches] = useState<Record<number, StickyPatch>>({})
  const [boxes, setBoxes] = useState<Record<number, StickyBox & { sortOrder: number }>>({})

  /** Whether the plain text of a sticky is on screen: always for a plain one, after a reveal for an encrypted one. */
  const isOpen = (sticky: { id: number; encrypted: boolean }) =>
    !sticky.encrypted || (vault.status === 'unlocked' && vault.revealed.has(sticky.id))
  const current = useMemo(
    () =>
      stickies.map(sticky => {
        const box = boxes[sticky.id]
        const merged = { ...sticky, ...patches[sticky.id] }
        return {
          ...merged,
          // The card reports the plain text of an encrypted sticky; it is not kept once the sticky is hidden.
          html: merged.encrypted && !isOpen(merged) ? '' : merged.html,
          box: box ?? sticky.box,
          sortOrder: box?.sortOrder ?? sticky.sortOrder
        }
      }),
    // `isOpen` reads `vault.status` and `vault.revealed`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stickies, patches, boxes, vault.status, vault.revealed]
  )
  // Drop the plain text the cards reported for encrypted stickies that are hidden again (adjusted while rendering,
  // as React suggests for state that follows other state).
  const [vaultView, setVaultView] = useState({ status: vault.status, revealed: vault.revealed })
  if (vaultView.status !== vault.status || vaultView.revealed !== vault.revealed) {
    setVaultView({ status: vault.status, revealed: vault.revealed })
    const hidden = Object.entries(patches).filter(([key, patch]) => {
      const id = Number(key)
      const encrypted = patch.encrypted ?? stickies.find(sticky => sticky.id === id)?.encrypted ?? false
      return patch.html !== undefined && encrypted && !isOpen({ id, encrypted })
    })
    if (hidden.length)
      setPatches(value => {
        const next = { ...value }
        for (const [key] of hidden)
          next[Number(key)] = Object.fromEntries(
            Object.entries(next[Number(key)]).filter(([field]) => field !== 'html')
          ) as StickyPatch
        return next
      })
  }
  const needle = query.trim().toLowerCase()
  // Only open stickies are searched: a hidden encrypted one has no plain text here.
  const shown = needle
    ? current.filter(sticky => isOpen(sticky) && htmlToText(sticky.html).toLowerCase().includes(needle))
    : current
  const layout = useMemo(
    () =>
      stickyLayout(
        // A search packs the matches again: only their sizes are kept, and nothing is pinned.
        shown.map(sticky =>
          needle
            ? { id: sticky.id, box: { w: sticky.box?.w, h: sticky.box?.h } }
            : { id: sticky.id, box: sticky.box, pinned: sticky.pinned }
        )
      ),
    [shown, needle]
  )
  const wide = breakpoint === 'lg'
  const droppable = wide && !needle

  /** Keep the `lg` layout after a drag, a resize or a drop and save the cards that moved. */
  const commit = (next: Layout) => {
    if (!wide || needle) return
    const saved = new Map(
      current.flatMap(sticky => {
        const { x, y, w, h } = sticky.box ?? {}
        return x == null || y == null || w == null || h == null
          ? []
          : [[sticky.id, { x, y, w, h, sortOrder: sticky.sortOrder }] as const]
      })
    )
    const changes = stickyLayoutChanges(next, saved)
    if (!changes.length) return
    const before = boxes
    setBoxes(value => ({
      ...value,
      ...Object.fromEntries(
        changes.map(({ id, x, y, w, h, sort_order }) => [id, { x, y, w, h, sortOrder: sort_order }])
      )
    }))
    void saveStickyLayoutAction(slug, changes).then(result => {
      if (result.ok) return
      toast.error(getErrorMessage(te, result.error))
      setBoxes(before)
    })
  }

  const changeCompactType = (value: string) => {
    const next = value as StickyCompactType
    const previous = compactType
    setCompactType(next)
    // Pack the board the new way at once, as the showcase does, and keep the result.
    commit(COMPACTORS[next].compact(layout, COLS.lg))
    void setStickyCompactTypeAction(slug, next).then(result => {
      if (result.ok) return
      toast.error(getErrorMessage(te, result.error))
      setCompactType(previous)
    })
  }

  const create = (box?: StickyBox, dropped?: Layout) =>
    run(
      () => createStickyAction(slug, { description_html: '<p></p>', background_color: 'gray', ...box }),
      id => {
        // Keep the places the drop pushed the other cards to, with the new card in the dropped place.
        if (dropped) commit(dropped.map(item => (item.i === DROPPING_ID ? { ...item, i: String(id) } : item)))
      }
    )

  const card = (sticky: (typeof current)[number], className?: string) => (
    <StickyCard
      slug={slug}
      sticky={sticky}
      board={wide && !needle}
      className={className}
      onUpdate={patch => setPatches(value => ({ ...value, [sticky.id]: { ...value[sticky.id], ...patch } }))}
    />
  )

  return (
    <div className='w-full space-y-4 p-4 md:p-6'>
      <div className='flex flex-wrap items-center gap-2'>
        <div className='relative min-w-48 flex-1 sm:max-w-72'>
          <MagnifyingGlassIcon className='absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground' />
          <Input
            type='search'
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder={t('search')}
            aria-label={t('search')}
            className='pl-8'
          />
        </div>
        <div className='ml-auto flex flex-wrap items-center gap-2'>
          <VaultMenu slug={slug} stickies={current} />
          <SelectField
            aria-label={t('compactLabel')}
            className='w-auto min-w-44'
            value={compactType}
            onValueChange={changeCompactType}
            items={STICKY_COMPACT_TYPES.map(value => ({ value, label: t(`compact.${value}`) }))}
          />
          <Button
            disabled={pending}
            title={t('addHint')}
            // Dragged onto the board, it drops a new card there (react-grid-layout's drop from outside).
            draggable={droppable}
            // Lets react-grid-layout start a touch drop from it as well. It cancels the touch, so no click follows:
            // a tap that ends on the button adds a sticky here instead.
            data-rgl-draggable={droppable ? '' : undefined}
            onTouchEnd={event => {
              const touch = event.changedTouches[0]
              if (!droppable || pending || !touch) return
              const target = document.elementFromPoint(touch.clientX, touch.clientY)
              if (target && event.currentTarget.contains(target)) create()
            }}
            onDragStart={event => event.dataTransfer.setData('text/plain', '')}
            onClick={() => create()}
          >
            <PlusIcon />
            {th('addSticky')}
          </Button>
          {vault.status === 'unlocked' && (
            <Button variant='secondary' title={tv('hideAllHint')} onClick={() => void vault.lockAll()}>
              <EyeSlashIcon />
              {tv('hideAll')}
            </Button>
          )}
        </div>
      </div>
      {!wide && mounted && <p className='text-xs text-muted-foreground'>{t('layoutNotSaved')}</p>}
      {shown.length === 0 && (
        <p className='py-10 text-center text-sm text-muted-foreground'>
          {stickies.length === 0 ? th('noStickies') : t('noMatch')}
        </p>
      )}
      <div ref={containerRef} role='list' data-slot='sticky-board'>
        {mounted && (
          <ResponsiveGridLayout
            width={width}
            breakpoints={BREAKPOINTS}
            cols={COLS}
            layouts={{ lg: layout }}
            rowHeight={STICKY_GRID.rowHeight}
            margin={[STICKY_GRID.margin, STICKY_GRID.margin]}
            containerPadding={[0, 0]}
            compactor={needle ? COMPACTORS['up-left'] : COMPACTORS[compactType]}
            positionStrategy={animate ? transformStrategy : absoluteStrategy}
            dragConfig={{ enabled: !needle, cancel: STICKY_NO_DRAG }}
            resizeConfig={{ enabled: !needle, handles: RESIZE_HANDLES }}
            dropConfig={{
              enabled: droppable,
              touchEnabled: true,
              defaultItem: { i: DROPPING_ID, w: STICKY_GRID.w, h: STICKY_GRID.h }
            }}
            onBreakpointChange={next => setBreakpoint(next as Breakpoint)}
            onDragStop={next => commit(next)}
            onResizeStop={next => commit(next)}
            onDrop={(next, item) => {
              if (!item) return
              create({ x: item.x, y: item.y, w: item.w, h: item.h }, next)
            }}
          >
            {shown.map(sticky => (
              <div
                key={String(sticky.id)}
                role='listitem'
                className={cn('flex', !needle && !sticky.pinned && 'cursor-grab active:cursor-grabbing')}
              >
                {card(sticky, 'flex-1')}
              </div>
            ))}
          </ResponsiveGridLayout>
        )}
      </div>
    </div>
  )
}
