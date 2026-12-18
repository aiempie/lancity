import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'vitest'
import { createLocalD1 } from '../scripts/maintenance/d1-shim'
import { getDb } from '../src/db/client'
import {
  listNotificationPage,
  listNotifications,
  markAllNotificationsRead,
  unreadNotificationCounts,
  unreadNotificationCountsForMember
} from '../src/server/notification/service'
import { notificationListQuerySchema, notificationMarkAllSchema } from '../src/types/notification/schema'

test('notification pages, unread counts and bulk read agree on snooze expiry and tab scope', async () => {
  const sqlite = new DatabaseSync(':memory:')
  try {
    sqlite.exec(readFileSync('drizzle/0000_init.sql', 'utf8'))
    sqlite.exec(`
      insert into user(id, name, email, created_at, updated_at) values (1, 'Owner', 'owner@example.test', 1, 1);
      insert into workspaces(id, name, slug, owner_id) values (1, 'Workspace', 'ws', 1);
      insert into workspace_members(workspace_id, member_id, role) values (1, 1, 20);
      insert into notifications(id, entity_identifier, entity_name, title, sender, receiver_id, workspace_id, snoozed_till, archived_at) values
        (1, 1, 'issue', 'ordinary', 'assigned', 1, 1, null, null),
        (2, 1, 'issue', 'exact expiry', 'assigned', 1, 1, 1000, null),
        (3, 1, 'issue', 'still snoozed', 'assigned', 1, 1, 1001, null),
        (4, 1, 'issue', 'mention', 'mentioned', 1, 1, 999, null),
        (5, 1, 'issue', 'archived after snooze', 'assigned', 1, 1, 999, 1000);
    `)
    const db = getDb(createLocalD1(sqlite))
    const actor = { userId: 1 }
    const now = new Date(1000)
    const inbox = notificationListQuerySchema.parse({})
    const snoozed = notificationListQuerySchema.parse({ snoozed: 'true' })
    const archived = notificationListQuerySchema.parse({ archived: 'true' })
    assert.deepEqual(
      (await listNotifications(db, actor, 'ws', inbox, now)).map(row => row.id),
      [1, 2]
    )
    const first = await listNotificationPage(db, actor, 'ws', inbox, { per_page: '1', cursor: '1:0:0' }, now)
    assert.equal(first.total_count, 2)
    const second = await listNotificationPage(db, actor, 'ws', inbox, { per_page: '1', cursor: first.next_cursor }, now)
    assert.equal((second.results as unknown[]).length, 1)
    assert.deepEqual(
      (await listNotifications(db, actor, 'ws', snoozed, now)).map(row => row.id),
      [3]
    )
    assert.deepEqual(
      (await listNotifications(db, actor, 'ws', archived, now)).map(row => row.id),
      [5]
    )
    assert.deepEqual(await unreadNotificationCounts(db, actor, 'ws', now), {
      total_unread_notifications_count: 2,
      mention_unread_notifications_count: 1
    })
    assert.deepEqual(
      await unreadNotificationCountsForMember(db, actor, { workspace: { id: 1 }, role: 20 }, now),
      await unreadNotificationCounts(db, actor, 'ws', now)
    )
    await assert.rejects(unreadNotificationCounts(db, { userId: 2 }, 'ws', now))
    await markAllNotificationsRead(db, actor, 'ws', notificationMarkAllSchema.parse({ mentioned: false }), now)
    assert.deepEqual(
      sqlite
        .prepare('select id from notifications where read_at is not null order by id')
        .all()
        .map(row => row.id),
      [1, 2]
    )
  } finally {
    sqlite.close()
  }
})
