'use client'

import { CheckSquareOffsetIcon, CloudCheckIcon, CloudSlashIcon, SpinnerGapIcon } from '@phosphor-icons/react'
import dynamic from 'next/dynamic'
import { useTranslations } from 'next-intl'
import { useMemo, useState, useSyncExternalStore } from 'react'
import type { CollaborationState, TEmbedConfig, TUserDetails } from '@/components/editor'
import { StateGroupIcon } from '@/components/issue/icons'
import { useMemberMentions, useMemberMetaData } from '@/components/issue/description-editor'
import { Link } from '@/components/ui/custom/link'
import { Skeleton } from '@/components/ui/skeleton'
import { apiV1Routes, linkto } from '@/data/linkto'
import { useEditorFileHandler } from '@/hooks/use-editor-file-handler'
import { cn } from '@/lib/utils'
import { EFileAssetType } from '@/types/editor/schema'
import type { IssueRow, MemberOption, StateOption } from '@/types/issue/view-schema'

// Loaded only on the page screen and never on the server: the editor is the largest chunk of the app.
const CollaborativeDocumentEditor = dynamic(
  () => import('@/components/editor').then(mod => mod.CollaborativeDocumentEditorWithRef),
  { ssr: false, loading: () => <Skeleton className='mx-auto mt-10 h-64 w-full max-w-3xl' /> }
)

/** Caret colors of collaborators, picked from the user id so everyone sees the same color for a person. */
const CARET_COLORS = ['#5e6ad2', '#e5484d', '#30a46c', '#f76b15', '#8e4ec6', '#0090ff', '#d6409f', '#12a594']

const noSubscribe = () => () => {}

/** `ws(s)://<host>/api/v1/live/collaboration?…` of the page, from the browser's own origin. */
function useLiveUrl(slug: string, pageId: number) {
  const host = useSyncExternalStore(
    noSubscribe,
    () => `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}`,
    () => ''
  )
  const query = new URLSearchParams({ workspaceSlug: slug, documentType: 'project_page', pageId: String(pageId) })
  return host && `${host}${linkto.apiV1}${linkto.apiLive}${apiV1Routes.liveCollaboration}?${query}`
}

export function PageEditor({
  slug,
  projectId,
  projectIdentifier,
  pageId,
  editable,
  user,
  members,
  states,
  issues
}: {
  slug: string
  projectId: number
  projectIdentifier: string
  pageId: number
  editable: boolean
  user: { id: number; name: string }
  members: MemberOption[]
  states: StateOption[]
  issues: IssueRow[]
}) {
  const t = useTranslations('page')
  const url = useLiveUrl(slug, pageId)
  const [state, setState] = useState<CollaborationState | null>(null)
  const fileHandler = useEditorFileHandler({
    workspaceSlug: slug,
    projectId,
    entityType: EFileAssetType.PAGE_DESCRIPTION,
    entityId: pageId
  })
  const mentionHandler = useMemberMentions(members)
  const getEditorMetaData = useMemberMetaData(members)
  const editorUser = useMemo<TUserDetails>(
    () => ({ id: String(user.id), name: user.name, color: CARET_COLORS[user.id % CARET_COLORS.length] }),
    [user.id, user.name]
  )
  const realtimeConfig = useMemo(() => ({ url }), [url])
  const serverHandler = useMemo(() => ({ onStateChange: setState }), [])
  const embedHandler = useMemo<TEmbedConfig>(
    () => ({
      issue: {
        widgetCallback: ({ issueId }) => (
          <WorkItemEmbed
            issue={issues.find(item => String(item.id) === issueId)}
            slug={slug}
            projectIdentifier={projectIdentifier}
            states={states}
          />
        ),
        searchCallback: async query => {
          const needle = query.trim().toLowerCase()
          return [
            {
              key: 'work-items',
              title: t('workItems'),
              items: issues
                .filter(item => `${projectIdentifier}-${item.sequenceId} ${item.name}`.toLowerCase().includes(needle))
                .slice(0, 20)
                .map(item => ({
                  id: String(item.id),
                  entity_identifier: String(item.id),
                  entity_name: 'issue' as const,
                  project_identifier: String(projectId),
                  workspace_identifier: slug,
                  title: item.name,
                  subTitle: `${projectIdentifier}-${item.sequenceId}`,
                  icon: <CheckSquareOffsetIcon className='size-4' />
                }))
            }
          ]
        }
      }
    }),
    [issues, projectId, projectIdentifier, slug, states, t]
  )

  return (
    // `page-content-container` is the id Plane's editor CSS centres the title and blocks in.
    <div id='page-content-container' className='relative min-h-0 flex-1 overflow-y-auto pb-24'>
      <ConnectionStatus state={state} />
      {url && (
        <CollaborativeDocumentEditor
          id={String(pageId)}
          editable={editable}
          realtimeConfig={realtimeConfig}
          serverHandler={serverHandler}
          user={editorUser}
          fileHandler={fileHandler}
          mentionHandler={mentionHandler}
          getEditorMetaData={getEditorMetaData}
          disabledExtensions={[]}
          flaggedExtensions={[]}
          extendedEditorProps={{ embedHandler }}
          dragDropEnabled
        />
      )}
    </div>
  )
}

function ConnectionStatus({ state }: { state: CollaborationState | null }) {
  const t = useTranslations('page')
  const stage = state?.stage.kind ?? 'connecting'
  const view =
    stage === 'synced'
      ? { icon: <CloudCheckIcon />, label: t('status.synced'), tone: 'text-muted-foreground' }
      : stage === 'disconnected'
        ? { icon: <CloudSlashIcon />, label: t('status.offline'), tone: 'text-destructive' }
        : {
            icon: <SpinnerGapIcon className='animate-spin' />,
            label: t('status.connecting'),
            tone: 'text-muted-foreground'
          }
  return (
    <p
      role='status'
      className={cn('sticky top-0 z-10 ml-auto flex w-fit items-center gap-1 px-4 py-1 text-xs', view.tone)}
    >
      {view.icon}
      {view.label}
    </p>
  )
}

function WorkItemEmbed({
  issue,
  slug,
  projectIdentifier,
  states
}: {
  issue: IssueRow | undefined
  slug: string
  projectIdentifier: string
  states: StateOption[]
}) {
  const t = useTranslations('page')
  if (!issue)
    return <div className='my-2 rounded-md border px-3 py-2 text-sm text-muted-foreground'>{t('embedMissing')}</div>
  const state = states.find(item => item.id === issue.stateId)
  const identifier = `${projectIdentifier}-${issue.sequenceId}`
  return (
    <Link
      href={linkto.workItem(slug, identifier)}
      className='issue-embed my-2 flex items-center gap-2 rounded-md border bg-card px-3 py-2 text-sm hover:bg-muted/50'
    >
      {state ? <StateGroupIcon group={state.group} color={state.color} /> : <CheckSquareOffsetIcon />}
      <span className='shrink-0 font-mono text-xs text-muted-foreground'>{identifier}</span>
      <span className='truncate'>{issue.name}</span>
      {state && <span className='ml-auto shrink-0 text-xs text-muted-foreground'>{state.name}</span>}
    </Link>
  )
}
