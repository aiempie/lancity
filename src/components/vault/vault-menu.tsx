'use client'

import {
  ArrowCounterClockwiseIcon,
  DownloadSimpleIcon,
  FingerprintIcon,
  KeyIcon,
  LockKeyIcon,
  ShieldSlashIcon,
  TrashIcon,
  UploadSimpleIcon,
  WarningIcon
} from '@phosphor-icons/react'
import { useFormatter, useTranslations } from 'next-intl'
import { useRef, useState, type FormEvent } from 'react'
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
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { backupFileName, openBackup, readBackup, BackupFormatError } from '@/lib/vault/backup'
import { unlockWithPassword, unlockWithRecovery } from '@/lib/vault/crypto'
import { PasskeyCancelledError, defaultPasskeyName } from '@/lib/vault/passkeys'
import { getErrorMessage } from '@/data/i18n/config'
import { useRouter } from '@/hooks/use-router'
import { createStickyAction } from '@/server/web/actions/home'
import { decryptStickyAction, saveEncryptedStickyAction } from '@/server/web/actions/vault'
import type { StickyColor, StickyItem } from '@/types/issue/view-schema'
import { MAX_VAULT_PASSKEYS, MIN_NOTE_PASSWORD, type BackupFile } from '@/types/vault/schema'
import { PasswordField, useNewPasswordCheck, useVaultError } from './vault-dialogs'
import { useVault } from './vault-provider'

type Dialogs = 'password' | 'passkeys' | 'restore' | 'delete' | 'reset' | null

/**
 * The note vault menu of the stickies page: create the vault, change its password, manage passkeys, back up and
 * restore the workspace's stickies, turn encryption off for all of them, and delete or reset the vault.
 * `stickies` is the page's current list (with the changes made since it loaded).
 */
