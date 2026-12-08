'use client'

import {
  ArrowsOutSimpleIcon,
  DotsThreeIcon,
  EyeSlashIcon,
  LockKeyIcon,
  LockSimpleIcon,
  LockSimpleOpenIcon,
  PaletteIcon,
  PushPinIcon,
  ShieldCheckIcon,
  ShieldIcon,
  TrashIcon
} from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useEffect, useRef, useState, type KeyboardEvent, type SyntheticEvent } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/custom/confirm-dialog'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useVaultError } from '@/components/vault/vault-dialogs'
import { useVault } from '@/components/vault/vault-provider'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { getErrorMessage } from '@/data/i18n/config'
import { useServerAction } from '@/hooks/use-server-action'
import { cn } from '@/lib/utils'
import { StaleCiphertextError } from '@/lib/vault/seen-versions'
import { deleteStickyAction, updateStickyAction } from '@/server/web/actions/home'
import { decryptStickyAction, saveEncryptedStickyAction } from '@/server/web/actions/vault'
import { STICKY_COLORS, type StickyColor, type StickyItem } from '@/types/issue/view-schema'
import { StickyEditor } from './sticky-editor'

export const stickyBackground = (color: StickyColor) => `var(--editor-colors-${color}-background)`

/**
 * Where a press does not start dragging a card on the stickies grid: controls, the text (editable or locked, so it
 * can be selected), the resize handles and anything in a portal (menus, popovers and dialogs opened from the card).
 */
export const STICKY_NO_DRAG =
  'button, a, input, textarea, select, .ProseMirror, .react-resizable-handle, [role="dialog"], [role="menu"], [role="listbox"]'

/** What the card changed, so a parent that keeps the list (search, layout) shows it after a remount. */
export type StickyPatch = Partial<
  Pick<StickyItem, 'html' | 'color' | 'locked' | 'pinned' | 'encrypted' | 'ciphertext' | 'cipherVersion'>
>

/** Pointer travel, in pixels, after which a press on the cover of an encrypted sticky is a drag, not a click. */
const CLICK_SLOP = 4

/**
 * A sticky note in the project's rich text editor, saved a second after the last edit, with a color, a lock and
 * delete. It opens in a dialog for more room. A locked sticky is read only until the user confirms they want to edit
 * it; the lock comes back when they click elsewhere or close the dialog. The card fills its parent: on the stickies
 * page (`board`) that is a grid cell the user drags and resizes, and the card can be pinned to it.
 *
 * An encrypted sticky shows a gray cover with a padlock until it is opened: with the note vault open a click shows
 * it, otherwise the click asks for the note password. Its edits are encrypted in the browser before they are saved,
 * and hiding it (or locking the vault) drops the plain text. Saving does not refresh the page, so `onUpdate`
 * reports what changed.
 */
