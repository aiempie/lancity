'use client'

import {
  ArrowSquareOutIcon,
  DotsThreeIcon,
  GlobeIcon,
  LinkIcon,
  LockIcon,
  MagnifyingGlassIcon,
  PencilSimpleIcon,
  PlusIcon,
  StackIcon,
  StarIcon,
  TrashIcon
} from '@phosphor-icons/react'
import { useFormatter, useTranslations } from 'next-intl'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/custom/confirm-dialog'
import { Link } from '@/components/ui/custom/link'
import { SelectField } from '@/components/ui/custom/select-field'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Toggle } from '@/components/ui/toggle'
import { Item, ItemGroup } from '@/components/ui/item'
import { MemberAvatar } from '@/components/workspace/logos'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { cn } from '@/lib/utils'
import { createViewAction, deleteViewAction, setViewFavoriteAction, updateViewAction } from '@/server/web/actions/view'
import type { MemberOption, SavedViewItem } from '@/types/issue/view-schema'

/** A project view when `projectId` is set, else a workspace view. */
type Scope = { slug: string; projectId?: number }

/** View list sort options: by name, creation or last update; starts with last updated first. */
const VIEW_SORTS = [
  'updated_at_desc',
  'updated_at_asc',
  'created_at_desc',
  'created_at_asc',
  'name_asc',
  'name_desc'
] as const
type ViewSort = (typeof VIEW_SORTS)[number]

function sortViews(views: SavedViewItem[], sort: ViewSort) {
  const order = sort.endsWith('_asc') ? 'asc' : 'desc'
  const key = sort.slice(0, sort.lastIndexOf('_'))
  const value = (view: SavedViewItem) =>
    key === 'name' ? view.name.toLowerCase() : key === 'created_at' ? view.createdAt : view.updatedAt
  const sign = order === 'asc' ? 1 : -1
  return [...views].sort((a, b) => sign * value(a).localeCompare(value(b)))
}

/**
 * Saved views with their owner and access; each opens on its own page. The user can search them by name,
 * keep only the starred ones and change the order.
 */
