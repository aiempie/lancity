'use client'

import { useDetailIssueSearch } from './use-detail-issue-search'
import {
  ArrowDownIcon,
  ArrowUpIcon,
  BellRingingIcon,
  BellSimpleSlashIcon,
  DownloadSimpleIcon,
  FileIcon,
  GraphIcon,
  LinkSimpleIcon,
  PaperclipIcon,
  PencilSimpleIcon,
  PlusIcon,
  SmileyIcon,
  TrashIcon,
  XIcon
} from '@phosphor-icons/react'
import { useFormatter, useTranslations } from 'next-intl'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button, buttonVariants } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/custom/confirm-dialog'
import { Link } from '@/components/ui/custom/link'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Toggle } from '@/components/ui/toggle'
import { Item, ItemGroup } from '@/components/ui/item'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { getErrorMessage } from '@/data/i18n/config'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import {
  ATTACHMENT_MAX_SIZE,
  REACTION_CODES,
  attachmentApiPath,
  emojiFromCode,
  formatFileSize,
  groupReactions
} from '@/lib/issue/collab'
import {
  addRelationAction,
  createLinkAction,
  deleteAttachmentAction,
  deleteLinkAction,
  removeRelationAction,
  setIssueVoteAction,
  setSubscribedAction,
  updateLinkAction
} from '@/server/web/actions/issue'
import {
  ISSUE_DEPENDENCY_KINDS,
  ISSUE_LINKED_KINDS,
  ISSUE_RELATION_KINDS,
  type IssueDetailData,
  type IssueLinkView,
  type IssueVotesView,
  type MemberOption,
  type ReactionView,
  type StateOption
} from '@/types/issue/view-schema'
import {
  attachmentInputId,
  useWidgetRequest,
  WidgetSection,
  WorkItemSearchDialog,
  type WidgetRequest
} from './detail-widgets'
import { StateGroupIcon } from './icons'

type Scope = { slug: string; projectId: number }

/** "Subscribe / Unsubscribe" toggle for notifications about this issue for the current user. */
export function SubscribeButton({
  scope,
  issueId,
  subscribed
}: {
  scope: Scope
  issueId: number
  subscribed: boolean
}) {
  const t = useTranslations('issue.extras')
  const { pending, run } = useServerAction()
  return (
    <Button
      size='sm'
      variant='secondary'
      disabled={pending}
      aria-pressed={subscribed}
      onClick={() => run(() => setSubscribedAction(scope, issueId, !subscribed))}
    >
      {subscribed ? <BellSimpleSlashIcon /> : <BellRingingIcon />}
      <span className='hidden sm:inline'>{subscribed ? t('unsubscribe') : t('subscribe')}</span>
    </Button>
  )
}

/** Up and down votes in the work item header. Pressing your own vote again withdraws it; the counts are optimistic. */
export function IssueVotes({
  scope,
  issueId,
  votes,
  disabled
}: {
  scope: Scope
  issueId: number
  votes: IssueVotesView
  disabled: boolean
}) {
  const t = useTranslations('issue.extras')
  const te = useTranslations('errors')
  const [local, setLocal] = useState<IssueVotesView | null>(null)
  const [busy, setBusy] = useState(false)
  const shown = local ?? votes

  async function press(value: 1 | -1) {
    const next = shown.vote === value ? null : value
    const count = (side: 1 | -1, total: number) => total - (shown.vote === side ? 1 : 0) + (next === side ? 1 : 0)
    setLocal({ up: count(1, shown.up), down: count(-1, shown.down), vote: next })
    setBusy(true)
    const result = await setIssueVoteAction(scope, issueId, next)
    setBusy(false)
    if (result.ok) setLocal(result.data)
    else {
      setLocal(null)
      toast.error(getErrorMessage(te, result.error))
    }
  }

  return (
    <div className='flex items-center gap-1.5 text-xs font-medium text-muted-foreground'>
      {([1, -1] as const).map(value => (
        <span key={value} className='flex items-center gap-1'>
          <Toggle
            size='xs'
            className='size-6 min-w-6 rounded-full bg-muted px-0 aria-pressed:bg-primary/15 aria-pressed:text-primary'
            pressed={shown.vote === value}
            disabled={disabled || busy}
            onPressedChange={() => void press(value)}
            aria-label={value === 1 ? t('upvote') : t('downvote')}
            title={value === 1 ? t('upvote') : t('downvote')}
          >
            {value === 1 ? <ArrowUpIcon /> : <ArrowDownIcon />}
          </Toggle>
          <span
            className='min-w-[2ch] tabular-nums'
            aria-label={t(value === 1 ? 'upvotes' : 'downvotes', { count: value === 1 ? shown.up : shown.down })}
          >
            {value === 1 ? shown.up : shown.down}
          </span>
        </span>
      ))}
    </div>
  )
}

