import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { describe, it } from 'vitest'
import { getDb } from '../src/db/client'
import { createLocalD1 } from '../scripts/maintenance/d1-shim'
import { buildBackup, openBackup, readBackup, BackupFormatError } from '../src/lib/vault/backup'
import {
  UnsafeKdfError,
  WrongSecretError,
  assertKdf,
  createVault,
  decryptSticky,
  encryptSticky,
  generateRecoveryCode,
  normalizeRecoveryCode,
  pad,
  rewrapVault,
  unlockWithPassword,
  unlockWithPasskey,
  unlockWithRecovery,
  unpad,
  wrapDekForPasskey
} from '../src/lib/vault/crypto'
import {
  createSticky,
  getSticky,
  saveDecryptedSticky,
  saveEncryptedSticky,
  updateSticky
} from '../src/server/sticky/service'
import {
  addNoteVaultPasskey,
  createNoteVault,
  deleteNoteVault,
  getNoteVault,
  resetNoteVault,
  rewrapNoteVault
} from '../src/server/vault/service'
import type { StickyItem } from '../src/types/issue/view-schema'
import type { VaultRecord } from '../src/types/vault/schema'

const PASSWORD = 'mật khẩu ghi chú đủ dài'
const record = (vault: Awaited<ReturnType<typeof createVault>>['vault']): VaultRecord => ({
  ...vault,
  version: 0,
  passkeys: []
})

