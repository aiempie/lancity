import { z } from 'zod'
import { listCycles } from '@/server/cycle/service'
import { memberNames, percentDone } from './people'
import { defineFunction, projectOf } from './types'

const STATUSES = ['current', 'upcoming', 'completed', 'draft'] as const

export const listCyclesFunction = defineFunction({
  name: 'list_cycles',
  kind: 'read',
  description:
    'List the cycles (sprints) of a project, the running one first, with their dates, status and progress: work items per state group, ' +
    'percent done (cancelled items left out) and owner. Archived cycles are left out.',
  inputSchema: z.object({
    projectId: z.number().int().positive().optional().describe('Defaults to the chat project'),
    status: z
      .array(z.enum(STATUSES))
      .max(4)
      .optional()
      .describe('Only cycles with these statuses; current is the running one. Default all')
  }),
  execute: async (context, input) => {
    const rows = await listCycles(
      context.db,
      context.actor,
      context.workspaceSlug,
      projectOf(context, input.projectId),
      {
        cycle_view: 'all'
      }
    )
    type Cycle = Record<string, unknown>
    const statusOf = (row: Cycle) => String(row.status ?? '').toLowerCase()
    // The running cycle first, then upcoming, finished (latest first) and drafts.
    const rank = (row: Cycle) => ['current', 'upcoming', 'completed', 'draft'].indexOf(statusOf(row))
    const cycles = (rows as Cycle[])
      .filter(row => !input.status?.length || (input.status as string[]).includes(statusOf(row)))
      .sort((a, b) => rank(a) - rank(b) || String(b.startDate ?? '').localeCompare(String(a.startDate ?? '')))
    const names = await memberNames(
      context,
      cycles.map(row => row.ownedById as number | null)
    )
    return cycles.map(row => {
      const counts = {
        totalIssues: Number(row.totalIssues),
        completedIssues: Number(row.completedIssues),
        cancelledIssues: Number(row.cancelledIssues)
      }
      return {
        id: Number(row.id),
        name: String(row.name ?? ''),
        status: statusOf(row),
        startDate: (row.startDate as string | null) ?? null,
        endDate: (row.endDate as string | null) ?? null,
        owner: names.get(row.ownedById as number) ?? null,
        workItems: {
          total: counts.totalIssues,
          backlog: Number(row.backlogIssues),
          unstarted: Number(row.unstartedIssues),
          started: Number(row.startedIssues),
          completed: counts.completedIssues,
          cancelled: counts.cancelledIssues
        },
        percentDone: percentDone(counts)
      }
    })
  }
})
