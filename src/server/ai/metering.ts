import { and, eq, sql } from 'drizzle-orm'
import { wrapLanguageModel, type LanguageModelMiddleware } from 'ai'
import { aiUsage } from '@/db/schema/ai'
import { calculateCostPico, isFree, reportedTokens, type PriceSnapshot, type ProviderUsage } from '@/server/ai/pricing'
import type { ProviderLanguageModel } from '@/server/ai/provider'
import { ServiceError } from '@/server/common/errors'
import type { AiProviderType, AiSlot, AiUsageStatus } from '@/types/ai/schema'
import type { LancityDb } from '@/types/database/schema'

/** How long an admitted call may stay `pending` before it no longer counts as running. */
const LEASE_MS = 5 * 60_000

/** Budget period: the calendar month in UTC, `YYYY-MM`. */
export const usagePeriod = (now = new Date()) => now.toISOString().slice(0, 7)

export type MeterContext = {
  db: LancityDb
  workspaceId: number
  agentId: number
  modelDbId: number
  userId: number
  slot: AiSlot
  modelId: string
  providerType: AiProviderType
  pricing: PriceSnapshot
  /** This agent's monthly budget in this workspace, in picodollars; null means no limit. */
  budgetPico: bigint | null
}

/** Record how a call ended; an image call passes how many images it made. */
export type Settle = (status: AiUsageStatus, usage?: ProviderUsage, made?: { images: number }) => Promise<void>

/**
 * Admit one model call. The usage row is inserted only while this month's cost of the agent in the workspace is below
 * the budget, in one statement, because D1 has no row locks. Free models (no price) are always admitted and add
 * nothing to the total. Concurrent calls admitted together can go slightly over the budget; each is still recorded.
 */
export async function admitCall(context: MeterContext, now = new Date()): Promise<Settle> {
  const callId = crypto.randomUUID()
  const period = usagePeriod(now)
  const unlimited = context.budgetPico === null || isFree(context.pricing)
  const budget = (context.budgetPico ?? BigInt(0)).toString()
  const admitted = await context.db.run(sql`insert into ai_usage
      (call_id, workspace_id, agent_id, model_db_id, user_id, slot, model_id, provider_type, period, status, pricing,
       lease_expires_at)
    select ${callId}, ${context.workspaceId}, ${context.agentId}, ${context.modelDbId}, ${context.userId}, ${context.slot},
      ${context.modelId}, ${context.providerType}, ${period}, 'pending', ${JSON.stringify(context.pricing)},
      ${now.getTime() + LEASE_MS}
    where ${unlimited ? 1 : 0} = 1 or (
      select coalesce(sum(cost_pico), 0) from ai_usage
      where workspace_id = ${context.workspaceId} and agent_id = ${context.agentId} and period = ${period}
    ) < cast(${budget} as integer)`)
  if (!admitted.meta.changes)
    throw new ServiceError(429, 'AI_BUDGET_EXCEEDED', 'This agent has used its monthly budget')

  let settled: Promise<void> | undefined
  return (status, usage, made) => {
    settled ??= (async () => {
      const tokens = { ...reportedTokens(usage), images: made?.images }
      await context.db
        .update(aiUsage)
        .set({
          // An image call is complete with its image count; a model call needs its token counts.
          status: status === 'completed' && tokens.incomplete && !made ? 'unknown' : status,
          inputTokens: tokens.inputTokens,
          nonCacheInputTokens: tokens.nonCacheInputTokens,
          cacheReadTokens: tokens.cacheReadTokens,
          cacheWriteTokens: tokens.cacheWriteTokens,
          outputTokens: tokens.outputTokens,
          costPico: Number(calculateCostPico(context.pricing, tokens)),
          completedAt: new Date()
        })
        .where(and(eq(aiUsage.callId, callId), eq(aiUsage.status, 'pending')))
    })()
    return settled
  }
}

/** Some providers attach partial usage to an error. Never estimate it. */
function errorUsage(error: unknown): ProviderUsage | undefined {
  if (!error || typeof error !== 'object' || !('usage' in error)) return undefined
  const usage = (error as { usage?: unknown }).usage
  return usage && typeof usage === 'object' ? (usage as ProviderUsage) : undefined
}

/**
 * Wrap a model so every provider call (each step of a tool loop included) is admitted against the budget first and
 * recorded with the usage the provider reports. Settling failures are logged, not thrown, so a reply already
 * generated still reaches the user.
 */
export function meterLanguageModel(model: ProviderLanguageModel, context: MeterContext): ProviderLanguageModel {
  const record = (settle: Settle, status: AiUsageStatus, usage?: ProviderUsage) =>
    settle(status, usage).catch(error => console.error('[ai-usage] could not record usage', error))
  const middleware: LanguageModelMiddleware = {
    specificationVersion: 'v4',
    wrapGenerate: async ({ doGenerate, params }) => {
      const settle = await admitCall(context)
      try {
        const result = await doGenerate()
        await record(settle, 'completed', result.usage as ProviderUsage)
        return result
      } catch (error) {
        await record(settle, params.abortSignal?.aborted ? 'aborted' : 'error', errorUsage(error))
        throw error
      }
    },
    wrapStream: async ({ doStream, params }) => {
      const settle = await admitCall(context)
      let result
      try {
        result = await doStream()
      } catch (error) {
        await record(settle, params.abortSignal?.aborted ? 'aborted' : 'error', errorUsage(error))
        throw error
      }
      let finished = false
      const observe = new TransformStream({
        async transform(part, controller) {
          const chunk = part as { type: string; usage?: unknown; error?: unknown }
          if (chunk.type === 'finish') {
            finished = true
            await record(settle, 'completed', chunk.usage as ProviderUsage)
          } else if (chunk.type === 'error') {
            finished = true
            await record(settle, 'error', errorUsage(chunk.error))
          }
          controller.enqueue(part)
        },
        async flush() {
          if (!finished) await record(settle, params.abortSignal?.aborted ? 'aborted' : 'unknown')
        },
        async cancel() {
          if (!finished) await record(settle, 'aborted')
        }
      })
      return { ...result, stream: result.stream.pipeThrough(observe) }
    }
  }
  return wrapLanguageModel({ model, middleware }) as ProviderLanguageModel
}
