import type { z } from 'zod'
import type { Actor } from '@/types/auth/schema'
import type { LancityDb } from '@/types/database/schema'

/** Who calls a function and where: every function runs with the member's own permissions. */
export type AiFunctionContext = {
  db: LancityDb
  actor: Actor
  workspaceSlug: string
  /** The project picked in the chat, used when the model leaves `projectId` out. */
  projectId: number | null
}

/**
 * A Lancity function an agent can call. `read` functions run at once; `write` functions wait for the member's
 * approval. `description` and the input schema are sent to the model, in English like the rest of the prompt.
 */
export type AiFunction<Input = unknown> = {
  name: string
  kind: 'read' | 'write'
  description: string
  inputSchema: z.ZodType<Input>
  execute: (context: AiFunctionContext, input: Input) => Promise<unknown>
}

/** Define a function with its input type taken from the schema. */
export const defineFunction = <Schema extends z.ZodType>(definition: {
  name: string
  kind: 'read' | 'write'
  description: string
  inputSchema: Schema
  execute: (context: AiFunctionContext, input: z.infer<Schema>) => Promise<unknown>
}) => definition as AiFunction

/** The project to act on: the one the model named, else the chat's project. */
export function projectOf(context: AiFunctionContext, projectId?: number) {
  const id = projectId ?? context.projectId
  if (!id) throw new Error('No project given. Ask the user which project, or call list_projects.')
  return id
}

/** A shorter view of long text for the model (descriptions, comments, pages). */
export const clip = (text: string, max = 8000) => (text.length > max ? `${text.slice(0, max)}…` : text)

/** A field of a row that may come in camelCase or the API's snake_case. */
export function field(row: Record<string, unknown>, ...names: string[]) {
  for (const name of names) if (row[name] !== undefined) return row[name]
  return undefined
}