export function SavedViewList({
  scope,
  views,
  members,
  currentUserId,
  canCreate,
  isAdmin = false,
  basePath,
  initialFilters
}: {
  scope: Scope
  views: SavedViewItem[]
  members: MemberOption[]
  currentUserId: number
  canCreate: boolean
  /** Project admins may delete views of others. */
  isAdmin?: boolean
  /** Views open at `${basePath}/${id}`. */
  basePath: string
  /** Filters a new view starts with. */
  initialFilters?: Record<string, string[] | null>
}) {
  const t = useTranslations('view')
  const format = useFormatter()
  const { pending, run } = useServerAction()
  const [editing, setEditing] = useState<SavedViewItem | 'new' | null>(null)
  const [query, setQuery] = useState('')
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [sort, setSort] = useState<ViewSort>('updated_at_desc')
  // Favorites belong to project views; workspace views have no star.
  const canFavorite = scope.projectId !== undefined && canCreate
  const shown = useMemo(
    () =>
      sortViews(
        views.filter(
          view => view.name.toLowerCase().includes(query.trim().toLowerCase()) && (!favoritesOnly || view.isFavorite)
        ),
        sort
      ),
    [views, query, favoritesOnly, sort]
  )
  return (
    <div className='flex flex-col gap-4 p-4 md:p-6'>
      <div className='flex items-center justify-between gap-3'>
        <p className='text-sm text-muted-foreground'>{t('description')}</p>
        {canCreate && (
          <Button size='sm' onClick={() => setEditing('new')}>
            <PlusIcon />
            {t('create')}
          </Button>
        )}
      </div>
      {views.length > 0 && (
        <div className='flex flex-wrap items-center gap-2'>
          <InputGroup className='w-full sm:w-64'>
            <InputGroupAddon>
              <MagnifyingGlassIcon />
            </InputGroupAddon>
            <InputGroupInput
              type='search'
              aria-label={t('search')}
              placeholder={t('search')}
              value={query}
              onChange={event => setQuery(event.target.value)}
            />
          </InputGroup>
          {canFavorite && (
            <Toggle
              variant='outline'
              size='sm'
              pressed={favoritesOnly}
              onPressedChange={setFavoritesOnly}
              aria-label={t('favoritesOnly')}
            >
              <StarIcon weight={favoritesOnly ? 'fill' : 'regular'} className={cn(favoritesOnly && 'text-amber-500')} />
              {t('favoritesOnly')}
            </Toggle>
          )}
          <SelectField
            aria-label={t('sortLabel')}
            className='w-48 sm:ml-auto'
            value={sort}
            onValueChange={value => setSort(value as ViewSort)}
            items={VIEW_SORTS.map(value => ({ value, label: t(`sort.${value}`) }))}
          />
        </div>
      )}
      {views.length === 0 ? (
        <p className='rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground'>{t('empty')}</p>
      ) : shown.length === 0 ? (
        <p className='rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground'>{t('noMatch')}</p>
      ) : (
        <ItemGroup render={<ul />} className='gap-0 rounded-lg border'>
          {shown.map(view => {
            const owner = members.find(member => member.id === view.ownedById)
            const isOwner = view.ownedById === currentUserId
            return (
              <Item render={<li />} variant='row' key={view.id} className='gap-3 flex-nowrap'>
                <StackIcon className='size-4 shrink-0 text-muted-foreground' />
                <div className='min-w-0 flex-1'>
                  <Link href={`${basePath}/${view.id}`} className='block truncate font-medium hover:underline'>
                    {view.name}
                  </Link>
                  {view.description && <p className='truncate text-xs text-muted-foreground'>{view.description}</p>}
                </div>
                {view.access === 0 ? (
                  <LockIcon aria-label={t('private')} className='text-muted-foreground' />
                ) : (
                  <GlobeIcon aria-label={t('public')} className='text-muted-foreground' />
                )}
                <span className='hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex'>
                  {owner && <MemberAvatar name={owner.name} image={owner.image} />}
                  {format.dateTime(new Date(view.createdAt), { dateStyle: 'medium' })}
                </span>
                {canFavorite && (
                  <Button
                    size='icon-sm'
                    variant='ghost'
                    aria-label={view.isFavorite ? t('unfavorite') : t('favorite')}
                    aria-pressed={view.isFavorite}
                    disabled={pending}
                    onClick={() => run(() => setViewFavoriteAction(scope, view.id, !view.isFavorite))}
                  >
                    <StarIcon
                      weight={view.isFavorite ? 'fill' : 'regular'}
                      className={cn(view.isFavorite && 'text-amber-500')}
                    />
                  </Button>
                )}
                <ViewMenu
                  scope={scope}
                  view={view}
                  href={`${basePath}/${view.id}`}
                  canEdit={isOwner}
                  canDelete={isOwner || isAdmin}
                  onEdit={() => setEditing(view)}
                />
              </Item>
            )
          })}
        </ItemGroup>
      )}
      {editing && (
        <ViewDialog
          scope={scope}
          view={editing === 'new' ? null : editing}
          initialFilters={initialFilters}
          basePath={basePath}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

/** View quick actions: edit (owner), open in a new tab, copy link, delete (owner or project admin). */
export function ViewMenu({
  scope,
  view,
  href,
  canEdit,
  canDelete,
  onEdit,
  afterDelete
}: {
  scope: Scope
  view: SavedViewItem
  /** Path of the view's page. */
  href: string
  canEdit: boolean
  canDelete: boolean
  onEdit: () => void
  afterDelete?: string
}) {
  const t = useTranslations('view')
  const tc = useTranslations('common')
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [deleting, setDeleting] = useState(false)
  const url = () => new URL(href, window.location.origin).toString()
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button size='icon-sm' variant='ghost' aria-label={t('actionsFor', { name: view.name })}>
              <DotsThreeIcon />
            </Button>
          }
        />
        <DropdownMenuContent align='end'>
          {canEdit && (
            <DropdownMenuItem onClick={onEdit}>
              <PencilSimpleIcon />
              {tc('edit')}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={() => window.open(url(), '_blank', 'noopener')}>
            <ArrowSquareOutIcon />
            {t('openInNewTab')}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => void navigator.clipboard.writeText(url()).then(() => toast.success(tc('linkCopied')))}
          >
            <LinkIcon />
            {tc('copyLink')}
          </DropdownMenuItem>
          {canDelete && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant='destructive' onClick={() => setDeleting(true)}>
                <TrashIcon />
                {tc('delete')}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={t('deleteTitle', { name: view.name })}
        description={t('deleteDescription')}
        confirmLabel={tc('delete')}
        pending={pending}
        onConfirm={() =>
          run(
            () => deleteViewAction(scope, view.id),
            () => {
              setDeleting(false)
              if (afterDelete) router.push(afterDelete)
            }
          )
        }
      />
    </>
  )
}

export function ViewDialog({
  scope,
  view,
  initialFilters,
  basePath,
  onClose
}: {
  scope: Scope
  view: SavedViewItem | null
  initialFilters?: Record<string, string[] | null>
  /** Views open at `${basePath}/${id}`. */
  basePath: string
  onClose: () => void
}) {
  const t = useTranslations('view')
  const tc = useTranslations('common')
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [name, setName] = useState(view?.name ?? '')
  const [description, setDescription] = useState(view?.description ?? '')
  const [access, setAccess] = useState(String(view?.access ?? 1))
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className='sm:max-w-lg'>
        <form
          className='space-y-4'
          onSubmit={event => {
            event.preventDefault()
            const input = { name: name.trim(), description, access: Number(access) as 0 | 1 }
            if (view) run(() => updateViewAction(scope, view.id, input), onClose)
            else
              run(
                () => createViewAction(scope, { ...input, ...(initialFilters && { filters: initialFilters }) }),
                id => {
                  onClose()
                  router.push(`${basePath}/${id}`)
                }
              )
          }}
        >
          <DialogHeader>
            <DialogTitle>{view ? t('editTitle') : t('create')}</DialogTitle>
          </DialogHeader>
          <div className='space-y-1.5'>
            <Label htmlFor='view-name'>{tc('name')}</Label>
            <Input
              id='view-name'
              required
              autoFocus
              maxLength={255}
              value={name}
              onChange={e => setName(e.target.value)}
            />
          </div>
          <div className='space-y-1.5'>
            <Label htmlFor='view-description'>{tc('description')}</Label>
            <Textarea id='view-description' value={description} onChange={e => setDescription(e.target.value)} />
          </div>
          <div className='space-y-1.5'>
            <Label htmlFor='view-access'>{t('access')}</Label>
            <SelectField
              id='view-access'
              value={access}
              onValueChange={setAccess}
              items={[
                { value: '1', label: t('public') },
                { value: '0', label: t('private') }
              ]}
            />
          </div>
          {!view && <p className='text-xs text-muted-foreground'>{t('createHint')}</p>}
          <DialogFooter>
            <Button type='button' variant='secondary' onClick={onClose}>
              {tc('cancel')}
            </Button>
            <Button type='submit' disabled={pending || !name.trim()}>
              {view ? tc('save') : t('create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Header strip of a saved view page: description, who may change it, and the owner's menu. */
export function SavedViewHeader({
  scope,
  view,
  isOwner,
  basePath,
  listHref
}: {
  scope: Scope
  view: SavedViewItem
  isOwner: boolean
  /** Views open at `${basePath}/${id}`. */
  basePath: string
  listHref: string
}) {
  const t = useTranslations('view')
  const [editing, setEditing] = useState(false)
  return (
    <div className='flex items-center gap-3 border-b px-4 py-2 text-sm'>
      <span className='min-w-0 flex-1 truncate text-muted-foreground'>
        {view.description || (isOwner ? t('ownerHint') : t('readerHint'))}
      </span>
      {isOwner && (
        <ViewMenu
          scope={scope}
          view={view}
          href={`${basePath}/${view.id}`}
          canEdit
          canDelete
          onEdit={() => setEditing(true)}
          afterDelete={listHref}
        />
      )}
      {editing && <ViewDialog scope={scope} view={view} basePath={basePath} onClose={() => setEditing(false)} />}
    </div>
  )
}
