import { hashPassword } from 'better-auth/crypto'
import { and, eq, isNull } from 'drizzle-orm'
import { existsSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { getDb } from '../../src/db/client'
import { account, user } from '../../src/db/schema/auth'
import { projectMembers, projects, workspaceMembers, workspaces } from '../../src/db/schema/workspace'
import { provisionUser } from '../../src/server/identity/onboarding'
import { isPasswordStrong } from '../../src/server/identity/password'
import { memberDefaults, userPropertyInsert } from '../../src/server/project/model-rules'
import { createProject } from '../../src/server/project/service'
import type { LancityDb } from '../../src/types/database/schema'
import { createLocalD1 } from '../maintenance/d1-shim'
import { createInstanceAdmin } from '../maintenance/create-instance-admin'

const USAGE = `Usage: pnpm db:seed:local [local D1 SQLite file]

Seeds three verified accounts into the local D1 database, plus a workspace and a project they share:
  superadmin@lancity.local  instance admin (God mode), owner and admin of the workspace and the project
  admin@lancity.local       admin of the workspace and the project
  user@lancity.local        member of the workspace and the project

Without a path it uses the only database in .cloudflare/state/v3/d1/. The password comes from SEED_PASSWORD
(default below). Running it again keeps existing accounts and their passwords and only adds what is missing.`

const DEFAULT_PASSWORD = 'admin123'
const WORKSPACE = { name: 'Lancity Demo', slug: 'lancity-demo' }
const PROJECT = { name: 'Demo', identifier: 'DEMO' }

const ACCOUNTS = [
  { key: 'superAdmin', email: 'superadmin@lancity.local', name: 'Super Admin', username: 'superadmin', role: 20 },
  { key: 'admin', email: 'admin@lancity.local', name: 'Admin', username: 'admin', role: 20 },
  { key: 'user', email: 'user@lancity.local', name: 'User', username: 'user', role: 15 }
] as const

/** The local D1 file Wrangler keeps for the `DB` binding (one per database ID). */
function findLocalD1() {
  const dir = resolve('.cloudflare/state/v3/d1/miniflare-D1DatabaseObject')
  const files = existsSync(dir)
    ? readdirSync(dir).filter(file => file.endsWith('.sqlite') && file !== 'metadata.sqlite')
    : []
  if (files.length !== 1)
    throw new Error(
      `Found ${files.length} local D1 databases in ${dir}. Run pnpm db:migrate:local first, or pass the file.`
    )
  return join(dir, files[0])
}

async function ensureUser(db: LancityDb, entry: (typeof ACCOUNTS)[number], passwordHash: string) {
  const [existing] = await db.select({ id: user.id }).from(user).where(eq(user.email, entry.email))
  if (existing) return { id: existing.id, created: false }
  const now = new Date()
  const [created] = await db
    .insert(user)
    .values({
      name: entry.name,
      email: entry.email,
      emailVerified: true,
      username: entry.username,
      displayUsername: entry.username,
      createdAt: now,
      updatedAt: now
    })
    .returning({ id: user.id })
  await db.insert(account).values({
    accountId: String(created.id),
    providerId: 'credential',
    userId: created.id,
    password: passwordHash,
    createdAt: now,
    updatedAt: now
  })
  // What Better Auth's user.create.after hook does on sign-up.
  await provisionUser(created.id, { passwordAutoset: false }, db)
  return { id: created.id, created: true }
}

/** The rows `createWorkspace` writes. The service itself reads instance settings from the Worker env. */
async function ensureWorkspace(db: LancityDb, ownerId: number) {
  const [existing] = await db.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.slug, WORKSPACE.slug))
  if (existing) return existing
  const [created] = await db
    .insert(workspaces)
    .values({ ...WORKSPACE, ownerId, createdById: ownerId, updatedById: ownerId })
    .returning({ id: workspaces.id })
  return created
}

