import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'vitest'
import { createLocalD1 } from '../scripts/maintenance/d1-shim'
import { getDb } from '../src/db/client'
import { querySidebarProjects } from '../src/server/project/queries'
import { listProjectsForMember } from '../src/server/project/service'
import { EUserRole } from '../src/types/permission/schema'

test('sidebar projects match visible active project fields and annotations for each workspace role', async () => {
  const sqlite = new DatabaseSync(':memory:')
  try {
    sqlite.exec(readFileSync('drizzle/0000_init.sql', 'utf8'))
    sqlite.exec(`
      insert into user(id, name, email, created_at, updated_at) values (1, 'User', 'user@example.test', 1, 1);
      insert into workspaces(id, name, slug, owner_id) values (1, 'Workspace', 'ws', 1), (2, 'Other', 'other', 1);
      insert into projects(id, name, identifier, workspace_id, network, archived_at, deleted_at, logo_props, cycle_view) values
        (1, 'Private joined', 'PJ', 1, 0, null, null, '{"icon":"star"}', 1),
        (2, 'Public', 'PU', 1, 2, null, null, '{}', 0),
        (3, 'Private', 'PR', 1, 0, null, null, '{}', 0),
        (4, 'Archived', 'AR', 1, 2, 100, null, '{}', 0),
        (5, 'Deleted', 'DE', 1, 2, null, 100, '{}', 0),
        (6, 'Other workspace', 'OW', 2, 2, null, null, '{}', 0),
        (7, 'Inactive membership', 'IM', 1, 0, null, null, '{}', 0);
      insert into project_members(project_id, workspace_id, member_id, role, is_active) values (1, 1, 1, 15, 1), (7, 1, 1, 20, 0);
      insert into user_favorites(entity_type, entity_identifier, project_id, user_id, workspace_id) values ('project', 1, 1, 1, 1);
    `)
    const db = getDb(createLocalD1(sqlite))
    const actor = { userId: 1 }
    const fields = [
      'id',
      'name',
      'identifier',
      'logoProps',
      'cycleView',
      'moduleView',
      'issueViewsView',
      'intakeView',
      'pageView',
      'isFavorite',
      'memberRole'
    ] as const
    for (const [role, expected] of [
      [EUserRole.ADMIN, [7, 3, 1, 2]],
      [EUserRole.MEMBER, [1, 2]],
      [EUserRole.GUEST, [1]]
    ] as const) {
      const sidebar = await querySidebarProjects(db, actor.userId, 1, role)
      const details = await listProjectsForMember(db, actor, { workspace: { id: 1 }, role })
      assert.deepEqual(
        sidebar.map(project => project.id),
        expected
      )
      assert.deepEqual(
        sidebar,
        details.map(project => Object.fromEntries(fields.map(field => [field, project[field]])))
      )
      assert.equal(sidebar.find(project => project.id === 1)?.isFavorite, true)
      assert.equal(sidebar.find(project => project.id === 1)?.memberRole, 15)
    }
    const sql = querySidebarProjects(db, 1, 1, EUserRole.ADMIN).toSQL().sql
    assert.doesNotMatch(sql, /deploy_boards|intake_issues|issue_sequences|project_user_properties/)
  } finally {
    sqlite.close()
  }
})
