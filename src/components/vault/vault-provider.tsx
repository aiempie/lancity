'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { buildBackup } from '@/lib/vault/backup'
import { VAULT_CHANNEL } from '@/lib/vault/channel'
import {
  WrongSecretError,
  createVault,
  decryptSticky,
  encryptSticky,
  rewrapVault,
  newPasskeySalt,
  unlockWithPasskey,
  unlockWithPassword,
  unlockWithRecovery,
  wrapDekForPasskey
} from '@/lib/vault/crypto'
import { watchIdle } from '@/lib/vault/idle'
import { createPasskey, getPasskeySecret, passkeysSupported } from '@/lib/vault/passkeys'
import { assertNotStale, rememberVersion } from '@/lib/vault/seen-versions'
import {
  addNoteVaultPasskeyAction,
  createNoteVaultAction,
  deleteNoteVaultAction,
  getNoteVaultAction,
  removeNoteVaultPasskeyAction,
  resetNoteVaultAction,
  rewrapNoteVaultAction
} from '@/server/web/actions/vault'
import type { ActionResult } from '@/types/common/schema'
import type { StickyItem } from '@/types/issue/view-schema'
import type { VaultRecord } from '@/types/vault/schema'
import { SetupVaultDialog, UnlockVaultDialog } from './vault-dialogs'
import { VaultActionError } from './vault-errors'

export { VaultActionError }

/** Idle time after which the vault locks itself (in every tab). */
const IDLE_LOCK_MS = 15 * 60 * 1000

export type VaultStatus = 'none' | 'locked' | 'unlocked'
export type VaultUser = { id: number; name: string; email: string }

async function unwrapResult<T>(promise: Promise<ActionResult<T>>): Promise<T> {
  const result = await promise
  if (!result.ok) throw new VaultActionError(result.error)
  return result.data
}

type VaultContextValue = {
  status: VaultStatus
  record: VaultRecord | null
  passkeySupport: boolean
  /** Encrypted stickies shown in the clear in this tab. */
  revealed: ReadonlySet<number>
  /** Ask for the note password (or a passkey, or the recovery code); true once the vault is open. */
  requestUnlock: () => Promise<boolean>
  /** Create the vault: a note password, then the recovery code to keep; true once it exists and is open. */
  requestSetup: () => Promise<boolean>
  reveal: (id: number) => void
  hide: (id: number) => void
  /** Hide every sticky and forget the key, here and in the other tabs; pending saves go out first. */
  lockAll: () => Promise<void>
  /** Save pending encrypted edits before a lock; returns the function that stops it. */
  registerFlush: (flush: () => Promise<void>) => () => void
  encrypt: (id: number, version: number, html: string) => Promise<string>
  /** Decrypt a sticky; an older version than this browser has seen throws `StaleCiphertextError`. */
  decrypt: (sticky: Pick<StickyItem, 'id' | 'cipherVersion' | 'ciphertext'>) => Promise<string>
  remember: (id: number, version: number) => void
  changePassword: (current: string, next: string) => Promise<void>
  recover: (code: string, next: string) => Promise<void>
  addPasskey: (password: string, name: string) => Promise<void>
  removePasskey: (id: string) => Promise<void>
  deleteVault: () => Promise<void>
  resetVault: (slug: string) => Promise<void>
  backup: (workspace: string, stickies: StickyItem[]) => ReturnType<typeof buildBackup>
}

const VaultContext = createContext<VaultContextValue | null>(null)

export function useVault() {
  const value = useContext(VaultContext)
  if (!value) throw new Error('useVault needs a VaultProvider')
  return value
}

/**
 * The user's note vault in this tab. The data key lives only in memory (a non-extractable `CryptoKey`): a new tab or
 * a reload asks for the note password again. The vault locks after 15 minutes without activity, and a lock in one
 * tab locks every tab. Locking hides every encrypted sticky, so their editors (and the plain text) go away.
 */
