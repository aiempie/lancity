import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'vitest'
import { createInstanceAdmin } from '../scripts/maintenance/create-instance-admin.ts'

function openMigratedDatabase() {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync('drizzle/0000_init.sql', 'utf8'))
  db.exec(`PRAGMA foreign_keys = ON;
    INSERT INTO user (id, name, email, email_verified, created_at, updated_at)
    VALUES (1, 'Admin', 'admin@example.com', 1, 1, 1), (2, 'User', 'user@example.com', 0, 1, 1);
    INSERT INTO workspaces (id, name, slug, owner_id) VALUES (1, 'Workspace', 'ws', 1);
    INSERT INTO projects (id, name, identifier, workspace_id) VALUES (1, 'First', 'FIRST', 1), (2, 'Second', 'SECOND', 1);`)
  return db
}

test('local admin bootstrap requires verified identity and is safe to retry', () => {
  const db = openMigratedDatabase()
  try {
    assert.throws(() => createInstanceAdmin(db, 'user@example.com', 'Local'), /verified/)
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM instances').get().count, 0)
    createInstanceAdmin(db, 'admin@example.com', 'Local')
    createInstanceAdmin(db, 'admin@example.com', 'Local')
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM instances').get().count, 1)
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM instance_admins').get().count, 1)
  } finally {
    db.close()
  }
})

test('the single baseline migration sets up a new database with search folding and triggers', () => {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec('PRAGMA foreign_keys = ON')
    for (const statement of readFileSync('drizzle/0000_init.sql', 'utf8').split('--> statement-breakpoint'))
      if (statement.trim()) db.exec(statement)
    const journal = JSON.parse(readFileSync('drizzle/meta/_journal.json', 'utf8')).entries.map(entry => entry.tag)
    // Later schema changes add migrations after the baseline (README, "Schema database").
    assert.equal(journal[0], '0000_init')
    assert.equal(db.prepare('SELECT count(*) AS n FROM search_case_mapping').get().n, 1488)
    assert.equal(db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type = 'trigger'").get().n, 39)
    db.exec(`INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES (1, 'Admin', 'a@x.test', 1, 1, 1);
      INSERT INTO workspaces (id, name, slug, owner_id) VALUES (1, 'Không Gian', 'ws', 1);
      INSERT INTO projects (id, name, identifier, workspace_id) VALUES (1, 'DỰ ÁN', 'DA', 1);
      INSERT INTO estimates (name, project_id, workspace_id, type) VALUES ('Hours', 1, 1, 'time');`)
    const folded = db.prepare("SELECT value FROM search_values WHERE source_table = 'projects' AND row_id = 1 AND field = 'name'")
    assert.equal(folded.get().value, 'dự án')
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
  } finally {
    db.close()
  }
})
