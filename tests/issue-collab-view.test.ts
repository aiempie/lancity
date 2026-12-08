import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import { attachmentApiPath, emojiFromCode, formatFileSize, groupReactions } from '../src/lib/issue/collab'

describe('issue collaboration helpers', () => {
  it('turns upstream reaction codes into emoji and groups reactions by code', () => {
    assert.equal(emojiFromCode('128077'), '👍')
    assert.equal(emojiFromCode('9992'), '✈')
    assert.equal(emojiFromCode('bogus'), 'bogus')
    assert.deepEqual(
      groupReactions([
        { code: '128077', actorId: 1 },
        { code: '128078', actorId: 2 },
        { code: '128077', actorId: 3 }
      ]),
      [
        { code: '128077', actorIds: [1, 3] },
        { code: '128078', actorIds: [2] }
      ]
    )
  })

  it('builds attachment API paths and file sizes', () => {
    assert.equal(attachmentApiPath('acme', 7, 9), '/api/v1/workspaces/acme/projects/7/issues/9/attachments')
    assert.equal(attachmentApiPath('a b', 7, 9, 3), '/api/v1/workspaces/a%20b/projects/7/issues/9/attachments/3')
    assert.equal(formatFileSize(980), '980 B')
    assert.equal(formatFileSize(12_600), '12.3 kB')
    assert.equal(formatFileSize(4_300_000), '4.1 MB')
  })
})