/** Reaction chips with counts, and a picker of quick reactions. Toggling is optimistic. */
export function ReactionBar({
  reactions,
  currentUserId,
  members,
  disabled,
  onToggle
}: {
  reactions: ReactionView[]
  currentUserId: number
  members: MemberOption[]
  disabled?: boolean
  onToggle: (code: string, on: boolean) => Promise<boolean>
}) {
  const t = useTranslations('issue.extras')
  const [local, setLocal] = useState<ReactionView[] | null>(null)
  const [base, setBase] = useState(reactions)
  if (base !== reactions) {
    setBase(reactions)
    setLocal(null)
  }
  const shown = local ?? reactions
  const groups = groupReactions(shown)
  const nameOf = (id: number) => members.find(member => member.id === id)?.name ?? t('someone')

  async function toggle(code: string) {
    const mine = shown.some(item => item.code === code && item.actorId === currentUserId)
    const next = mine
      ? shown.filter(item => !(item.code === code && item.actorId === currentUserId))
      : [...shown, { code, actorId: currentUserId }]
    setLocal(next)
    if (!(await onToggle(code, !mine))) setLocal(null)
  }

  return (
    <div className='flex flex-wrap items-center gap-1'>
      {groups.map(group => {
        const mine = group.actorIds.includes(currentUserId)
        const who = group.actorIds.map(nameOf).join(', ')
        return (
          <Toggle
            key={group.code}
            variant='outline'
            size='xs'
            className='rounded-full aria-pressed:border-primary aria-pressed:bg-primary/10'
            disabled={disabled}
            pressed={mine}
            onPressedChange={() => void toggle(group.code)}
            aria-label={t('reactedWith', { emoji: emojiFromCode(group.code), names: who })}
            title={who}
          >
            <span aria-hidden>{emojiFromCode(group.code)}</span>
            {group.actorIds.length}
          </Toggle>
        )
      })}
      {!disabled && (
        <Popover>
          <PopoverTrigger
            render={
              <Button
                variant='outline'
                size='icon-xs'
                className='rounded-full text-muted-foreground'
                aria-label={t('addReaction')}
                title={t('addReaction')}
              />
            }
          >
            <SmileyIcon className='size-3.5' />
          </PopoverTrigger>
          <PopoverContent className='w-auto flex-row gap-1 p-1.5' align='start'>
            {REACTION_CODES.map(code => (
              <Toggle
                key={code}
                className='px-0 text-lg aria-pressed:bg-primary/10'
                pressed={shown.some(item => item.code === code && item.actorId === currentUserId)}
                onPressedChange={() => void toggle(code)}
                aria-label={emojiFromCode(code)}
              >
                {emojiFromCode(code)}
              </Toggle>
            ))}
          </PopoverContent>
        </Popover>
      )}
    </div>
  )
}

