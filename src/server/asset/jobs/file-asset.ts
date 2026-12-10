import { and, eq, inArray, isNotNull, isNull, lt, sql } from 'drizzle-orm'
import { getDb } from '@/db/client'
import { fileAssets } from '@/db/schema/content'
import { deleteFiles } from '@/server/asset/storage'
import { enqueueJob } from '@/server/common/jobs'
import { retentionDays, type InfraEnv } from '@/server/common/env'

export const DELETE_UNUPLOADED_FILE_ASSET = 'asset.delete_unuploaded'
export const PURGE_DELETED_FILE_ASSET = 'asset.purge_deleted'

const BATCH = 90
const MAX_BATCHES_PER_RUN = 10
const DAY_MS = 86_400_000

/**
 * PD-1135 `delete_unuploaded_file_asset`: soft delete the assets whose upload was never confirmed within
 * `UNUPLOADED_ASSET_DELETE_DAYS` (default 7), like upstream's soft deleting queryset, and drop any partial R2 object.
 * A run handles a bounded number of rows, then queues itself again, so a large backlog never exceeds the
 * subrequest limit of one invocation. Safe to retry.
 */
export async function deleteUnuploadedFileAsset(env: InfraEnv, now = Date.now()): Promise<number> {
  const db = getDb(env.DB)
  const cutoff = new Date(now - retentionDays(env.UNUPLOADED_ASSET_DELETE_DAYS, 7) * DAY_MS)
  let total = 0
  for (let batch = 0; batch < MAX_BATCHES_PER_RUN; batch++) {
    const rows = await db
      .select({ id: fileAssets.id, key: fileAssets.asset })
      .from(fileAssets)
      .where(and(lt(fileAssets.createdAt, cutoff), eq(fileAssets.isUploaded, false), isNull(fileAssets.deletedAt)))
      .limit(BATCH)
    if (!rows.length) return total
    if (env.ASSET_BUCKET)
      await deleteFiles(
        env.ASSET_BUCKET,
        rows.map(row => row.key)
      )
    await db
      .update(fileAssets)
      .set({ deletedAt: new Date(now), isDeleted: true })
      .where(
        inArray(
          fileAssets.id,
          rows.map(row => row.id)
        )
      )
    total += rows.length
  }
  await enqueueJob(env, { type: DELETE_UNUPLOADED_FILE_ASSET, delaySeconds: 60 })
  return total
}

/**
 * Lancity addition: soft deleted assets (editor image removed, attachment deleted, …) keep their R2 object so undo and
 * version restore still show the file. After `DELETED_ASSET_PURGE_DAYS` (default 7) without a restore, delete the R2
 * object and the row. Upstream never deletes these objects, and the generic hard delete (60 days) removes only rows,
 * which would leave the objects orphaned in R2.
 *
 * An object is kept when a live row still points at the same key. References to the asset (avatar, cover, logo) are
 * `on delete set null`. Bounded per run like `deleteUnuploadedFileAsset`, then queues itself again. Safe to retry: a
 * failed R2 delete keeps the rows for the next run.
 */
export async function purgeDeletedFileAssets(env: InfraEnv, now = Date.now()): Promise<number> {
  const db = getDb(env.DB)
  const cutoff = new Date(now - retentionDays(env.DELETED_ASSET_PURGE_DAYS, 7) * DAY_MS)
  let total = 0
  for (let batch = 0; batch < MAX_BATCHES_PER_RUN; batch++) {
    const rows = await db
      .select({
        id: fileAssets.id,
        key: fileAssets.asset,
        // Qualified by hand: drizzle drops the table name of a column in a single-table select.
        shared: sql<number>`exists (select 1 from file_assets live where live.asset = file_assets.asset
          and live.id != file_assets.id and live.deleted_at is null)`
      })
      .from(fileAssets)
      .where(and(isNotNull(fileAssets.deletedAt), lt(fileAssets.deletedAt, cutoff)))
      .orderBy(fileAssets.id)
      .limit(BATCH)
    if (!rows.length) return total
    const keys = rows.filter(row => !row.shared).map(row => row.key)
    if (env.ASSET_BUCKET && keys.length) await deleteFiles(env.ASSET_BUCKET, keys)
    await db.delete(fileAssets).where(
      inArray(
        fileAssets.id,
        rows.map(row => row.id)
      )
    )
    total += rows.length
  }
  await enqueueJob(env, { type: PURGE_DELETED_FILE_ASSET, delaySeconds: 60 })
  return total
}