describe('note vault crypto', () => {
  it('unlocks with the password and the recovery code, and refuses wrong secrets', async () => {
    const { vault, recoveryCode } = await createVault(PASSWORD)
    assert.match(recoveryCode, /^([0-9A-HJKMNP-TV-Z]{5}-){4}[0-9A-HJKMNP-TV-Z]{5}$/)
    const byPassword = await unlockWithPassword(vault, PASSWORD)
    assert.equal(byPassword.extractable, false)
    const ciphertext = await encryptSticky(byPassword, 7, 1, '<p>bí mật</p>')
    const byRecovery = await unlockWithRecovery(vault, recoveryCode.toLowerCase().replace(/-/g, ' '))
    assert.equal(await decryptSticky(byRecovery, 7, 1, ciphertext), '<p>bí mật</p>')
    await assert.rejects(unlockWithPassword(vault, 'sai mật khẩu rồi nhé'), WrongSecretError)
    await assert.rejects(unlockWithRecovery(vault, generateRecoveryCode()), WrongSecretError)
  })

  it('binds the ciphertext to the sticky id and its version', async () => {
    const { dek } = await createVault(PASSWORD)
    const ciphertext = await encryptSticky(dek, 7, 3, '<p>v3</p>')
    assert.equal(await decryptSticky(dek, 7, 3, ciphertext), '<p>v3</p>')
    await assert.rejects(decryptSticky(dek, 8, 3, ciphertext), WrongSecretError)
    await assert.rejects(decryptSticky(dek, 7, 4, ciphertext), WrongSecretError)
    await assert.rejects(decryptSticky(dek, 7, 2, ciphertext), WrongSecretError)
    const tampered = ciphertext.slice(0, 30) + (ciphertext[30] === 'A' ? 'B' : 'A') + ciphertext.slice(31)
    await assert.rejects(decryptSticky(dek, 7, 3, tampered), WrongSecretError)
  })

  it('pads the plaintext to a multiple of 256 bytes', async () => {
    const short = pad(new TextEncoder().encode('{"html":"a"}'))
    assert.equal(short.length, 256)
    assert.equal(new TextDecoder().decode(unpad(short)), '{"html":"a"}')
    assert.equal(pad(new Uint8Array(253)).length, 512)
    const { dek } = await createVault(PASSWORD)
    const a = await encryptSticky(dek, 1, 1, '<p>a</p>')
    const b = await encryptSticky(dek, 1, 1, `<p>${'b'.repeat(150)}</p>`)
    assert.equal(a.length, b.length)
  })

  it('changes the password without touching the notes', async () => {
    const { vault, dek, recoveryCode } = await createVault(PASSWORD)
    const ciphertext = await encryptSticky(dek, 1, 1, '<p>giữ nguyên</p>')
    const next = await rewrapVault(vault, { password: PASSWORD }, 'mật khẩu mới cũng dài')
    const moved = { ...vault, kdf: next.kdf, wrappedDek: next.wrappedDek }
    await assert.rejects(unlockWithPassword(moved, PASSWORD), WrongSecretError)
    assert.equal(
      await decryptSticky(await unlockWithPassword(moved, 'mật khẩu mới cũng dài'), 1, 1, ciphertext),
      '<p>giữ nguyên</p>'
    )
    assert.equal(
      await decryptSticky(await unlockWithRecovery(moved, recoveryCode), 1, 1, ciphertext),
      '<p>giữ nguyên</p>'
    )
    const recovered = await rewrapVault(moved, { recoveryCode }, 'sau khi khôi phục mã')
    assert.equal(await decryptSticky(recovered.dek, 1, 1, ciphertext), '<p>giữ nguyên</p>')
  })

  it('wraps the data key for a passkey PRF output', async () => {
    const { vault } = await createVault(PASSWORD)
    const extractable = await unlockWithPassword(vault, PASSWORD, true)
    const prf = crypto.getRandomValues(new Uint8Array(32))
    const wrapped = await wrapDekForPasskey(extractable, prf, 'credential-id-0001')
    const key = await unlockWithPasskey(wrapped, prf, 'credential-id-0001')
    assert.equal(await decryptSticky(key, 2, 1, await encryptSticky(extractable, 2, 1, '<p>pk</p>')), '<p>pk</p>')
    await assert.rejects(
      unlockWithPasskey(wrapped, crypto.getRandomValues(new Uint8Array(32)), 'credential-id-0001'),
      WrongSecretError
    )
    await assert.rejects(unlockWithPasskey(wrapped, prf, 'another-credential'), WrongSecretError)
    await assert.rejects(unlockWithPasskey(wrapped, new Uint8Array(16), 'credential-id-0001'), WrongSecretError)
  })

  it('refuses unsafe key derivation parameters', () => {
    const salt = 'AAAAAAAAAAAAAAAAAAAAAA=='
    const safe = { name: 'argon2id' as const, salt, memoryKiB: 65536, iterations: 3, parallelism: 1 }
    assert.doesNotThrow(() => assertKdf(safe))
    for (const bad of [
      { memoryKiB: 1024 },
      { memoryKiB: 1024 * 1024 },
      { iterations: 1 },
      { iterations: 100 },
      { parallelism: 8 },
      { salt: 'AAAA' }
    ])
      assert.throws(() => assertKdf({ ...safe, ...bad }), UnsafeKdfError)
  })

  it('reads recovery codes with look-alike characters', () => {
    assert.equal(normalizeRecoveryCode('abcde-OIL12'), 'ABCDE01112')
  })
})