/** Work item relations: blocked by, blocking, relates to, duplicate of. Other kinds stored by the API are listed too. */
export function RelationsSection({
  scope,
  issueId,
  relations,
  states,
  canEdit,
  request
}: {
  scope: Scope
  issueId: number
  relations: IssueDetailData['relations']
  states: StateOption[]
  canEdit: boolean
  request?: WidgetRequest | null
}) {
  const t = useTranslations('issue.extras')
  const { run } = useServerAction()
  const [adding, setAdding] = useState<string | null>(null)
  useWidgetRequest(request, 'relation', next => setAdding(next.kind ?? 'relates_to'))
  const kinds = [...new Set<string>([...ISSUE_RELATION_KINDS, ...relations.map(item => item.kind)])]
  const related = new Set(relations.map(item => item.issue.id))
  const relationSearch = useDetailIssueSearch(scope.slug, Number(scope.projectId), issueId, 'relation', adding !== null)
  const options = relationSearch.items.filter(item => item.id !== issueId && !related.has(item.id))
  const kindLabel = (kind: string) =>
    (ISSUE_RELATION_KINDS as readonly string[]).includes(kind)
      ? t(`relation.${kind as (typeof ISSUE_RELATION_KINDS)[number]}`)
      : kind.replace(/_/g, ' ')

  const dialog = (
    <WorkItemSearchDialog
      open={adding !== null}
      onOpenChange={open => {
        if (!open) {
          setAdding(null)
          relationSearch.setSearch('')
        }
      }}
      title={adding ? t('addRelation', { kind: kindLabel(adding) }) : ''}
      items={options.map(item => ({ value: String(item.id), label: item.label }))}
      onSearchChange={relationSearch.setSearch}
      onSelect={id => adding && run(() => addRelationAction(scope, issueId, adding, [Number(id)]))}
    />
  )
  if (!relations.length) return dialog

  return (
    <WidgetSection
      label={t('relations')}
      icon={<GraphIcon />}
      meta={relations.length}
      action={
        canEdit && (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button size='icon-xs' variant='ghost' aria-label={t('addRelationMenu')} title={t('addRelationMenu')} />
              }
            >
              <PlusIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end'>
              {(
                [
                  ['dependencies', ISSUE_DEPENDENCY_KINDS],
                  ['relationTypes', ISSUE_LINKED_KINDS]
                ] as const
              ).map(([group, groupKinds]) => (
                <DropdownMenuGroup key={group}>
                  <DropdownMenuLabel>{t(group)}</DropdownMenuLabel>
                  {groupKinds.map(kind => (
                    <DropdownMenuItem key={kind} onClick={() => setAdding(kind)}>
                      {kindLabel(kind)}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )
      }
    >
      {dialog}
      <div className='space-y-2'>
        {kinds.map(kind => {
          const items = relations.filter(item => item.kind === kind)
          if (!items.length) return null
          return (
            <div key={kind} className='space-y-1'>
              <p className='text-xs font-medium text-muted-foreground'>{kindLabel(kind)}</p>
              <ItemGroup render={<ul />} className='gap-0 rounded-lg border'>
                {items.map(({ issue }) => {
                  const state = states.find(item => item.id === issue.stateId)
                  const identifier = `${issue.projectIdentifier}-${issue.sequenceId}`
                  return (
                    <Item
                      render={<li />}
                      variant='row'
                      key={`${kind}-${issue.id}`}
                      className='group gap-2 py-1.5 flex-nowrap'
                    >
                      {state && <StateGroupIcon group={state.group} color={state.color} />}
                      <span className='w-16 shrink-0 font-mono text-xs text-muted-foreground'>{identifier}</span>
                      <Link
                        href={linkto.workItem(scope.slug, identifier)}
                        className='min-w-0 flex-1 truncate hover:underline'
                      >
                        {issue.name}
                      </Link>
                      {canEdit && (
                        <Button
                          size='icon-xs'
                          variant='ghost'
                          aria-label={t('removeRelation', { id: identifier })}
                          title={t('removeRelation', { id: identifier })}
                          className='opacity-0 group-focus-within:opacity-100 group-hover:opacity-100'
                          onClick={() => run(() => removeRelationAction(scope, issueId, issue.id))}
                        >
                          <XIcon />
                        </Button>
                      )}
                    </Item>
                  )
                })}
              </ItemGroup>
            </div>
          )
        })}
      </div>
    </WidgetSection>
  )
}

export function LinksSection({
  scope,
  issueId,
  links,
  canEdit,
  request
}: {
  scope: Scope
  issueId: number
  links: IssueLinkView[]
  canEdit: boolean
  request?: WidgetRequest | null
}) {
  const t = useTranslations('issue.extras')
  const [editing, setEditing] = useState<IssueLinkView | 'new' | null>(null)
  useWidgetRequest(request, 'link', () => setEditing('new'))
  const { run } = useServerAction()
  const hostOf = (url: string) => {
    try {
      return new URL(url).host
    } catch {
      return url
    }
  }
  if (!links.length && !editing) return null
  return (
    <WidgetSection
      label={t('links')}
      icon={<LinkSimpleIcon />}
      meta={links.length || undefined}
      action={
        canEdit && (
          <Button
            size='icon-xs'
            variant='ghost'
            aria-label={t('addLink')}
            title={t('addLink')}
            onClick={() => setEditing('new')}
          >
            <PlusIcon />
          </Button>
        )
      }
    >
      {editing && (
        <LinkForm
          initial={editing === 'new' ? null : editing}
          onCancel={() => setEditing(null)}
          onSubmit={(value, done) =>
            run(
              () =>
                editing === 'new'
                  ? createLinkAction(scope, issueId, value)
                  : updateLinkAction(scope, issueId, editing.id, value),
              () => {
                setEditing(null)
                done()
              }
            )
          }
        />
      )}
      {links.length > 0 && (
        <ItemGroup render={<ul />} className='gap-0 rounded-lg border'>
          {links.map(link => (
            <Item render={<li />} variant='row' key={link.id} className='group gap-2 py-1.5 flex-nowrap'>
              <LinkSimpleIcon className='shrink-0 text-muted-foreground' />
              <a
                href={link.url}
                target='_blank'
                rel='noopener noreferrer'
                className='min-w-0 flex-1 truncate hover:underline'
              >
                {link.title || link.url}
              </a>
              <span className='hidden truncate text-xs text-muted-foreground sm:inline'>{hostOf(link.url)}</span>
              {canEdit && (
                <div className='flex gap-1 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100'>
                  <Button
                    size='icon-xs'
                    variant='secondary'
                    aria-label={t('editLink')}
                    onClick={() => setEditing(link)}
                  >
                    <PencilSimpleIcon />
                  </Button>
                  <Button
                    size='icon-xs'
                    variant='destructive'
                    aria-label={t('deleteLink')}
                    onClick={() => run(() => deleteLinkAction(scope, issueId, link.id))}
                  >
                    <TrashIcon />
                  </Button>
                </div>
              )}
            </Item>
          ))}
        </ItemGroup>
      )}
    </WidgetSection>
  )
}

function LinkForm({
  initial,
  onCancel,
  onSubmit
}: {
  initial: IssueLinkView | null
  onCancel: () => void
  onSubmit: (value: { url: string; title: string | null }, done: () => void) => void
}) {
  const t = useTranslations('issue.extras')
  const tc = useTranslations('common')
  const [url, setUrl] = useState(initial?.url ?? '')
  const [title, setTitle] = useState(initial?.title ?? '')
  return (
    <form
      className='flex flex-wrap items-center gap-2 rounded-lg border p-2'
      onSubmit={event => {
        event.preventDefault()
        onSubmit({ url: url.trim(), title: title.trim() || null }, () => undefined)
      }}
    >
      <Input
        autoFocus
        required
        type='text'
        inputMode='url'
        aria-label={t('linkUrl')}
        placeholder='https://'
        maxLength={2048}
        value={url}
        onChange={event => setUrl(event.target.value)}
        className='min-w-48 flex-[2]'
      />
      <Input
        aria-label={t('linkTitle')}
        placeholder={t('linkTitle')}
        maxLength={255}
        value={title}
        onChange={event => setTitle(event.target.value)}
        className='min-w-32 flex-1'
      />
      <Button type='button' variant='secondary' onClick={onCancel}>
        {tc('cancel')}
      </Button>
      <Button type='submit' disabled={!url.trim()}>
        {tc('save')}
      </Button>
    </form>
  )
}

/**
 * Attachments upload in three steps: register the file, send the bytes to R2 through the Worker, then confirm. The
 * three calls go to the API; the page is refreshed afterwards.
 */
export function AttachmentsSection({
  scope,
  issueId,
  attachments,
  members,
  currentUserId,
  canEdit,
  isAdmin
}: {
  scope: Scope
  issueId: number
  attachments: IssueDetailData['attachments']
  members: MemberOption[]
  currentUserId: number
  canEdit: boolean
  isAdmin: boolean
}) {
  const t = useTranslations('issue.extras')
  const tc = useTranslations('common')
  const te = useTranslations('errors')
  const format = useFormatter()
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState<string[]>([])
  const [deleting, setDeleting] = useState<IssueDetailData['attachments'][number] | null>(null)
  const { pending, run } = useServerAction()

  async function upload(file: File) {
    if (file.size > ATTACHMENT_MAX_SIZE) return toast.error(t('tooLarge', { name: file.name }))
    setUploading(previous => [...previous, file.name])
    try {
      const base = attachmentApiPath(scope.slug, scope.projectId, issueId)
      const failed = async (response: Response) => {
        const body = (await response.json().catch(() => null)) as { error?: { code?: string } } | null
        const code = body?.error?.code
        throw new Error(
          code === 'VALIDATION_ERROR' || code === 'INVALID_FILE_TYPE'
            ? t('badType', { name: file.name })
            : code === 'FILE_TOO_LARGE'
              ? t('tooLarge', { name: file.name })
              : getErrorMessage(te, 'actionFailed')
        )
      }
      const created = await fetch(base, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: file.name, type: file.type || 'application/octet-stream', size: file.size })
      })
      if (!created.ok) await failed(created)
      const { uploadUrl, assetUrl } = (await created.json()) as { uploadUrl: string; assetUrl: string }
      const sent = await fetch(uploadUrl, { method: 'PUT', headers: { 'content-type': file.type }, body: file })
      if (!sent.ok) await failed(sent)
      const confirmed = await fetch(assetUrl, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ is_uploaded: true })
      })
      if (!confirmed.ok) await failed(confirmed)
      router.refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : getErrorMessage(te, 'actionFailed'))
    } finally {
      setUploading(previous => previous.filter(name => name !== file.name))
    }
  }

  const fileInput = canEdit && (
    <Input
      ref={input}
      id={attachmentInputId(issueId)}
      type='file'
      multiple
      hidden
      aria-label={t('addAttachment')}
      onChange={event => {
        for (const file of event.target.files ?? []) void upload(file)
        event.target.value = ''
      }}
    />
  )
  if (!attachments.length && !uploading.length) return fileInput || null

  return (
    <WidgetSection
      label={t('attachments')}
      icon={<PaperclipIcon />}
      meta={attachments.length || undefined}
      action={
        canEdit && (
          <Button
            size='icon-xs'
            variant='ghost'
            aria-label={t('addAttachment')}
            title={t('addAttachment')}
            onClick={() => input.current?.click()}
          >
            <PlusIcon />
          </Button>
        )
      }
    >
      {fileInput}
      {(attachments.length > 0 || uploading.length > 0) && (
        <ul className='grid gap-2 sm:grid-cols-2'>
          {attachments.map(asset => {
            const owner = members.find(member => member.id === asset.createdBy)
            const canDelete = canEdit && (asset.createdBy === currentUserId || isAdmin)
            return (
              <li key={asset.id} className='group flex items-center gap-2 rounded-lg border px-3 py-2'>
                <FileIcon className='size-6 shrink-0 text-muted-foreground' />
                <div className='min-w-0 flex-1'>
                  <a
                    href={attachmentApiPath(scope.slug, scope.projectId, issueId, asset.id)}
                    className='block truncate text-sm font-medium hover:underline'
                    download
                  >
                    {asset.name}
                  </a>
                  <p className='truncate text-xs text-muted-foreground'>
                    {formatFileSize(asset.size)} · {owner?.name ?? t('someone')} ·{' '}
                    {format.dateTime(new Date(asset.createdAt), { dateStyle: 'medium' })}
                  </p>
                </div>
                {/* A real link: Base UI's Button adds role='button' to non-native elements. */}
                <a
                  href={attachmentApiPath(scope.slug, scope.projectId, issueId, asset.id)}
                  download
                  aria-label={t('download', { name: asset.name })}
                  className={buttonVariants({ size: 'icon-xs', variant: 'ghost' })}
                >
                  <DownloadSimpleIcon />
                </a>
                {canDelete && (
                  <Button
                    size='icon-xs'
                    variant='destructive'
                    aria-label={t('deleteAttachment', { name: asset.name })}
                    onClick={() => setDeleting(asset)}
                  >
                    <TrashIcon />
                  </Button>
                )}
              </li>
            )
          })}
          {uploading.map(name => (
            <li key={`uploading-${name}`} className='flex items-center gap-2 rounded-lg border border-dashed px-3 py-2'>
              <FileIcon className='size-6 shrink-0 animate-pulse text-muted-foreground' />
              <span className='truncate text-sm text-muted-foreground'>{t('uploading', { name })}</span>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={open => !open && setDeleting(null)}
        title={t('deleteAttachment', { name: deleting?.name ?? '' })}
        confirmLabel={tc('delete')}
        pending={pending}
        onConfirm={() =>
          deleting &&
          run(
            () => deleteAttachmentAction(scope, issueId, deleting.id),
            () => setDeleting(null)
          )
        }
      />
    </WidgetSection>
  )
}
