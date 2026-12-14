import { z } from 'zod'
import { htmlToText } from '@/lib/text/html'
import { getPage } from '@/server/page/service'
import { clip, defineFunction, field, projectOf } from './types'

export const getPageFunction = defineFunction({
  name: 'get_page',
  kind: 'read',
  description: 'Read the content of one page (document) as plain text.',
  inputSchema: z.object({
    pageId: z.number().int().positive(),
    projectId: z.number().int().positive().optional().describe('Defaults to the chat project')
  }),
  execute: async (context, { pageId, projectId }) => {
    const page = (await getPage(
      context.db,
      context.actor,
      context.workspaceSlug,
      projectOf(context, projectId),
      pageId
    )) as Record<string, unknown>
    return {
      id: field(page, 'id'),
      name: field(page, 'name'),
      content: clip(htmlToText(String(field(page, 'descriptionHtml', 'description_html') ?? '')), 20_000)
    }
  }
})