describe('backup', () => {
  const sticky = (patch: Partial<StickyItem>): StickyItem => ({
    id: 1,
    html: '<p>thường</p>',
    color: 'green',
    updatedAt: new Date().toISOString(),
    sortOrder: 1,
    locked: false,
    pinned: true,
    box: { w: 4, h: 9 },
    encrypted: false,
    ciphertext: null,
    cipherVersion: 0,
    ...patch
  })

  it('keeps every sticky encrypted and brings each back the same kind', async () => {
    const { vault, dek, recoveryCode } = await createVault(PASSWORD)
    const secret = await encryptSticky(dek, 2, 5, '<p>đã mã hoá</p>')
    const file = await buildBackup(dek, record(vault), 'ws', [
      sticky({}),
      sticky({ id: 2, html: '<p></p>', encrypted: true, ciphertext: secret, cipherVersion: 5, locked: true })
    ])
    const text = JSON.stringify(file)
    assert.ok(!text.includes('thường') && !text.includes('đã mã hoá'))
    const read = await readBackup(new Blob([text]))
    const opened = await openBackup(await unlockWithRecovery(read.vault, recoveryCode), read)
    assert.deepEqual(
      opened.map(({ id, encrypted, html, locked, pinned, w, h, color }) => ({
        id,
        encrypted,
        html,
        locked,
        pinned,
        w,
        h,
        color
      })),
      [
        { id: 1, encrypted: false, html: '<p>thường</p>', locked: false, pinned: true, w: 4, h: 9, color: 'green' },
        { id: 2, encrypted: true, html: '<p>đã mã hoá</p>', locked: true, pinned: true, w: 4, h: 9, color: 'green' }
      ]
    )
    const other = await createVault(PASSWORD)
    await assert.rejects(openBackup(other.dek, read), WrongSecretError)
  })

  it('rejects damaged files and weak key derivation parameters', async () => {
    await assert.rejects(readBackup(new Blob(['not json'])), BackupFormatError)
    await assert.rejects(readBackup(new Blob(['{"format":"other"}'])), BackupFormatError)
    const { vault, dek } = await createVault(PASSWORD)
    const file = await buildBackup(dek, record(vault), 'ws', [])
    const weak = { ...file, vault: { ...file.vault, kdf: { ...file.vault.kdf, memoryKiB: 1024 } } }
    await assert.rejects(readBackup(new Blob([JSON.stringify(weak)])), UnsafeKdfError)
  })
})

/** In-memory database with every migration, a workspace and two users. */
function openDb() {
  const raw = new DatabaseSync(':memory:')
  for (const name of readdirSync('drizzle')
    .filter(file => file.endsWith('.sql'))
    .sort())
    raw.exec(readFileSync(`drizzle/${name}`, 'utf8'))
  raw.exec(`PRAGMA foreign_keys = ON;
    INSERT INTO user(id,name,email,username,created_at,updated_at) VALUES (1,'A','a@example.com','a',1,1),(2,'B','b@example.com','b',1,1);
    INSERT INTO workspaces(id,name,slug,owner_id) VALUES(1,'Workspace','ws',1);
    INSERT INTO workspace_members(workspace_id,member_id,role) VALUES(1,1,20),(1,2,15);`)
  return { raw, db: getDb(createLocalD1(raw)) }
}

