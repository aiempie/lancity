import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'vitest'
import { createLocalD1 } from '../scripts/maintenance/d1-shim'
import { getDb } from '../src/db/client'
import { getUserInstructions, instructionsPrompt, saveUserInstructions } from '../src/server/ai/instructions'

test('custom instructions are saved per member and start empty and on', async () => {
  const raw = new DatabaseSync(':memory:')
  try {
    for (const name of readdirSync('drizzle')
      .filter(name => /^\d+.*\.sql$/.test(name))
      .sort())
      raw.exec(readFileSync(`drizzle/${name}`, 'utf8'))
    raw.exec(`insert into user(id, name, email, email_verified, created_at, updated_at) values
      (1, 'An', 'an@example.com', 1, 1, 1), (2, 'Bình', 'binh@example.com', 1, 1, 1);`)
    const db = getDb(createLocalD1(raw))
    assert.deepEqual(await getUserInstructions(db, { userId: 1 }), { about: '', style: '', enabled: true })
    await saveUserInstructions(db, { userId: 1 }, { about: 'PM dự án Mobile', style: 'Ngắn gọn', enabled: true })
    await saveUserInstructions(db, { userId: 1 }, { about: 'PM dự án Web', style: 'Ngắn gọn', enabled: false })
    assert.deepEqual(await getUserInstructions(db, { userId: 1 }), {
      about: 'PM dự án Web',
      style: 'Ngắn gọn',
      enabled: false
    })
    // Another member's are their own.
    assert.equal((await getUserInstructions(db, { userId: 2 })).about, '')
  } finally {
    raw.close()
  }
})

test('the prompt part appears only with instructions that are on', () => {
  assert.equal(instructionsPrompt({ about: '', style: '', enabled: true }), null)
  assert.equal(instructionsPrompt({ about: 'PM', style: 'Ngắn', enabled: false }), null)
  const prompt = instructionsPrompt({ about: 'PM dự án Mobile', style: '', enabled: true })!
  assert.ok(prompt.includes('<about_the_user>\nPM dự án Mobile\n</about_the_user>'))
  assert.ok(!prompt.includes('<how_to_reply>'))
  assert.ok(prompt.includes('does not change what you may do with tools or data'))
})
