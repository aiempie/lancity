import { z } from 'zod'
import type { UpdateIssueInput } from './schema'

// Views of issues, states, labels and members used by the web app screens. This module must not import drizzle or the
// database schema: client components import it, and anything it imports ends up in the browser bundle.

export const prioritySchema = z.enum(['urgent', 'high', 'medium', 'low', 'none'])
export const stateGroupSchema = z.enum(['backlog', 'unstarted', 'started', 'completed', 'cancelled'])
export type { UpdateIssueInput }

// Web app views of states, labels and members (the issue screens of `src/app/[workspaceSlug]`).
export const STATE_GROUPS = stateGroupSchema.options
export type StateGroup = z.infer<typeof stateGroupSchema>
export const ISSUE_PRIORITIES = prioritySchema.options
export type IssuePriority = z.infer<typeof prioritySchema>
export type StateOption = {
  id: number
  name: string
  color: string
  group: StateGroup
  default: boolean
  description: string | null
  sequence: number
}
export type LabelOption = { id: number; name: string; color: string; parentId: number | null; sortOrder: number }
/** A project member as the assignee and creator pickers show it. `id` is the user id. */
export type MemberOption = { id: number; name: string; email: string; image: string | null }

/** A work item as the issue layouts show it. Dates are `YYYY-MM-DD`, timestamps ISO strings. */
export type IssueRow = {
  id: number
  sequenceId: number
  name: string
  stateId: number | null
  priority: IssuePriority
  assigneeIds: number[]
  labelIds: number[]
  startDate: string | null
  targetDate: string | null
  parentId: number | null
  sortOrder: number
  createdBy: number | null
  createdAt: string
  updatedAt: string
  completedAt: string | null
  /** Cycle the work item belongs to, or null. */
  cycleId: number | null
  /** Modules the work item belongs to. */
  moduleIds: number[]
  /** Point of the project's estimate, or null. */
  estimatePointId: number | null
  subIssuesCount: number
  linkCount: number
  attachmentCount: number
}

// Display settings of the issue layouts, stored per user and project in `project_user_properties` with Plane's keys.
export const ISSUE_LAYOUTS = ['list', 'kanban', 'spreadsheet', 'calendar', 'gantt_chart'] as const
export const ISSUE_GROUP_BY = ['state', 'state_detail.group', 'priority', 'labels', 'assignees', 'created_by'] as const
export const ISSUE_ORDER_BY = [
  'sort_order',
  '-created_at',
  '-updated_at',
  'start_date',
  'target_date',
  '-priority'
] as const
export const ISSUE_DISPLAY_PROPERTIES = [
  'key',
  'state',
  'priority',
  'assignee',
  'labels',
  'start_date',
  'due_date',
  'estimate',
  'sub_issue_count',
  'link',
  'attachment_count',
  'created_on',
  'updated_on'
] as const
export const ISSUE_FILTER_KEYS = [
  'priority',
  'state',
  'state_group',
  'assignees',
  'labels',
  'created_by',
  'start_date',
  'target_date'
] as const
/**
 * Filters on a date, in Plane's format: `2026-12-01;after` (on or after), `2026-12-31;before` (on or before), or a
 * date relative to today such as `2_weeks;after;fromnow`.
 */
export const ISSUE_DATE_FILTER_KEYS = ['start_date', 'target_date'] as const
export type IssueDateFilterKey = (typeof ISSUE_DATE_FILTER_KEYS)[number]
export const RELATIVE_DATE_FILTERS = [
  '1_weeks;after;fromnow',
  '2_weeks;after;fromnow',
  '1_months;after;fromnow',
  '1_weeks;before;fromnow',
  '2_weeks;before;fromnow',
  '1_months;before;fromnow'
] as const
export type IssueLayout = (typeof ISSUE_LAYOUTS)[number]
export type IssueGroupBy = (typeof ISSUE_GROUP_BY)[number]
export type IssueOrderBy = (typeof ISSUE_ORDER_BY)[number]
export type IssueDisplayProperty = (typeof ISSUE_DISPLAY_PROPERTIES)[number]
export type IssueFilterKey = (typeof ISSUE_FILTER_KEYS)[number]

/** A stored filter value: Plane keeps a list of strings or null. Unknown and malformed values are dropped. */
const filterValuesSchema = z
  .array(z.union([z.string(), z.number()]).transform(String))
  .nullable()
  .catch(null)