export function VaultMenu({ slug, stickies }: { slug: string; stickies: StickyItem[] }) {
  const t = useTranslations('vault')
  const te = useTranslations('errors')
  const vaultError = useVaultError()
  const vault = useVault()
  const [dialog, setDialog] = useState<Dialogs>(null)
  const [busy, setBusy] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const [backup, setBackup] = useState<BackupFile | null>(null)
  const router = useRouter()
  const encrypted = stickies.filter(sticky => sticky.encrypted)

  const downloadBackup = async () => {
    if (!(await vault.requestUnlock())) return
    try {
      const content = await vault.backup(slug, stickies)
      const url = URL.createObjectURL(new Blob([JSON.stringify(content)], { type: 'application/json' }))
      const link = document.createElement('a')
      link.href = url
      link.download = backupFileName(slug)
      link.click()
      URL.revokeObjectURL(url)
      toast.success(t('backupDone', { count: content.stickies.length }))
    } catch (error) {
      toast.error(vaultError(error))
    }
  }

  /** Turn encryption off for every encrypted sticky of this workspace. */
  const decryptAll = async () => {
    if (!(await vault.requestUnlock())) return
    setBusy(true)
    let done = 0
    try {
      for (const sticky of encrypted) {
        const html = await vault.decrypt(sticky)
        const result = await decryptStickyAction(slug, sticky.id, { html, baseVersion: sticky.cipherVersion })
        if (!result.ok) throw new Error(getErrorMessage(te, result.error))
        done += 1
      }
      toast.success(t('decryptedAll', { count: done }))
      // The cards pick up the plain content from the refreshed list.
      router.refresh()
    } catch (error) {
      toast.error(error instanceof Error && !(error.name === 'WrongSecretError') ? error.message : vaultError(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant='secondary' disabled={busy}>
              <LockKeyIcon />
              {t('menu')}
            </Button>
          }
        />
        <DropdownMenuContent align='end'>
          {vault.status === 'none' ? (
            <>
              <DropdownMenuItem onClick={() => void vault.requestSetup()}>
                <LockKeyIcon />
                {t('createVault')}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => file.current?.click()}>
                <UploadSimpleIcon />
                {t('restore')}
              </DropdownMenuItem>
            </>
          ) : (
            <>
              {vault.status === 'locked' && (
                <DropdownMenuItem onClick={() => void vault.requestUnlock()}>
                  <LockKeyIcon />
                  {t('unlock')}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => setDialog('password')}>
                <KeyIcon />
                {t('changePassword')}
              </DropdownMenuItem>
              {vault.passkeySupport && (
                <DropdownMenuItem onClick={() => setDialog('passkeys')}>
                  <FingerprintIcon />
                  {t('passkeys')}
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => void downloadBackup()}>
                <DownloadSimpleIcon />
                {t('backup')}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => file.current?.click()}>
                <UploadSimpleIcon />
                {t('restore')}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled={encrypted.length === 0} onClick={() => void decryptAll()}>
                <ShieldSlashIcon />
                {t('decryptAll')}
              </DropdownMenuItem>
              <DropdownMenuItem variant='destructive' onClick={() => setDialog('delete')}>
                <TrashIcon />
                {t('deleteVault')}
              </DropdownMenuItem>
              <DropdownMenuItem variant='destructive' onClick={() => setDialog('reset')}>
                <WarningIcon />
                {t('resetVault')}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <input
        ref={file}
        type='file'
        accept='application/json,.json'
        className='hidden'
        onChange={async event => {
          const picked = event.target.files?.[0]
          event.target.value = ''
          if (!picked) return
          try {
            setBackup(await readBackup(picked))
            setDialog('restore')
          } catch (error) {
            toast.error(error instanceof BackupFormatError ? t('backupInvalid') : vaultError(error))
          }
        }}
      />
      {dialog === 'password' && <ChangePasswordDialog onClose={() => setDialog(null)} />}
      {dialog === 'passkeys' && <PasskeysDialog onClose={() => setDialog(null)} />}
      {dialog === 'restore' && backup && (
        <RestoreDialog
          slug={slug}
          backup={backup}
          onClose={() => {
            setDialog(null)
            setBackup(null)
          }}
        />
      )}
      <ConfirmDialog
        open={dialog === 'delete'}
        onOpenChange={open => !open && setDialog(null)}
        title={t('deleteVaultTitle')}
        description={t('deleteVaultDescription')}
        confirmLabel={t('deleteVault')}
        pending={busy}
        onConfirm={async () => {
          setBusy(true)
          try {
            await vault.deleteVault()
            toast.success(t('vaultDeleted'))
            setDialog(null)
          } catch (error) {
            toast.error(vaultError(error))
          } finally {
            setBusy(false)
          }
        }}
      />
      {dialog === 'reset' && <ResetVaultDialog slug={slug} onClose={() => setDialog(null)} />}
    </>
  )
}

function ChangePasswordDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations('vault')
  const vaultError = useVaultError()
  const checkNew = useNewPasswordCheck()
  const vault = useVault()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const problem = !current ? t('enterPassword') : checkNew(next, confirm)
    if (problem) return setError(problem)
    setBusy(true)
    setError(null)
    try {
      await vault.changePassword(current, next)
      toast.success(t('passwordChanged'))
      onClose()
    } catch (caught) {
      setError(vaultError(caught))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open onOpenChange={open => !open && !busy && onClose()}>
      <DialogContent className='sm:max-w-md'>
        <form onSubmit={submit} className='space-y-4'>
          <DialogHeader>
            <DialogTitle>{t('changePassword')}</DialogTitle>
            <DialogDescription>{t('changePasswordDescription')}</DialogDescription>
          </DialogHeader>
          <PasswordField
            id='vault-current'
            label={t('currentPassword')}
            value={current}
            onChange={setCurrent}
            autoFocus
          />
          <PasswordField
            id='vault-next'
            label={t('newPassword')}
            value={next}
            onChange={setNext}
            autoComplete='new-password'
            hint={t('passwordHint', { min: MIN_NOTE_PASSWORD })}
          />
          <PasswordField
            id='vault-next-confirm'
            label={t('confirmPassword')}
            value={confirm}
            onChange={setConfirm}
            autoComplete='new-password'
          />
          {error && (
            <p role='alert' className='text-sm text-destructive'>
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type='button' variant='secondary' disabled={busy} onClick={onClose}>
              {t('cancel')}
            </Button>
            <Button type='submit' disabled={busy}>
              {busy ? t('working') : t('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function PasskeysDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations('vault')
  const format = useFormatter()
  const vaultError = useVaultError()
  const vault = useVault()
  const [name, setName] = useState(defaultPasskeyName)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const passkeys = vault.record?.passkeys ?? []
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!password) return setError(t('enterPassword'))
    setBusy(true)
    setError(null)
    try {
      await vault.addPasskey(password, name.trim() || defaultPasskeyName())
      toast.success(t('passkeyAdded'))
      setPassword('')
      setName(defaultPasskeyName())
    } catch (caught) {
      if (!(caught instanceof PasskeyCancelledError)) setError(vaultError(caught))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open onOpenChange={open => !open && !busy && onClose()}>
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{t('passkeys')}</DialogTitle>
          <DialogDescription>{t('passkeysDescription')}</DialogDescription>
        </DialogHeader>
        {passkeys.length > 0 ? (
          <ul className='divide-y rounded-md border'>
            {passkeys.map(passkey => (
              <li key={passkey.id} className='flex items-center gap-2 px-3 py-2 text-sm'>
                <FingerprintIcon className='size-4 shrink-0 text-muted-foreground' />
                <span className='min-w-0 flex-1'>
                  <span className='block truncate font-medium'>{passkey.name}</span>
                  <span className='text-xs text-muted-foreground'>
                    {format.dateTime(new Date(passkey.createdAt), { dateStyle: 'medium' })}
                  </span>
                </span>
                <Button
                  size='icon-sm'
                  variant='destructive'
                  aria-label={t('removePasskey', { name: passkey.name })}
                  onClick={() =>
                    void vault
                      .removePasskey(passkey.id)
                      .then(() => toast.success(t('passkeyRemoved')))
                      .catch(caught => toast.error(vaultError(caught)))
                  }
                >
                  <TrashIcon />
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className='text-sm text-muted-foreground'>{t('noPasskeys')}</p>
        )}
        {passkeys.length < MAX_VAULT_PASSKEYS && (
          <form onSubmit={submit} className='space-y-3 border-t pt-4'>
            <div className='space-y-1.5'>
              <Label htmlFor='vault-passkey-name'>{t('passkeyName')}</Label>
              <Input
                id='vault-passkey-name'
                value={name}
                maxLength={64}
                onChange={event => setName(event.target.value)}
              />
            </div>
            <PasswordField id='vault-passkey-password' label={t('password')} value={password} onChange={setPassword} />
            {error && (
              <p role='alert' className='text-sm text-destructive'>
                {error}
              </p>
            )}
            <Button type='submit' disabled={busy}>
              <FingerprintIcon />
              {busy ? t('working') : t('addPasskey')}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

/**
 * Restore a backup into this workspace: open it with its own note password or recovery code (it may come from an
 * earlier vault), then create each sticky again, the same kind it was. Encrypted ones are encrypted again with the
 * current vault, under their new ids. Existing stickies are left as they are.
 */
function RestoreDialog({ slug, backup, onClose }: { slug: string; backup: BackupFile; onClose: () => void }) {
  const t = useTranslations('vault')
  const te = useTranslations('errors')
  const vaultError = useVaultError()
  const vault = useVault()
  const [mode, setMode] = useState<'password' | 'recovery'>('password')
  const [secret, setSecret] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()
  const encryptedCount = backup.stickies.filter(sticky => sticky.encrypted).length

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!secret.trim()) return setError(mode === 'password' ? t('enterPassword') : t('enterRecoveryCode'))
    setBusy(true)
    setError(null)
    try {
      const key =
        mode === 'password'
          ? await unlockWithPassword(backup.vault, secret)
          : await unlockWithRecovery(backup.vault, secret)
      const entries = await openBackup(key, backup)
      // Encrypted stickies need the current vault, open.
      if (encryptedCount > 0) {
        const ready = vault.status === 'none' ? await vault.requestSetup() : await vault.requestUnlock()
        if (!ready) return
      }
      let done = 0
      for (const entry of entries) {
        setProgress(t('restoring', { done, total: entries.length }))
        const created = await createStickyAction(slug, {
          description_html: entry.encrypted ? '<p></p>' : entry.html,
          background_color: entry.color as StickyColor,
          is_locked: entry.locked,
          is_pinned: entry.pinned,
          ...(entry.w && entry.h ? { w: entry.w, h: entry.h } : {})
        })
        if (!created.ok) throw new Error(getErrorMessage(te, created.error))
        if (entry.encrypted) {
          const ciphertext = await vault.encrypt(created.data, 1, entry.html)
          const saved = await saveEncryptedStickyAction(
            slug,
            created.data,
            { ciphertext, baseVersion: 0 },
            { first: true }
          )
          if (!saved.ok) throw new Error(getErrorMessage(te, saved.error))
          vault.remember(created.data, saved.data.cipherVersion)
        }
        done += 1
      }
      toast.success(t('restored', { count: done }))
      // Encrypting after the create did not refresh the page: fetch the final list.
      router.refresh()
      onClose()
    } catch (caught) {
      setError(
        caught instanceof Error && caught.message && caught.name === 'Error' ? caught.message : vaultError(caught)
      )
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  return (
    <Dialog open onOpenChange={open => !open && !busy && onClose()}>
      <DialogContent className='sm:max-w-md'>
        <form onSubmit={submit} className='space-y-4'>
          <DialogHeader>
            <DialogTitle>{t('restoreTitle')}</DialogTitle>
            <DialogDescription>
              {t('restoreDescription', { count: backup.stickies.length, encrypted: encryptedCount })}
            </DialogDescription>
          </DialogHeader>
          {mode === 'password' ? (
            <PasswordField
              id='vault-restore-password'
              label={t('backupPassword')}
              value={secret}
              onChange={setSecret}
              autoFocus
            />
          ) : (
            <div className='space-y-1.5'>
              <Label htmlFor='vault-restore-code'>{t('recoveryCode')}</Label>
              <Input
                id='vault-restore-code'
                value={secret}
                autoFocus
                autoComplete='off'
                spellCheck={false}
                className='font-mono uppercase'
                onChange={event => setSecret(event.target.value)}
              />
            </div>
          )}
          {progress && <p className='text-sm text-muted-foreground'>{progress}</p>}
          {error && (
            <p role='alert' className='text-sm text-destructive'>
              {error}
            </p>
          )}
          <DialogFooter className='items-center sm:justify-between'>
            <Button
              type='button'
              variant='link'
              className='px-0'
              onClick={() => {
                setMode(mode === 'password' ? 'recovery' : 'password')
                setSecret('')
                setError(null)
              }}
            >
              {mode === 'password' ? t('useRecoveryCode') : t('usePassword')}
            </Button>
            <div className='flex gap-2'>
              <Button type='button' variant='secondary' disabled={busy} onClick={onClose}>
                {t('cancel')}
              </Button>
              <Button type='submit' disabled={busy}>
                <ArrowCounterClockwiseIcon />
                {busy ? t('working') : t('restore')}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Delete the vault with every encrypted sticky, once the user typed the confirmation phrase. */
function ResetVaultDialog({ slug, onClose }: { slug: string; onClose: () => void }) {
  const t = useTranslations('vault')
  const vaultError = useVaultError()
  const vault = useVault()
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const phrase = t('resetPhrase')
  return (
    <Dialog open onOpenChange={open => !open && !busy && onClose()}>
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{t('resetVaultTitle')}</DialogTitle>
          <DialogDescription>{t('resetVaultDescription')}</DialogDescription>
        </DialogHeader>
        <div className='space-y-1.5'>
          <Label htmlFor='vault-reset-phrase'>{t('resetTypePhrase', { phrase })}</Label>
          <Input
            id='vault-reset-phrase'
            value={typed}
            autoComplete='off'
            onChange={event => setTyped(event.target.value)}
          />
        </div>
        <DialogFooter>
          <Button variant='secondary' disabled={busy} onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button
            variant='destructive'
            disabled={busy || typed.trim() !== phrase}
            onClick={async () => {
              setBusy(true)
              try {
                await vault.resetVault(slug)
                toast.success(t('vaultReset'))
                onClose()
              } catch (error) {
                toast.error(vaultError(error))
              } finally {
                setBusy(false)
              }
            }}
          >
            {t('resetVault')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