export function StickyCard({
  slug,
  sticky,
  board = false,
  className,
  onUpdate
}: {
  slug: string
  sticky: StickyItem
  board?: boolean
  className?: string
  onUpdate?: (patch: StickyPatch) => void
}) {
  const t = useTranslations('home')
  const tv = useTranslations('vault')
  const tc = useTranslations('common')
  const te = useTranslations('errors')
  const vaultError = useVaultError()
  const vault = useVault()
  const { pending, run } = useServerAction()
  const [encrypted, setEncrypted] = useState(sticky.encrypted)
  // The plain HTML; null while an encrypted sticky is not decrypted (or hidden again).
  const [html, setHtml] = useState<string | null>(sticky.encrypted ? null : sticky.html)
  const [color, setColor] = useState(sticky.color)
  const [locked, setLocked] = useState(sticky.locked)
  const [pinned, setPinned] = useState(sticky.pinned)
  // A locked sticky the user chose to edit anyway.
  const [unlocked, setUnlocked] = useState(false)
  const [warning, setWarning] = useState(false)
  const [expanded, setExpanded] = useState(false)
  // Bumped after the dialog edited the content, so the card's editor reads it again.
  const [round, setRound] = useState(0)
  // Bumped when a newer version arrives from the server, so a shown encrypted sticky decrypts it.
  const [generation, setGeneration] = useState(0)
  const [deleting, setDeleting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState<'idle' | 'saving' | 'saved'>('idle')
  const card = useRef<HTMLDivElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const latest = useRef<string | null>(null)
  const encryptedRef = useRef(sticky.encrypted)
  const version = useRef(sticky.cipherVersion)
  const cipher = useRef(sticky.ciphertext)
  const pressedAt = useRef<{ x: number; y: number } | null>(null)
  const canEdit = !locked || unlocked
  const shown = !encrypted || (vault.status === 'unlocked' && vault.revealed.has(sticky.id))

  const flush = async () => {
    clearTimeout(timer.current)
    const value = latest.current
    if (value === null) return
    latest.current = null
    setSaving('saving')
    if (!encryptedRef.current) {
      const result = await updateStickyAction(slug, sticky.id, { description_html: value })
      if (!result.ok) toast.error(getErrorMessage(te, result.error))
      setSaving(result.ok ? 'saved' : 'idle')
      return
    }
    try {
      const base = version.current
      const ciphertext = await vault.encrypt(sticky.id, base + 1, value)
      const result = await saveEncryptedStickyAction(slug, sticky.id, { ciphertext, baseVersion: base })
      if (!result.ok) {
        toast.error(getErrorMessage(te, result.error))
        return setSaving('idle')
      }
      version.current = result.data.cipherVersion
      cipher.current = ciphertext
      vault.remember(sticky.id, version.current)
      onUpdate?.({ ciphertext, cipherVersion: version.current })
      setSaving('saved')
    } catch (error) {
      toast.error(vaultError(error))
      setSaving('idle')
    }
  }
  const flushRef = useRef(flush)
  useEffect(() => {
    flushRef.current = flush
  })
  useEffect(() => () => void flushRef.current(), [])

  // Drop the plain text when hidden (adjusted while rendering). Pending edits are saved by the vault before a lock.
  const [wasShown, setWasShown] = useState(shown)
  if (wasShown !== shown) {
    setWasShown(shown)
    if (!shown && encrypted) {
      setHtml(null)
      setExpanded(false)
    }
  }
  // Decrypt when shown.
  useEffect(() => {
    if (!encrypted || !shown) return
    let cancelled = false
    void vault
      .decrypt({ id: sticky.id, cipherVersion: version.current, ciphertext: cipher.current })
      .then(text => !cancelled && setHtml(text))
      .catch(error => {
        if (cancelled) return
        toast.error(error instanceof StaleCiphertextError ? tv('staleSticky') : vaultError(error))
        vault.hide(sticky.id)
      })
    return () => {
      cancelled = true
    }
    // `vault` changes on every reveal; only showing or hiding this sticky matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [encrypted, shown, sticky.id, generation])
  useEffect(() => {
    if (encrypted && shown) return vault.registerFlush(() => flushRef.current())
  }, [encrypted, shown, vault])
  // A newer version from the server (a refreshed list after a restore, or encryption turned off for all) wins over
  // what this card holds; the card's own saves never make the server's version newer than its own.
  useEffect(() => {
    if (sticky.cipherVersion <= version.current) return
    version.current = sticky.cipherVersion
    cipher.current = sticky.ciphertext
    encryptedRef.current = sticky.encrypted
    latest.current = null
    setEncrypted(sticky.encrypted)
    setHtml(sticky.encrypted ? null : sticky.html)
    setRound(value => value + 1)
    setGeneration(value => value + 1)
  }, [sticky.cipherVersion, sticky.ciphertext, sticky.encrypted, sticky.html])

  const change = (next: string) => {
    setHtml(next)
    onUpdate?.({ html: next })
    latest.current = next
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void flushRef.current(), 1000)
  }
  /** Save other fields at once; `revert` undoes the optimistic change when the server refuses it. */
  const save = (patch: Record<string, unknown>, revert?: () => void) =>
    void updateStickyAction(slug, sticky.id, patch).then(result => {
      if (result.ok) return
      toast.error(getErrorMessage(te, result.error))
      revert?.()
    })

  // A click elsewhere in the app locks the sticky again. Editor menus and dialogs open in portals outside the app
  // shell, so using them keeps it open.
  useEffect(() => {
    if (!unlocked || expanded) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null
      if (!target || card.current?.contains(target) || !target.closest('[data-slot="sidebar-wrapper"]')) return
      void flushRef.current()
      setUnlocked(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [unlocked, expanded])

  /** Show an encrypted sticky: at once with the vault open, else after the note password. */
  const reveal = async () => {
    if (!(await vault.requestUnlock())) return false
    vault.reveal(sticky.id)
    return true
  }
  const hide = async () => {
    await flushRef.current()
    vault.hide(sticky.id)
  }
  const toggleEncryption = async () => {
    if (busy) return
    setBusy(true)
    try {
      if (encryptedRef.current) {
        if (html === null) return
        await flushRef.current()
        const result = await decryptStickyAction(slug, sticky.id, { html, baseVersion: version.current })
        if (!result.ok) return void toast.error(getErrorMessage(te, result.error))
        version.current = result.data.cipherVersion
        cipher.current = null
        encryptedRef.current = false
        setEncrypted(false)
        vault.hide(sticky.id)
        onUpdate?.({ encrypted: false, ciphertext: null, cipherVersion: version.current, html })
        return void toast.success(tv('decrypted'))
      }
      const ready = vault.status === 'none' ? await vault.requestSetup() : await vault.requestUnlock()
      if (!ready) return
      await flushRef.current()
      const text = html ?? '<p></p>'
      const ciphertext = await vault.encrypt(sticky.id, version.current + 1, text)
      const result = await saveEncryptedStickyAction(
        slug,
        sticky.id,
        { ciphertext, baseVersion: version.current },
        { first: true }
      )
      if (!result.ok) return void toast.error(getErrorMessage(te, result.error))
      version.current = result.data.cipherVersion
      cipher.current = ciphertext
      encryptedRef.current = true
      vault.remember(sticky.id, version.current)
      vault.reveal(sticky.id)
      setEncrypted(true)
      onUpdate?.({ encrypted: true, ciphertext, cipherVersion: version.current, html: text })
      toast.success(tv('encrypted'), { description: tv('encryptedNotice') })
    } catch (error) {
      toast.error(vaultError(error))
    } finally {
      setBusy(false)
    }
  }

  const toggleLock = () => {
    const next = !locked
    setLocked(next)
    setUnlocked(false)
    onUpdate?.({ locked: next })
    save({ is_locked: next }, () => {
      setLocked(!next)
      onUpdate?.({ locked: !next })
    })
  }
  const togglePin = () => {
    const next = !pinned
    setPinned(next)
    onUpdate?.({ pinned: next })
    save({ is_pinned: next }, () => {
      setPinned(!next)
      onUpdate?.({ pinned: !next })
    })
  }
  const pickColor = (next: StickyColor) => {
    const previous = color
    setColor(next)
    onUpdate?.({ color: next })
    save({ background_color: next }, () => {
      setColor(previous)
      onUpdate?.({ color: previous })
    })
  }
  const expand = async () => {
    if (!shown && !(await reveal())) return
    void flushRef.current()
    setExpanded(true)
  }
  const closeDialog = () => {
    void flushRef.current()
    setExpanded(false)
    setUnlocked(false)
    setRound(value => value + 1)
  }
  // React sends events from portals (the dialogs and popovers below) through this card. Stop them here, so the grid
  // cell around the card does not start a drag from a press inside a dialog.
  const keepPortalEvents = (event: SyntheticEvent) => {
    if (!(event.target instanceof Node) || !event.currentTarget.contains(event.target)) event.stopPropagation()
  }

  const status = (
    <span aria-live='polite' className='min-w-0 flex-1 truncate text-xs text-muted-foreground'>
      {saving === 'saving' ? t('saving') : saving === 'saved' ? t('saved') : ''}
    </span>
  )
  const lockButton = (
    <Button
      size='icon-sm'
      variant='ghost'
      aria-label={t('lockSticky')}
      title={t('lockSticky')}
      aria-pressed={locked}
      className={cn(locked && 'text-foreground')}
      onClick={toggleLock}
    >
      {locked ? <LockSimpleIcon weight='fill' /> : <LockSimpleOpenIcon />}
    </Button>
  )
  const hideButton = encrypted && shown && (
    <Button
      size='icon-sm'
      variant='ghost'
      aria-label={tv('hideSticky')}
      title={tv('hideSticky')}
      onClick={() => void hide()}
    >
      <EyeSlashIcon />
    </Button>
  )
  const encryptLabel = encrypted ? tv('decryptSticky') : tv('encryptSticky')
  // Turning encryption off needs the plain text, so an encrypted sticky has to be shown first.
  const canToggleEncryption = !busy && (!encrypted || html !== null)
  // Seldom used actions: buttons when the card is wide enough, a "more" menu when it is not.
  const secondary = 'hidden @[17rem]/footer:inline-flex'

  return (
    <div
      ref={card}
      data-sticky-id={sticky.id}
      data-sticky-color={color}
      data-locked={locked || undefined}
      data-pinned={pinned || undefined}
      data-encrypted={encrypted || undefined}
      className={cn('flex flex-col gap-1 rounded-lg border p-3', !shown && 'border-2', className)}
      style={
        shown
          ? { background: stickyBackground(color) }
          : { background: stickyBackground('gray'), borderColor: `var(--editor-colors-${color}-text)` }
      }
      onMouseDown={keepPortalEvents}
      onTouchStart={keepPortalEvents}
    >
      {!shown ? (
        <div
          role='button'
          tabIndex={0}
          aria-label={tv('revealSticky')}
          className='relative flex min-h-0 flex-1 cursor-pointer items-center justify-center overflow-hidden rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring'
          onPointerDown={event => {
            pressedAt.current = { x: event.clientX, y: event.clientY }
          }}
          onClick={event => {
            const from = pressedAt.current
            if (from && Math.hypot(event.clientX - from.x, event.clientY - from.y) > CLICK_SLOP) return
            void reveal()
          }}
          onKeyDown={event => {
            if (event.key !== 'Enter' && event.key !== ' ') return
            event.preventDefault()
            void reveal()
          }}
        >
          {/* Nothing of the content is known before decryption: these lines only stand for it. */}
          <div aria-hidden className='absolute inset-0 space-y-2.5 p-1 blur-[3px]'>
            {['w-3/4', 'w-full', 'w-5/6', 'w-2/3', 'w-11/12', 'w-1/2'].map(width => (
              <div key={width} className={cn('h-2.5 rounded-full bg-foreground/15', width)} />
            ))}
          </div>
          <LockKeyIcon aria-hidden weight='fill' className='relative size-8 text-muted-foreground' />
        </div>
      ) : html === null ? (
        <div className='flex min-h-0 flex-1 items-center justify-center text-xs text-muted-foreground'>
          {tv('decrypting')}
        </div>
      ) : (
        <StickyBody
          key={`${round}-${canEdit}`}
          id={`sticky-${sticky.id}`}
          html={html}
          canEdit={canEdit}
          autofocus={unlocked && !expanded}
          onChange={change}
          onLockedEdit={() => setWarning(true)}
          onBlur={() => void flushRef.current()}
        />
      )}
      <div className='@container/footer flex items-center gap-1'>
        {status}
        {hideButton}
        {lockButton}
        <Button
          size='icon-sm'
          variant='ghost'
          aria-label={t('openSticky')}
          title={t('openSticky')}
          onClick={() => void expand()}
        >
          <ArrowsOutSimpleIcon />
        </Button>
        {board && (
          <Button
            size='icon-sm'
            variant='ghost'
            aria-label={t('pinSticky')}
            title={t('pinSticky')}
            aria-pressed={pinned}
            className={cn(secondary, pinned && 'text-foreground')}
            onClick={togglePin}
          >
            <PushPinIcon weight={pinned ? 'fill' : 'regular'} />
          </Button>
        )}
        <Popover>
          <PopoverTrigger
            render={
              <Button
                size='icon-sm'
                variant='ghost'
                aria-label={t('stickyColor')}
                title={t('stickyColor')}
                className={secondary}
              >
                <PaletteIcon />
              </Button>
            }
          />
          <PopoverContent align='end' className='w-auto p-2'>
            <ToggleGroup
              aria-label={t('stickyColor')}
              className='grid grid-cols-4 gap-1.5'
              value={[color]}
              onValueChange={([next]) => next && pickColor(next)}
            >
              {STICKY_COLORS.map(key => (
                <ToggleGroupItem
                  key={key}
                  value={key}
                  aria-label={t(`color.${key}`)}
                  title={t(`color.${key}`)}
                  className='size-7 border aria-pressed:ring-2 aria-pressed:ring-primary'
                  style={{ background: stickyBackground(key) }}
                />
              ))}
            </ToggleGroup>
          </PopoverContent>
        </Popover>
        <Button
          size='icon-sm'
          variant='ghost'
          aria-label={encryptLabel}
          title={encryptLabel}
          aria-pressed={encrypted}
          disabled={!canToggleEncryption}
          className={cn(secondary, encrypted && 'text-foreground')}
          onClick={() => void toggleEncryption()}
        >
          {encrypted ? <ShieldCheckIcon weight='fill' /> : <ShieldIcon />}
        </Button>
        <Button
          size='icon-sm'
          variant='ghost'
          aria-label={t('deleteSticky')}
          title={t('deleteSticky')}
          className={secondary}
          onClick={() => setDeleting(true)}
        >
          <TrashIcon />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                size='icon-sm'
                variant='ghost'
                aria-label={tc('more')}
                title={tc('more')}
                className='@[17rem]/footer:hidden'
              >
                <DotsThreeIcon />
              </Button>
            }
          />
          <DropdownMenuContent align='end'>
            {board && (
              <DropdownMenuCheckboxItem checked={pinned} onCheckedChange={togglePin}>
                <PushPinIcon />
                {t('pinSticky')}
              </DropdownMenuCheckboxItem>
            )}
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <PaletteIcon />
                {t('stickyColor')}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuRadioGroup value={color} onValueChange={value => pickColor(value as StickyColor)}>
                  {STICKY_COLORS.map(key => (
                    <DropdownMenuRadioItem key={key} value={key}>
                      <span className='size-3.5 rounded-full border' style={{ background: stickyBackground(key) }} />
                      {t(`color.${key}`)}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuItem disabled={!canToggleEncryption} onClick={() => void toggleEncryption()}>
              {encrypted ? <ShieldCheckIcon /> : <ShieldIcon />}
              {encryptLabel}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant='destructive' onClick={() => setDeleting(true)}>
              <TrashIcon />
              {t('deleteSticky')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <Dialog open={expanded && html !== null} onOpenChange={open => !open && closeDialog()}>
        <DialogContent
          className='flex h-[min(48rem,calc(100svh-4rem))] flex-col gap-3 sm:max-w-3xl'
          style={{ background: stickyBackground(color) }}
        >
          <DialogTitle className='sr-only'>{t('stickyText')}</DialogTitle>
          {html !== null && (
            <StickyBody
              key={String(canEdit)}
              id={`sticky-${sticky.id}-dialog`}
              html={html}
              canEdit={canEdit}
              autofocus={unlocked}
              onChange={change}
              onLockedEdit={() => setWarning(true)}
              onBlur={() => void flushRef.current()}
              className='pr-6'
            />
          )}
          <div className='flex items-center gap-1'>
            {status}
            {lockButton}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={warning} onOpenChange={setWarning}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('lockedTitle')}</DialogTitle>
            <DialogDescription>{t('lockedDescription')}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant='secondary' onClick={() => setWarning(false)}>
              {tc('cancel')}
            </Button>
            <Button
              onClick={() => {
                setWarning(false)
                setUnlocked(true)
              }}
            >
              {t('editAnyway')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={t('deleteSticky')}
        description={t('deleteStickyDescription')}
        confirmLabel={tc('delete')}
        pending={pending}
        onConfirm={() =>
          run(
            () => deleteStickyAction(slug, sticky.id),
            () => setDeleting(false)
          )
        }
      />
    </div>
  )
}

/** Whether a key press would change the text: a character, or a key that deletes or breaks a line. */
const isEditKey = (event: KeyboardEvent<HTMLElement>) =>
  !event.ctrlKey &&
  !event.metaKey &&
  !event.altKey &&
  (event.key.length === 1 || ['Enter', 'Backspace', 'Delete'].includes(event.key))

/**
 * The editor of a sticky. While the sticky is locked the editor is read only, and text can still be selected (drag,
 * double or triple click) and copied. Only trying to change it asks first: typing, deleting, pasting, cutting,
 * dropping text or ticking a to-do. `focusout` bubbles, so leaving the editor saves at once.
 */
function StickyBody({
  id,
  html,
  canEdit,
  autofocus,
  onChange,
  onLockedEdit,
  onBlur,
  className
}: {
  id: string
  html: string
  canEdit: boolean
  autofocus: boolean
  onChange: (html: string) => void
  onLockedEdit: () => void
  onBlur: () => void
  className?: string
}) {
  const t = useTranslations('home')
  const editAttempt = (event: SyntheticEvent) => {
    if (canEdit) return
    event.preventDefault()
    onLockedEdit()
  }
  return (
    <div
      role='group'
      aria-label={canEdit ? t('stickyText') : t('lockedHint')}
      // Read-only text cannot take focus; the wrapper does, so typing into a locked sticky reaches the handlers below.
      tabIndex={canEdit ? undefined : 0}
      className={cn(
        'min-h-0 flex-1 overflow-y-auto rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className
      )}
      onBlur={onBlur}
      onClickCapture={event => {
        // A read-only to-do checkbox would still toggle: that is an edit.
        if (!canEdit && event.target instanceof HTMLInputElement && event.target.type === 'checkbox') {
          event.stopPropagation()
          editAttempt(event)
        }
      }}
      onKeyDown={event => {
        if (canEdit) return
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
          // Select this sticky's text, not the whole page.
          const content = event.currentTarget.querySelector('.ProseMirror')
          if (!content) return
          event.preventDefault()
          window.getSelection()?.selectAllChildren(content)
        } else if (isEditKey(event)) editAttempt(event)
      }}
      onPaste={editAttempt}
      onCut={editAttempt}
      onDrop={editAttempt}
    >
      <StickyEditor
        id={id}
        initialValue={html}
        editable={canEdit}
        autofocus={autofocus}
        placeholder={t('stickyPlaceholder')}
        onChange={onChange}
      />
    </div>
  )
}