export const issueViewSettingsSchema = z.object({
  displayFilters: z
    .object({
      layout: z.enum(ISSUE_LAYOUTS).catch('list'),
      group_by: z.enum(ISSUE_GROUP_BY).nullable().catch(null),
      /** Swimlanes of the board. Plane allows it only on the kanban layout and never equal to `group_by`. */
      sub_group_by: z.enum(ISSUE_GROUP_BY).nullable().catch(null),
      order_by: z.enum(ISSUE_ORDER_BY).catch('-created_at'),
      sub_issue: z.boolean().catch(true),
      show_empty_groups: z.boolean().catch(true),
      calendar: z.object({ layout: z.enum(['month', 'week']).catch('month') }).catch({ layout: 'month' })
    })
    .catch({
      layout: 'list',
      group_by: null,
      sub_group_by: null,
      order_by: '-created_at',
      sub_issue: true,
      show_empty_groups: true,
      calendar: { layout: 'month' }
    }),
  displayProperties: z
    .record(z.string(), z.unknown())
    .catch({})
    .transform(
      value =>
        Object.fromEntries(ISSUE_DISPLAY_PROPERTIES.map(key => [key, value[key] !== false])) as Record<
          IssueDisplayProperty,
          boolean
        >
    ),
  filters: z
    .record(z.string(), z.unknown())
    .catch({})
    .transform(
      value =>
        Object.fromEntries(ISSUE_FILTER_KEYS.map(key => [key, filterValuesSchema.parse(value[key] ?? null)])) as Record<
          IssueFilterKey,
          string[] | null
        >
    )
})
export type IssueViewSettings = z.infer<typeof issueViewSettingsSchema>

/** The `PROJ-12` part of `/:slug/browse/PROJ-12`: a project identifier and a sequence number. */
export const workItemIdentifierSchema = z
  .string()
  .regex(/^[A-Za-z0-9_]{1,12}-[1-9]\d{0,9}$/)
  .transform(value => {
    const index = value.lastIndexOf('-')
    return { projectIdentifier: value.slice(0, index), sequenceId: Number(value.slice(index + 1)) }
  })

export type IssueActor = { id: number; name: string; image: string | null }
/** A comment of the issue detail. Timestamps are ISO strings. */
export type IssueCommentView = {
  id: number
  html: string
  actor: IssueActor | null
  createdAt: string
  editedAt: string | null
  reactions: ReactionView[]
}
/** One reaction of one person; `code` is Plane's emoji code (decimal code points joined by `-`). */
export type ReactionView = { code: string; actorId: number }
/** Relation kinds Plane CE shows, as stored from the point of view of the open issue. */
export const ISSUE_RELATION_KINDS = ['blocked_by', 'blocking', 'relates_to', 'duplicate'] as const
export type IssueRelationKind = (typeof ISSUE_RELATION_KINDS)[number]
export type IssueRelationView = {
  kind: string
  issue: {
    id: number
    sequenceId: number
    name: string
    projectId: number
    projectIdentifier: string
    stateId: number | null
  }
}
export type IssueLinkView = { id: number; title: string | null; url: string; createdAt: string }
export type IssueAttachmentView = {
  id: number
  name: string
  type: string
  size: number
  createdBy: number | null
  createdAt: string
}
/** One entry of the issue history, as stored by the activity job. */
export type IssueActivityView = {
  id: number
  verb: string
  field: string | null
  oldValue: string | null
  newValue: string | null
  actor: IssueActor | null
  createdAt: string
}
export type IssueDetailData = {
  issue: IssueRow & { descriptionHtml: string; archivedAt: string | null; projectId: number }
  subIssues: IssueRow[]
  comments: IssueCommentView[]
  activity: IssueActivityView[]
  relations: IssueRelationView[]
  links: IssueLinkView[]
  attachments: IssueAttachmentView[]
  reactions: ReactionView[]
  subscribed: boolean
}

/** An estimate system of a project with its points, as the settings page and the issue picker show it. */
export type EstimatePointOption = { id: number; key: number; value: string }
export type EstimateView = {
  id: number
  name: string
  type: 'categories' | 'points'
  points: EstimatePointOption[]
}

