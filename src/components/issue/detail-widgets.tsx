'use client'

import {
  CaretDownIcon,
  CaretRightIcon,
  FlowArrowIcon,
  GraphIcon,
  LinkSimpleIcon,
  PaperclipIcon,
  PlusIcon,
  TreeStructureIcon
} from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button, buttonVariants } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Separator } from '@/components/ui/separator'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { ISSUE_DEPENDENCY_KINDS, ISSUE_LINKED_KINDS } from '@/types/issue/view-schema'

export type WidgetTarget = 'sub-new' | 'sub-existing' | 'relation' | 'link'
/** A toolbar press, handled by the section it targets. `id` grows so the same press twice is seen twice. */
export type WidgetRequest = { target: WidgetTarget; kind?: string; id: number }

/** Run `handle` when a new request for `target` arrives. */
export function useWidgetRequest(
  request: WidgetRequest | null | undefined,
  target: WidgetTarget,
  handle: (request: WidgetRequest) => void
) {
  const latest = useRef(handle)
  useEffect(() => {
    latest.current = handle
  })
  useEffect(() => {
    if (request?.target === target) latest.current(request)
  }, [request, target])
}

/** The hidden file input of the attachments section; the toolbar's Attach button is a label for it. */
export const attachmentInputId = (issueId: number) => `issue-attachments-${issueId}`

function ToolbarTip({ label, children }: { label: string; children: React.ReactElement }) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

/**
 * Widget action toolbar: add a sub-work item (new or existing), a relation, a link or an attachment.
 * The lists below show up once they have something in them.
 */
export function WidgetToolbar({
  issueId,
  canEdit,
  onRequest
}: {
  issueId: number
  canEdit: boolean
  onRequest: (target: WidgetTarget, kind?: string) => void
}) {
  const t = useTranslations('issue')
  const tx = useTranslations('issue.extras')
  if (!canEdit) return null
  return (
    <div
      role='toolbar'
      aria-label={t('detail.toolbar')}
      className='inline-flex w-fit flex-wrap items-center gap-1 rounded-lg border bg-card p-1 text-muted-foreground'
    >
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button size='sm' variant='ghost' className='font-normal' />}>
          <TreeStructureIcon />
          {t('detail.newSubIssue')}
        </DropdownMenuTrigger>
        <DropdownMenuContent align='start'>
          <DropdownMenuItem onClick={() => onRequest('sub-new')}>
            <PlusIcon />
            {t('detail.createNew')}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onRequest('sub-existing')}>
            <TreeStructureIcon />
            {t('detail.addExisting')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Separator orientation='vertical' className='mx-0.5 h-4 data-vertical:self-center' />
      {/* Split relations into dependencies (blocking and scheduling) and plain relations. */}
      {(
        [
          ['addDependency', <FlowArrowIcon key='icon' />, ISSUE_DEPENDENCY_KINDS],
          ['addRelation', <GraphIcon key='icon' />, ISSUE_LINKED_KINDS]
        ] as const
      ).map(([label, icon, kinds]) => (
        <DropdownMenu key={label}>
          <DropdownMenuTrigger
            render={<Button size='sm' variant='ghost' aria-label={t(`detail.${label}`)} title={t(`detail.${label}`)} />}
          >
            {icon}
            <CaretDownIcon className='size-3' />
          </DropdownMenuTrigger>
          <DropdownMenuContent align='start'>
            {kinds.map(kind => (
              <DropdownMenuItem key={kind} onClick={() => onRequest('relation', kind)}>
                {tx(`relation.${kind}`)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ))}
      <Separator orientation='vertical' className='mx-0.5 h-4 data-vertical:self-center' />
      <ToolbarTip label={tx('addLink')}>
        <Button size='icon-sm' variant='ghost' aria-label={tx('addLink')} onClick={() => onRequest('link')}>
          <LinkSimpleIcon />
        </Button>
      </ToolbarTip>
      <ToolbarTip label={tx('addAttachment')}>
        {/* A label opens the file picker within the user's click, which a scripted `click()` later would not. */}
        <label
          htmlFor={attachmentInputId(issueId)}
          aria-label={tx('addAttachment')}
          className={cn(buttonVariants({ size: 'icon-sm', variant: 'ghost' }), 'cursor-pointer')}
        >
          <PaperclipIcon />
        </label>
      </ToolbarTip>
    </div>
  )
}

/** Collapsible widget section: a header with the title, an optional count and actions, over a list that folds. */
export function WidgetSection({
  label,
  icon,
  meta,
  action,
  children
}: {
  label: string
  icon: ReactNode
  meta?: ReactNode
  action?: ReactNode
  children: ReactNode
}) {
  const [open, setOpen] = useState(true)
  return (
    <Collapsible open={open} onOpenChange={setOpen} render={<section aria-label={label} className='space-y-2' />}>
      <div className='flex items-center gap-2'>
        <CollapsibleTrigger className='flex items-center gap-1.5 rounded-sm text-sm font-semibold whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50'>
          {icon}
          {label}
          <CaretRightIcon className={cn('size-3 text-muted-foreground transition-transform', open && 'rotate-90')} />
        </CollapsibleTrigger>
        {meta && <span className='text-xs text-muted-foreground'>{meta}</span>}
        {action && <div className='ml-auto'>{action}</div>}
      </div>
      <CollapsibleContent className='space-y-2'>{children}</CollapsibleContent>
    </Collapsible>
  )
}

/** Existing work item modal: search the project's work items and pick one. */
export function WorkItemSearchDialog({
  open,
  onOpenChange,
  title,
  items,
  onSelect,
  onSearchChange
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  items: { value: string; label: string }[]
  onSelect: (value: string) => void
  onSearchChange?: (search: string) => void
}) {
  const t = useTranslations('issue')
  const tc = useTranslations('common')
  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} title={title} description={t('detail.searchWorkItems')}>
      <Command shouldFilter={!onSearchChange}>
        <CommandInput placeholder={t('detail.searchWorkItems')} aria-label={title} onValueChange={onSearchChange} />
        <CommandList>
          <CommandEmpty>{tc('noResults')}</CommandEmpty>
          <CommandGroup heading={title}>
            {items.map(item => (
              <CommandItem
                key={item.value}
                value={`${item.label} ${item.value}`}
                onSelect={() => {
                  onOpenChange(false)
                  onSelect(item.value)
                }}
              >
                <span className='truncate'>{item.label}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  )
}
