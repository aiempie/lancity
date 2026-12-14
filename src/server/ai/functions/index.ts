import { addCommentFunction } from './add-comment'
import { createWorkItemFunction } from './create-work-item'
import { getPageFunction } from './get-page'
import { getProjectProgressFunction } from './get-project-progress'
import { getWorkItemFunction } from './get-work-item'
import { listCyclesFunction } from './list-cycles'
import { listModulesFunction } from './list-modules'
import { listProjectMembersFunction } from './list-project-members'
import { listProjectStatesFunction } from './list-project-states'
import { listProjectsFunction } from './list-projects'
import { searchPagesFunction } from './search-pages'
import { searchWorkItemsFunction } from './search-work-items'
import type { AiFunction } from './types'
import { updateWorkItemFunction } from './update-work-item'
import type { AiFunctionView } from '@/types/ai/schema'

/**
 * Lancity functions agents can call (function calling), kept apart from the rest of the app. Add a function by
 * writing one file here and listing it below; admins then switch it on per agent.
 */
export const AI_FUNCTIONS: AiFunction[] = [
  listProjectsFunction,
  listProjectStatesFunction,
  listProjectMembersFunction,
  searchWorkItemsFunction,
  getProjectProgressFunction,
  listCyclesFunction,
  listModulesFunction,
  getWorkItemFunction,
  searchPagesFunction,
  getPageFunction,
  createWorkItemFunction,
  updateWorkItemFunction,
  addCommentFunction
]

export const aiFunctionViews = (): AiFunctionView[] => AI_FUNCTIONS.map(({ name, kind }) => ({ name, kind }))

export type { AiFunction, AiFunctionContext } from './types'