/** Plane's cycle status, from its dates: running now, not started, finished, or no dates yet. */
export const CYCLE_STATUSES = ['CURRENT', 'UPCOMING', 'COMPLETED', 'DRAFT'] as const
export type CycleStatus = (typeof CYCLE_STATUSES)[number]
/** A cycle as the cycle list and cycle page show it. Dates are `YYYY-MM-DD`. */
export type CycleView = {
  id: number
  name: string
  description: string
  startDate: string | null
  endDate: string | null
  status: CycleStatus
  isFavorite: boolean
  archivedAt: string | null
  totalIssues: number
  completedIssues: number
  startedIssues: number
  unstartedIssues: number
  backlogIssues: number
  cancelledIssues: number
}

/** Plane's module statuses, in its order. */
export const MODULE_STATUSES = ['backlog', 'planned', 'in-progress', 'paused', 'completed', 'cancelled'] as const
export type ModuleStatus = (typeof MODULE_STATUSES)[number]
/** A module as the module list and module page show it. Dates are `YYYY-MM-DD`. */
export type ModuleView = {
  id: number
  name: string
  description: string
  status: ModuleStatus
  startDate: string | null
  targetDate: string | null
  leadId: number | null
  memberIds: number[]
  isFavorite: boolean
  archivedAt: string | null
  totalIssues: number
  completedIssues: number
  cancelledIssues: number
}

/** A saved view of a project or of the workspace (Plane `IssueView`). `access` 1 is public, 0 private. */
export type SavedViewItem = {
  id: number
  name: string
  description: string
  access: 0 | 1
  ownedById: number
  isLocked: boolean
  createdAt: string
}
/** Plane's built-in workspace views. */
export const WORKSPACE_DEFAULT_VIEWS = ['all-issues', 'assigned', 'created', 'subscribed'] as const
export type WorkspaceDefaultView = (typeof WORKSPACE_DEFAULT_VIEWS)[number]
/** A work item of a workspace view (across projects). */
export type WorkspaceIssueRow = IssueRow & { projectId: number; stateGroup: StateGroup | null }

/** Intake statuses (Plane `inbox_status`): pending, declined, snoozed, accepted, duplicate. */
export const INTAKE_STATUSES = { pending: -2, declined: -1, snoozed: 0, accepted: 1, duplicate: 2 } as const
export type IntakeStatusKey = keyof typeof INTAKE_STATUSES
export type IntakeStatus = (typeof INTAKE_STATUSES)[IntakeStatusKey]
/** Plane's intake tabs: open lists pending items, closed the rest. */
export const INTAKE_TAB_STATUSES = { open: [-2], closed: [-1, 0, 1, 2] } as const
export type IntakeTab = keyof typeof INTAKE_TAB_STATUSES

/** A row of the intake list. `issueId` is the id used in URLs and actions, as in Plane. */
export type IntakeItem = {
  issueId: number
  status: IntakeStatus
  snoozedTill: string | null
  source: string | null
  name: string
  priority: IssuePriority
  sequenceId: number
  createdAt: string
  createdById: number
}
export type IntakeDetail = IntakeItem & {
  descriptionHtml: string
  labelIds: number[]
  assigneeIds: number[]
  duplicateTo: { id: number; sequenceId: number; name: string } | null
}

/** Plane's inbox filters by relation to the work item. */
export const NOTIFICATION_TYPES = ['assigned', 'created', 'subscribed'] as const
export type NotificationType = (typeof NOTIFICATION_TYPES)[number]
/** Inbox state from the URL: tab, relation filters and the unread / archived / snoozed toggles. */
export type NotificationFilters = {
  tab: 'all' | 'mentions'
  type: NotificationType[]
  unread: boolean
  archived: boolean
  snoozed: boolean
}
/** A notification about a work item, with the activity it reports. */
export type NotificationItem = {
  id: number
  issueId: number
  projectId: number
  identifier: string
  sequenceId: number
  issueName: string
  stateGroup: StateGroup | null
  verb: string
  field: string | null
  newValue: string | null
  oldValue: string | null
  /** Plain text of the comment or mention, when there is one. */
  message: string | null
  mentioned: boolean
  actor: { name: string; image: string | null } | null
  readAt: string | null
  snoozedTill: string | null
  archivedAt: string | null
  createdAt: string
}

