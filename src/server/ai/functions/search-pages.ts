import { z } from 'zod'
import { listPages } from '@/server/page/service'
import { defineFunction, field, projectOf } from './types'

export const searchPagesFunction = defineFunction({
  name: 'search_pages',
  kind: 'read',
  description: 'Find pages (documents) of a project by name; leave the query empty to list them.',
  inputSchema: z.object({
    query: z.string().max(200).optional(),
    projectId: z.number().int().positive().optional().describe('Defaults to the chat project')
  }),
  execute: async (context, { query, projectId }) => {
    const pages = await listPages(context.db, context.actor, context.workspaceSlug, projectOf(context, projectId), {
      search: query || null
    })
    return (pages as unknown as Record<string, unknown>[])
      .slice(0, 50)
      .map(page => ({ id: field(page, 'id'), name: field(page, 'name') }))
  }
})