async function ensureWorkspaceMember(db: LancityDb, workspaceId: number, memberId: number, role: number, by: number) {
  const where = and(
    eq(workspaceMembers.workspaceId, workspaceId),
    eq(workspaceMembers.memberId, memberId),
    isNull(workspaceMembers.deletedAt)
  )
  const [existing] = await db.select({ id: workspaceMembers.id }).from(workspaceMembers).where(where)
  if (existing) await db.update(workspaceMembers).set({ role, isActive: true, updatedById: by }).where(where)
  else await db.insert(workspaceMembers).values({ workspaceId, memberId, role, createdById: by, updatedById: by })
}

async function ensureProject(db: LancityDb, workspaceId: number, ownerId: number) {
  const [existing] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.workspaceId, workspaceId), eq(projects.identifier, PROJECT.identifier)))
  if (existing) return existing.id
  // The service queues a webhook event through the Worker env. Outside the Worker it logs that and goes on.
  const log = console.error
  console.error = (...args: unknown[]) => {
    if (!String(args[0]).includes('needs the Cloudflare Workers runtime')) log(...args)
  }
  try {
    const created = await createProject(db, { userId: ownerId }, WORKSPACE.slug, { ...PROJECT, network: 2 })
    return created.id
  } finally {
    console.error = log
  }
}

/** The rows `createProjectMember` writes, without its "added to project" email. */
async function ensureProjectMember(
  db: LancityDb,
  workspaceId: number,
  projectId: number,
  memberId: number,
  role: number,
  by: number
) {
  const where = and(
    eq(projectMembers.projectId, projectId),
    eq(projectMembers.memberId, memberId),
    isNull(projectMembers.deletedAt)
  )
  const [existing] = await db.select({ id: projectMembers.id }).from(projectMembers).where(where)
  if (existing) await db.update(projectMembers).set({ role, isActive: true, updatedById: by }).where(where)
  else
    await db
      .insert(projectMembers)
      .values({ workspaceId, projectId, memberId, role, ...memberDefaults(), createdById: by, updatedById: by })
  await userPropertyInsert(db, { projectId, userId: memberId, actorId: by })
}

async function main() {
  const [arg] = process.argv.slice(2)
  if (arg === '--help' || arg === '-h') return console.log(USAGE)
  const file = arg ? resolve(arg) : findLocalD1()
  if (!existsSync(file) || file.endsWith('metadata.sqlite'))
    throw new Error(`Not a local D1 database: ${file}\n\n${USAGE}`)

  const password = process.env.SEED_PASSWORD || DEFAULT_PASSWORD
  // if (!isPasswordStrong(password)) throw new Error('SEED_PASSWORD is too weak for Lancity sign-in rules')

  const raw = new DatabaseSync(file)
  raw.exec('pragma foreign_keys = on')
  const db = getDb(createLocalD1(raw))
  try {
    const passwordHash = await hashPassword(password)
    const ids = {} as Record<(typeof ACCOUNTS)[number]['key'], number>
    for (const entry of ACCOUNTS) {
      const result = await ensureUser(db, entry, passwordHash)
      ids[entry.key] = result.id
      console.log(`${result.created ? 'created' : 'kept   '} ${entry.email} (id ${result.id})`)
    }

    createInstanceAdmin(raw, ACCOUNTS[0].email, 'Lancity')
    console.log(`instance admin: ${ACCOUNTS[0].email}`)

    const workspace = await ensureWorkspace(db, ids.superAdmin)
    for (const entry of ACCOUNTS)
      await ensureWorkspaceMember(db, workspace.id, ids[entry.key], entry.role, ids.superAdmin)
    console.log(`workspace: /${WORKSPACE.slug}`)

    const projectId = await ensureProject(db, workspace.id, ids.superAdmin)
    for (const entry of ACCOUNTS)
      await ensureProjectMember(db, workspace.id, projectId, ids[entry.key], entry.role, ids.superAdmin)
    console.log(`project: ${PROJECT.identifier} (id ${projectId})`)

    console.log(`\nPassword for new accounts: ${process.env.SEED_PASSWORD ? '(SEED_PASSWORD)' : DEFAULT_PASSWORD}`)
  } finally {
    raw.close()
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