/** Plane's home widgets, in their default order. */
export const HOME_WIDGETS = ['quick_links', 'recents', 'my_stickies'] as const
export type HomeWidget = (typeof HOME_WIDGETS)[number]
export type HomeWidgetPreference = { key: HomeWidget; enabled: boolean; sortOrder: number }
export type QuickLinkItem = { id: number; title: string | null; url: string; createdAt: string }
export type RecentVisitItem =
  | {
      id: number
      kind: 'issue'
      visitedAt: string
      issueId: number
      projectId: number
      identifier: string
      sequenceId: number
      name: string
      priority: IssuePriority
      stateId: number | null
    }
  | { id: number; kind: 'page'; visitedAt: string; pageId: number; projectId: number; name: string }
  | {
      id: number
      kind: 'project'
      visitedAt: string
      projectId: number
      identifier: string
      name: string
      logoProps: Record<string, unknown> | null
    }
/** Plane's sticky background keys; the colors come from the editor's palette. */
export const STICKY_COLORS = ['gray', 'peach', 'pink', 'orange', 'green', 'light-blue', 'dark-blue', 'purple'] as const
export type StickyColor = (typeof STICKY_COLORS)[number]
export type StickyItem = { id: number; html: string; color: StickyColor; updatedAt: string }

/** Plane's analytics tabs and duration filter. */
export const ANALYTICS_TABS = ['overview', 'work-items'] as const
export type AnalyticsTab = (typeof ANALYTICS_TABS)[number]
export const ANALYTICS_DURATIONS = ['yesterday', 'last_7_days', 'last_30_days', 'last_3_months'] as const
export type AnalyticsDuration = (typeof ANALYTICS_DURATIONS)[number]
/** Axes of the customized chart (Plane `x_axis_mapper`), without estimate points. */
export const ANALYTICS_AXES = [
  'PRIORITY',
  'STATE_GROUPS',
  'STATES',
  'LABELS',
  'ASSIGNEES',
  'CYCLES',
  'MODULES',
  'CREATED_BY',
  'START_DATE',
  'TARGET_DATE',
  'CREATED_AT',
  'COMPLETED_AT'
] as const
export type AnalyticsAxis = (typeof ANALYTICS_AXES)[number]
export type AnalyticsFilters = {
  projectIds: number[]
  duration: AnalyticsDuration | null
  xAxis: AnalyticsAxis
  groupBy: AnalyticsAxis | null
}
/** One bar: its key and label from the server, the total and the counts per group. */
export type ChartPoint = { key: string; name: string; count: number; groups: Record<string, number> }
/** Work item counts by state group: per project on the workspace page, per assignee on a project. */
export type AnalyticsStatsRow = {
  id: number | null
  name: string
  image: string | null
  backlog: number
  unstarted: number
  started: number
  completed: number
  cancelled: number
}
export type WorkItemCounts = { total: number; started: number; backlog: number; unstarted: number; completed: number }

/** Plane's workspace settings sections (`/:slug/settings/...`). */
export const WORKSPACE_SETTINGS_TABS = ['general', 'members', 'api-tokens', 'webhooks', 'exports'] as const
export type WorkspaceSettingsTab = (typeof WORKSPACE_SETTINGS_TABS)[number]
export type WorkspaceGeneral = {
  id: number
  name: string
  slug: string
  timezone: string
  organizationSize: string | null
  isOwner: boolean
}
export type WorkspaceMemberRow = {
  id: number
  memberId: number
  role: 5 | 15 | 20
  name: string
  email: string
  image: string | null
  joinedAt: string | null
}
export type WorkspaceInvitationRow = { id: number; email: string; role: 5 | 15 | 20; createdAt: string }

export type ApiTokenItem = {
  id: number
  label: string
  description: string
  expiredAt: string | null
  lastUsed: string | null
  createdAt: string
  active: boolean
}
/** Plane's webhook events; each one is a flag on the webhook. */
export const WEBHOOK_EVENTS = ['project', 'issue', 'module', 'cycle', 'issueComment'] as const
export type WebhookEventFlag = (typeof WEBHOOK_EVENTS)[number]
export type WebhookItem = { id: number; url: string; active: boolean; createdAt: string } & Record<
  WebhookEventFlag,
  boolean
>
export const EXPORT_PROVIDERS = ['csv', 'json', 'xlsx'] as const
export type ExportProviderKey = (typeof EXPORT_PROVIDERS)[number]
export type ExportItem = {
  id: number
  provider: ExportProviderKey
  status: 'queued' | 'processing' | 'completed' | 'failed'
  projectIds: number[]
  createdAt: string
  /** False once the 7 day link has expired or before the file is ready. */
  downloadable: boolean
}
