import assert from 'node:assert/strict'
import { test } from 'vitest'
import { toDraft } from '../src/server/ai/planner'
import { aiCreateWorkItemsSchema } from '../src/types/ai/schema'

const lists = { members: [{ id: 3, name: 'An' }], labels: [{ id: 7, name: 'Bug' }] }

test('a proposal keeps only ids of the project and sensible dates', () => {
  const draft = toDraft(
    {
      name: '  Sửa lỗi đăng nhập  ',
      description: '- Kiểm tra **OAuth**\n- Thêm test',
      priority: 'urgent',
      assigneeIds: [3, 3, 99],
      labelIds: [7, 42],
      startDate: '2026-12-20',
      targetDate: '2026-12-18'
    },
    lists
  )
  assert.equal(draft.name, 'Sửa lỗi đăng nhập')
  assert.deepEqual([draft.assigneeIds, draft.labelIds], [[3], [7]])
  // A start after the due date is dropped; the due date stays.
  assert.deepEqual([draft.startDate, draft.targetDate], [null, '2026-12-18'])
  assert.match(draft.descriptionHtml ?? '', /<li>Kiểm tra <strong>OAuth<\/strong><\/li>/)
  // Raw HTML in the description stays text.
  assert.match(
    toDraft({ name: 'x', description: '<img src=x onerror=alert(1)>' }, lists).descriptionHtml ?? '',
    /&lt;img/
  )
  assert.deepEqual(toDraft({ name: 'x', targetDate: '2026-02-31x' as never }, lists).targetDate, null)
  const empty = toDraft({ name: 'Gọi khách hàng' }, lists)
  assert.deepEqual([empty.priority, empty.descriptionHtml, empty.assigneeIds], ['none', null, []])
})

test('created work items are checked again on the way back', () => {
  const item = {
    name: 'A',
    descriptionHtml: null,
    priority: 'low',
    assigneeIds: [],
    labelIds: [],
    startDate: null,
    targetDate: null
  }
  assert.ok(aiCreateWorkItemsSchema.safeParse({ workspaceSlug: 'ws', projectId: 1, items: [item] }).success)
  assert.ok(!aiCreateWorkItemsSchema.safeParse({ workspaceSlug: 'ws', projectId: 1, items: [] }).success)
  assert.ok(
    !aiCreateWorkItemsSchema.safeParse({ workspaceSlug: 'ws', projectId: 1, items: [{ ...item, priority: 'asap' }] })
      .success
  )
  assert.ok(
    !aiCreateWorkItemsSchema.safeParse({ workspaceSlug: 'ws', projectId: 1, items: Array(31).fill(item) }).success
  )
})
