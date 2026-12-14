import { z } from 'zod'
import { listStates } from '@/server/issue/state'
import { defineFunction, projectOf } from './types'

export const listProjectStatesFunction = defineFunction({
  name: 'list_project_states',
  kind: 'read',
  description:
    'List the states (workflow columns) of a project with their id, name and group, to set a work item state.',
  inputSchema: z.object({ projectId: z.number().int().positive().optional().describe('Defaults to the chat project') }),
  execute: async (context, { projectId }) =>
    (await listStates(context.db, context.actor, context.workspaceSlug, projectOf(context, projectId))).map(state => ({
      id: state.id,
      name: state.name,
      group: state.group
    }))
})
