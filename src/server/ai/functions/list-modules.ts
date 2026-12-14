import { z } from 'zod'
import { listModules } from '@/server/module/service'
import { memberNames, percentDone } from './people'
import { defineFunction, projectOf } from './types'

const STATUSES = ['backlog', 'planned', 'in-progress', 'paused', 'completed', 'cancelled'] as const

export const listModulesFunction = defineFunction({
  name: 'list_modules',
  kind: 'read',
  description:
    'List the modules (feature or epic groups) of a project with their status, lead, members, dates and progress: ' +
    'work items per state group and percent done (cancelled items left out). Archived modules are left out.',
  inputSchema: z.object({
    projectId: z.number().int().positive().optional().describe('Defaults to the chat project'),
    status: z.array(z.enum(STATUSES)).max(6).optional().describe('Only modules with these statuses. Default all')
  }),
  execute: async (context, input) => {
    const rows = (
      await listModules(context.db, context.actor, context.workspaceSlug, projectOf(context, input.projectId))
    ).filter(row => !input.status?.length || (input.status as string[]).includes(row.status))
    const names = await memberNames(
      context,
      rows.flatMap(row => [row.leadId, ...row.memberIds])
    )
    return rows.map(row => ({
      id: row.id,
      name: row.name,
      status: row.status,
      startDate: row.startDate,
      targetDate: row.targetDate,
      lead: row.leadId ? (names.get(row.leadId) ?? null) : null,
      members: row.memberIds.map(id => names.get(id)).filter(Boolean),
      workItems: {
        total: row.totalIssues,
        backlog: row.backlogIssues,
        unstarted: row.unstartedIssues,
        started: row.startedIssues,
        completed: row.completedIssues,
        cancelled: row.cancelledIssues
      },
      percentDone: percentDone(row)
    }))
  }
})
