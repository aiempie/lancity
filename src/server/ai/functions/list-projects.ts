import { z } from 'zod'
import { listProjects } from '@/server/project/service'
import { defineFunction } from './types'

export const listProjectsFunction = defineFunction({
  name: 'list_projects',
  kind: 'read',
  description:
    'List the projects of the workspace the user can see: id, identifier (the prefix of work item IDs) and name.',
  inputSchema: z.object({}),
  execute: async ({ db, actor, workspaceSlug }) =>
    (await listProjects(db, actor, workspaceSlug)).map(project => ({
      id: project.id,
      identifier: project.identifier,
      name: project.name
    }))
})