export function VaultProvider({
  user,
  initialRecord,
  children
}: {
  user: VaultUser
  initialRecord: VaultRecord | null
  children: ReactNode
}) {
  const [record, setRecord] = useState(initialRecord)
  const recordRef = useRef(initialRecord)
  const dek = useRef<CryptoKey | null>(null)
  const [unlocked, setUnlocked] = useState(false)
  const [revealed, setRevealed] = useState<ReadonlySet<number>>(new Set())
  const [passkeySupport, setPasskeySupport] = useState(false)
  const [dialog, setDialog] = useState<'unlock' | 'setup' | null>(null)
  const settle = useRef<((done: boolean) => void) | null>(null)
  const flushes = useRef(new Set<() => Promise<void>>())
  const channel = useRef<BroadcastChannel | null>(null)

  const status: VaultStatus = !record ? 'none' : unlocked ? 'unlocked' : 'locked'
  const keepRecord = useCallback((next: VaultRecord | null) => {
    recordRef.current = next
    setRecord(next)
  }, [])
  const open = useCallback((key: CryptoKey) => {
    dek.current = key
    setUnlocked(true)
  }, [])

  useEffect(() => {
    void passkeysSupported().then(setPasskeySupport)
  }, [])

  /** Forget the key and hide everything in this tab. */
  const lockHere = useCallback(async () => {
    await Promise.allSettled([...flushes.current].map(flush => flush()))
    dek.current = null
    setUnlocked(false)
    setRevealed(new Set())
  }, [])
  const lockAll = useCallback(async () => {
    channel.current?.postMessage('lock')
    await lockHere()
  }, [lockHere])

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return
    const next = new BroadcastChannel(VAULT_CHANNEL)
    next.onmessage = event => {
      if (event.data === 'lock') void lockHere()
    }
    channel.current = next
    return () => {
      next.close()
      channel.current = null
    }
  }, [lockHere])

  useEffect(() => {
    if (!unlocked) return
    return watchIdle(IDLE_LOCK_MS, () => void lockAll())
  }, [unlocked, lockAll])

  const finish = (done: boolean) => {
    setDialog(null)
    settle.current?.(done)
    settle.current = null
  }
  const ask = (which: 'unlock' | 'setup') =>
    new Promise<boolean>(resolve => {
      settle.current?.(false)
      settle.current = resolve
      setDialog(which)
    })
  const requestUnlock = useCallback(() => (dek.current ? Promise.resolve(true) : ask('unlock')), [])
  const requestSetup = useCallback(() => (recordRef.current ? requestUnlock() : ask('setup')), [requestUnlock])

  /** The latest copy from the server, before anything is wrapped again. */
  const latest = useCallback(async () => {
    const next = await unwrapResult(getNoteVaultAction())
    keepRecord(next)
    if (!next) throw new VaultActionError('vaultMissing')
    return next
  }, [keepRecord])

  const value = useMemo<VaultContextValue>(
    () => ({
      status,
      record,
      passkeySupport,
      revealed,
      requestUnlock,
      requestSetup,
      reveal: id => setRevealed(current => new Set(current).add(id)),
      hide: id =>
        setRevealed(current => {
          const next = new Set(current)
          next.delete(id)
          return next
        }),
      lockAll,
      registerFlush: flush => {
        flushes.current.add(flush)
        return () => void flushes.current.delete(flush)
      },
      encrypt: async (id, version, html) => {
        if (!dek.current) throw new WrongSecretError()
        return encryptSticky(dek.current, id, version, html)
      },
      decrypt: async sticky => {
        if (!dek.current || !sticky.ciphertext) throw new WrongSecretError()
        assertNotStale(user.id, sticky.id, sticky.cipherVersion)
        const html = await decryptSticky(dek.current, sticky.id, sticky.cipherVersion, sticky.ciphertext)
        rememberVersion(user.id, sticky.id, sticky.cipherVersion)
        return html
      },
      remember: (id, version) => rememberVersion(user.id, id, version),
      changePassword: async (current, next) => {
        const vault = await latest()
        const rewrapped = await rewrapVault(vault, { password: current }, next)
        const { version } = await unwrapResult(
          rewrapNoteVaultAction({ kdf: rewrapped.kdf, wrappedDek: rewrapped.wrappedDek, baseVersion: vault.version })
        )
        keepRecord({ ...vault, kdf: rewrapped.kdf, wrappedDek: rewrapped.wrappedDek, version })
        open(rewrapped.dek)
      },
      recover: async (code, next) => {
        const vault = await latest()
        const rewrapped = await rewrapVault(vault, { recoveryCode: code }, next)
        const { version } = await unwrapResult(
          rewrapNoteVaultAction({ kdf: rewrapped.kdf, wrappedDek: rewrapped.wrappedDek, baseVersion: vault.version })
        )
        keepRecord({ ...vault, kdf: rewrapped.kdf, wrappedDek: rewrapped.wrappedDek, version })
        open(rewrapped.dek)
      },
      addPasskey: async (password, name) => {
        const vault = await latest()
        // Check the password before anything is created on the device.
        const copy = await unlockWithPassword(vault, password, true)
        const salt = newPasskeySalt()
        const { id, prf } = await createPasskey({ name: user.email || user.name, displayName: user.name }, salt)
        const wrappedDek = await wrapDekForPasskey(copy, prf, id)
        // Prove the new copy unwraps before saving it.
        await unlockWithPasskey(wrappedDek, prf, id)
        const added = await unwrapResult(addNoteVaultPasskeyAction({ id, name, salt, wrappedDek }))
        keepRecord({ ...vault, passkeys: [...vault.passkeys.filter(passkey => passkey.id !== id), added] })
      },
      removePasskey: async id => {
        await unwrapResult(removeNoteVaultPasskeyAction(id))
        const vault = recordRef.current
        if (vault) keepRecord({ ...vault, passkeys: vault.passkeys.filter(passkey => passkey.id !== id) })
      },
      deleteVault: async () => {
        await unwrapResult(deleteNoteVaultAction())
        await lockAll()
        keepRecord(null)
      },
      resetVault: async slug => {
        await lockAll()
        await unwrapResult(resetNoteVaultAction(slug))
        keepRecord(null)
      },
      backup: async (workspace, stickies) => {
        const vault = recordRef.current
        if (!dek.current || !vault) throw new WrongSecretError()
        return buildBackup(dek.current, vault, workspace, stickies)
      }
    }),
    [status, record, passkeySupport, revealed, requestUnlock, requestSetup, lockAll, latest, keepRecord, open, user]
  )

  return (
    <VaultContext.Provider value={value}>
      {children}
      {dialog === 'unlock' && record && (
        <UnlockVaultDialog
          record={record}
          passkeySupport={passkeySupport}
          onPassword={async password => open(await unlockWithPassword(record, password))}
          onPasskey={async () => {
            const { id, prf } = await getPasskeySecret(record.passkeys)
            const passkey = record.passkeys.find(item => item.id === id)
            if (!passkey) throw new WrongSecretError()
            open(await unlockWithPasskey(passkey.wrappedDek, prf, id))
          }}
          onRecover={async (code, next) => {
            // Check the code first, so a wrong one never reaches the server.
            await unlockWithRecovery(record, code)
            await value.recover(code, next)
          }}
          onDone={finish}
        />
      )}
      {dialog === 'setup' && (
        <SetupVaultDialog
          onCreate={async password => {
            const created = await createVault(password)
            const { version } = await unwrapResult(createNoteVaultAction(created.vault))
            return {
              recoveryCode: created.recoveryCode,
              finish: () => {
                keepRecord({ ...created.vault, version, passkeys: [] })
                open(created.dek)
              }
            }
          }}
          onDone={finish}
        />
      )}
    </VaultContext.Provider>
  )
}
