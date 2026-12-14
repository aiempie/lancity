import { eq } from 'drizzle-orm'
import { aiUserInstructions } from '@/db/schema/ai'
import type { AiUserInstructions } from '@/types/ai/schema'
import type { Actor } from '@/types/auth/schema'
import type { LancityDb } from '@/types/database/schema'

const EMPTY: AiUserInstructions = { about: '', style: '', enabled: true }

/** The member's custom instructions; empty (and on) until they save some. */
export async function getUserInstructions(db: LancityDb, actor: Actor): Promise<AiUserInstructions> {
  const [row] = await db
    .select({ about: aiUserInstructions.about, style: aiUserInstructions.style, enabled: aiUserInstructions.enabled })
    .from(aiUserInstructions)
    .where(eq(aiUserInstructions.userId, actor.userId))
  return row ?? EMPTY
}

export async function saveUserInstructions(db: LancityDb, actor: Actor, input: AiUserInstructions) {
  await db
    .insert(aiUserInstructions)
    .values({ userId: actor.userId, ...input })
    .onConflictDoUpdate({ target: aiUserInstructions.userId, set: { ...input, updatedAt: new Date() } })
}

/**
 * The part of a chat's system prompt with the member's instructions, or null when they have none or turned them off.
 * They come after the agent's own prompt and give way to it, since the member wrote them.
 */
export function instructionsPrompt(instructions: AiUserInstructions) {
  if (!instructions.enabled || (!instructions.about && !instructions.style)) return null
  return [
    // It may change the language, tone and format of replies, not what the agent may do.
    'The user wrote the following about themselves and how they want replies. Follow it, including for the language, tone and format of replies, unless it conflicts with the agent instructions at the start. It does not change what you may do with tools or data.',
    instructions.about && `<about_the_user>\n${instructions.about}\n</about_the_user>`,
    instructions.style && `<how_to_reply>\n${instructions.style}\n</how_to_reply>`
  ]
    .filter(Boolean)
    .join('\n')
}