describe('note vault on the server', () => {
  const kdf = {
    name: 'argon2id' as const,
    salt: 'AAAAAAAAAAAAAAAAAAAAAA==',
    memoryKiB: 65536,
    iterations: 3,
    parallelism: 1
  }
  const key = 'A'.repeat(80)
  const owner = { userId: 1 }
  const ciphertext = 'C'.repeat(60)

  it('keeps one vault per user and refuses a rewrap from a stale copy', async () => {
    const { db } = openDb()
    await createNoteVault(db, owner, { kdf, wrappedDek: key, recoveryDek: key })
    await assert.rejects(createNoteVault(db, owner, { kdf, wrappedDek: key, recoveryDek: key }), {
      code: 'VAULT_EXISTS'
    })
    assert.deepEqual(await rewrapNoteVault(db, owner, { kdf, wrappedDek: 'B'.repeat(80), baseVersion: 0 }), {
      version: 1
    })
    await assert.rejects(rewrapNoteVault(db, owner, { kdf, wrappedDek: key, baseVersion: 0 }), {
      code: 'VAULT_CONFLICT'
    })
    await addNoteVaultPasskey(db, owner, {
      id: 'credential-id-0001',
      name: 'Mac',
      salt: 'S'.repeat(44),
      wrappedDek: key
    })
    await assert.rejects(
      addNoteVaultPasskey(db, owner, { id: 'credential-id-0001', name: 'Mac', salt: 'S'.repeat(44), wrappedDek: key }),
      { code: 'PASSKEY_EXISTS' }
    )
    const vault = await getNoteVault(db, owner)
    assert.equal(vault?.version, 1)
    assert.deepEqual(
      vault?.passkeys.map(passkey => passkey.id),
      ['credential-id-0001']
    )
    assert.equal(await getNoteVault(db, { userId: 2 }), null)
  })

  it('encrypts a sticky, wipes the plain content, and refuses stale or plain writes', async () => {
    const { raw, db } = openDb()
    await createNoteVault(db, owner, { kdf, wrappedDek: key, recoveryDek: key })
    const sticky = await createSticky(db, owner, 'ws', { description_html: '<p>tìm thấy</p>' })
    assert.equal(
      (
        raw
          .prepare(
            "SELECT count(*) AS n FROM search_values WHERE source_table = 'stickies' AND value LIKE '%tìm thấy%'"
          )
          .get() as { n: number }
      ).n,
      1
    )
    assert.deepEqual(
      await saveEncryptedSticky(
        db,
        owner,
        'ws',
        sticky.id,
        { ciphertext, baseVersion: 0 },
        { requireEncrypted: false }
      ),
      {
        cipherVersion: 1
      }
    )
    const row = await getSticky(db, owner, 'ws', sticky.id)
    assert.equal(row.isEncrypted, true)
    assert.equal(row.descriptionHtml, '<p></p>')
    assert.equal(row.descriptionStripped, null)
    assert.equal(
      (
        raw
          .prepare(
            "SELECT count(*) AS n FROM search_values WHERE source_table = 'stickies' AND value LIKE '%tìm thấy%'"
          )
          .get() as { n: number }
      ).n,
      0
    )
    await assert.rejects(
      saveEncryptedSticky(db, owner, 'ws', sticky.id, { ciphertext, baseVersion: 0 }, { requireEncrypted: true }),
      { code: 'STICKY_VERSION_CONFLICT' }
    )
    await assert.rejects(updateSticky(db, owner, 'ws', sticky.id, { description_html: '<p>x</p>' }), {
      code: 'STICKY_ENCRYPTED'
    })
    // Layout and color stay writable.
    await updateSticky(db, owner, 'ws', sticky.id, { background_color: 'pink' })
    assert.deepEqual(await saveDecryptedSticky(db, owner, 'ws', sticky.id, { html: '<p>lại rõ</p>', baseVersion: 1 }), {
      cipherVersion: 2
    })
    const plain = await getSticky(db, owner, 'ws', sticky.id)
    assert.equal(plain.isEncrypted, false)
    assert.equal(plain.ciphertext, null)
    assert.equal(plain.descriptionHtml, '<p>lại rõ</p>')
  })

  it('deletes a vault only without encrypted stickies, and a reset deletes them with it', async () => {
    const { db } = openDb()
    await createNoteVault(db, owner, { kdf, wrappedDek: key, recoveryDek: key })
    const secret = await createSticky(db, owner, 'ws', {})
    const plain = await createSticky(db, owner, 'ws', { description_html: '<p>rõ</p>' })
    const others = await createSticky(db, { userId: 2 }, 'ws', {})
    await saveEncryptedSticky(db, owner, 'ws', secret.id, { ciphertext, baseVersion: 0 }, { requireEncrypted: false })
    await saveEncryptedSticky(
      db,
      { userId: 2 },
      'ws',
      others.id,
      { ciphertext, baseVersion: 0 },
      { requireEncrypted: false }
    )
    await assert.rejects(deleteNoteVault(db, owner), { code: 'VAULT_HAS_NOTES' })
    await resetNoteVault(db, owner)
    assert.equal(await getNoteVault(db, owner), null)
    await assert.rejects(getSticky(db, owner, 'ws', secret.id), { code: 'STICKY_NOT_FOUND' })
    assert.equal((await getSticky(db, owner, 'ws', plain.id)).descriptionHtml, '<p>rõ</p>')
    assert.equal((await getSticky(db, { userId: 2 }, 'ws', others.id)).isEncrypted, true)
    await createNoteVault(db, owner, { kdf, wrappedDek: key, recoveryDek: key })
    await deleteNoteVault(db, owner)
    assert.equal(await getNoteVault(db, owner), null)
  })
})
