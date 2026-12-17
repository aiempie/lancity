'use client'

import {
  CheckIcon,
  CheckSquareOffsetIcon,
  CloudCheckIcon,
  CloudSlashIcon,
  FileTextIcon,
  PencilSimpleIcon,
  SpinnerGapIcon
} from '@phosphor-icons/react'
import dynamic from 'next/dynamic'
import { useTranslations } from 'next-intl'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { CollaborationState, TEmbedConfig, TMentionHandler, TUserDetails } from '@/components/editor'
import { StateGroupIcon } from '@/components/issue/icons'
import { useMemberMentions, useMemberMetaData } from '@/components/issue/description-editor'
import { Button } from '@/components/ui/button'
import { Link } from '@/components/ui/custom/link'
import {
  PageBackButton,
  PageBacklinks,
  PageEmbedBlock,
  PageLinksProvider,
  PageMentionChip,
  SubPages,
  matchPages,
  useCreateChildPage,
  usePageLinks,
  useRestorePageScroll
} from '@/components/page/page-links'
import { Skeleton } from '@/components/ui/skeleton'
import { apiV1Routes, linkto } from '@/data/linkto'
import { useEditorFileHandler } from '@/hooks/use-editor-file-handler'
import { useAiEnabled } from '@/components/ai/ai-enabled'
import { AiWriterMenu } from '@/components/ai/writer-menu'
import type { TAIHandler } from '@/components/editor'
import { cn } from '@/lib/utils'
import { EFileAssetType } from '@/types/editor/schema'
import type { PageListItem } from '@/types/content/schema'
import type { IssueEmbedItem, MemberOption, StateOption } from '@/types/issue/view-schema'
import { getIssueEmbedAction, searchIssueEmbedsAction } from '@/server/web/actions/issue'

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

type PageEditorProps = {
  slug: string
  projectId: number
  projectIdentifier: string
  /** The page: its id, and its access for the sub pages created from it. */
  page: Pick<PageListItem, 'id' | 'access'>
  /** The user may edit the page (not locked, not archived, enough rights). */
  editable: boolean
  /** Open in edit mode (`?edit=1`, a page just created). Otherwise the page opens read only. */
  initialEditing?: boolean
  /** The user may create pages in the project (sub pages included). */
  canCreatePages: boolean
  user: { id: number; name: string }
  members: MemberOption[]
  states: StateOption[]
  /** Pages this page may link to: same project, visible to the user, not archived. */
  pages: PageListItem[]
  /** Pages of the project that link to this one. */
  backlinks: PageListItem[]
  /** The page the user clicked a link in to come here (`?from=`), checked by the server. */
  fromPageId: number | null
  /** Targets of the back button: the page of `?from=` first, else the parent page, else the page list. */
  back: {
    from: Pick<PageListItem, 'id' | 'name'> | null
    parent: Pick<PageListItem, 'id' | 'name'> | null
  }
}

export function PageEditor(props: PageEditorProps) {
  return (
    <PageLinksProvider
      slug={props.slug}
      projectId={props.projectId}
      currentPageId={props.page.id}
      currentFrom={props.fromPageId}
      pages={props.pages}
    >
      <PageEditorContent {...props} />
    </PageLinksProvider>
  )
}

function PageEditorContent({
  slug,
  projectId,
  projectIdentifier,
  page,
  editable: canEdit,
  initialEditing = false,
  canCreatePages,
  user,
  members,
  states,
  backlinks,
  back
}: PageEditorProps) {
  const t = useTranslations('page')
  const pageId = page.id
  // The page opens read only (text can be selected, links and mentions open); the pencil turns editing on and the
  // check turns it off. Changes sync live, so leaving edit mode saves nothing extra.
  const [editing, setEditing] = useState(initialEditing && canEdit)
  const editable = canEdit && editing
  const { latest } = usePageLinks()
  const { create: createChild } = useCreateChildPage(page, user.id)
  useRestorePageScroll(pageId)
  const url = useLiveUrl(slug, pageId)
  // The AI handle beside each block opens the writer, when the workspace has an AI agent.
  const aiEnabled = useAiEnabled() && editable
  const aiHandler = useMemo<TAIHandler>(() => ({ menu: props => <AiWriterMenu slug={slug} {...props} /> }), [slug])
  const [state, setState] = useState<CollaborationState | null>(null)
  const fileHandler = useEditorFileHandler({
    workspaceSlug: slug,
    projectId,
    entityType: EFileAssetType.PAGE_DESCRIPTION,
    entityId: pageId
  })
  const memberMentions = useMemberMentions(members)
  const mentionHandler = usePageMentions(memberMentions, pageId)
  const getEditorMetaData = useMemberMetaData(members)
  const editorUser = useMemo<TUserDetails>(
    () => ({ id: String(user.id), name: user.name, color: CARET_COLORS[user.id % CARET_COLORS.length] }),
    [user.id, user.name]
  )
  const realtimeConfig = useMemo(() => ({ url }), [url])
  const serverHandler = useMemo(() => ({ onStateChange: setState }), [])
  const embedRequests = useRef(new Map<string, Promise<IssueEmbedItem | null>>())
  const loadEmbeddedIssue = useCallback(
    (id: string) => {
      const key = `${slug}:${projectId}:${id}`
      const pending = embedRequests.current.get(key)
      if (pending) return pending
      const request = getIssueEmbedAction({ slug, projectId }, id).then(
        result => (result.ok ? result.data : null),
        () => {
          embedRequests.current.delete(key)
          return null
        }
      )
      embedRequests.current.set(key, request)
      return request
    },
    [slug, projectId]
  )
  const embedHandler = useMemo<TEmbedConfig>(
    () => ({
      issue: {
        widgetCallback: ({ issueId }) => (
          <WorkItemEmbed
            issueId={issueId}
            loadIssue={loadEmbeddedIssue}
            slug={slug}
            projectIdentifier={projectIdentifier}
            states={states}
          />
        ),
        searchCallback: async query => {
          const result = await searchIssueEmbedsAction({ slug, projectId }, query)
          if (!result.ok) return []
          return [
            {
              key: 'work-items',
              title: t('workItems'),
              items: result.data.map(item => ({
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
      },
      page: {
        widgetCallback: ({ pageId: id }) => <PageEmbedBlock id={id} />,
        searchCallback: async query => [
          {
            key: 'pages',
            title: t('pagesSection'),
            items: matchPages(latest(), pageId, query, t('untitled')).map(item => ({
              id: String(item.id),
              entity_identifier: String(item.id),
              entity_name: 'page' as const,
              project_identifier: String(projectId),
              workspace_identifier: slug,
              title: item.name || t('untitled'),
              icon: <FileTextIcon className='size-4' />
            }))
          }
        ],
        // "/Sub page": create a sub page and put its block where the command was typed.
        ...(editable && canCreatePages
          ? {
              createChild: async () => {
                const child = await createChild()
                return child
                  ? {
                      entity_identifier: String(child.id),
                      project_identifier: String(projectId),
                      workspace_identifier: slug
                    }
                  : null
              }
            }
          : {})
      }
    }),
    [
      loadEmbeddedIssue,
      latest,
      createChild,
      editable,
      canCreatePages,
      pageId,
      projectId,
      projectIdentifier,
      slug,
      states,
      t
    ]
  )

  return (
    // `page-content-container` is the id the editor CSS centres the title and blocks in.
    <div id='page-content-container' className='relative min-h-0 flex-1 overflow-y-auto pb-24'>
      {/* Back on the left; the sync status and the edit toggle on the right; all stay at the top while the page scrolls. */}
      <div className='pointer-events-none sticky top-0 z-10 flex items-center justify-between gap-2 px-2 py-1'>
        <span className='pointer-events-auto'>
          <PageBackButton slug={slug} projectId={projectId} pageId={pageId} from={back.from} parent={back.parent} />
        </span>
        <span className='pointer-events-auto flex items-center gap-1'>
          <ConnectionStatus state={state} />
          {canEdit &&
            (editing ? (
              <Button
                size='icon-sm'
                aria-label={t('finishEditing')}
                title={t('finishEditing')}
                onClick={() => setEditing(false)}
              >
                <CheckIcon />
              </Button>
            ) : (
              <Button
                size='icon-sm'
                variant='secondary'
                aria-label={t('editPage')}
                title={t('editPage')}
                onClick={() => setEditing(true)}
              >
                <PencilSimpleIcon />
              </Button>
            ))}
        </span>
      </div>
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
          aiEnabled={aiEnabled}
          aiHandler={aiHandler}
        />
      )}
      <SubPages parent={page} userId={user.id} canCreate={canEdit && canCreatePages} />
      <PageBacklinks pages={backlinks} />
    </div>
  )
}

/**
 * `@` of a page: the project members as before, then the pages of the project. A page mention shows the page's
 * current name and opens it (`PageMentionChip`).
 */
function usePageMentions(members: TMentionHandler, pageId: number) {
  const t = useTranslations('page')
  const { latest } = usePageLinks()
  return useMemo<TMentionHandler>(
    () => ({
      renderComponent: props =>
        props.entity_name === 'page' ? (
          <PageMentionChip id={props.entity_identifier} />
        ) : (
          members.renderComponent(props)
        ),
      getMentionedEntityDetails: (id, entityName) => {
        if (entityName !== 'page') return members.getMentionedEntityDetails?.(id, entityName)
        const page = latest().find(item => String(item.id) === id)
        return page ? { display_name: page.name || t('untitled') } : undefined
      },
      searchCallback: async query => {
        // Empty sections are left out: Enter picks the first item of the first section.
        const sections = ((await members.searchCallback?.(query)) ?? []).filter(section => section.items.length)
        const matches = matchPages(latest(), pageId, query, t('untitled'))
        if (!matches.length) return sections
        return [
          ...sections,
          {
            key: 'pages',
            title: t('pagesSection'),
            items: matches.map(page => ({
              id: String(page.id),
              entity_identifier: String(page.id),
              entity_name: 'page' as const,
              title: page.name || t('untitled'),
              icon: <FileTextIcon className='size-4' />
            }))
          }
        ]
      }
    }),
    [members, latest, pageId, t]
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
    <p role='status' className={cn('pointer-events-auto flex w-fit items-center gap-1 px-2 py-1 text-xs', view.tone)}>
      {view.icon}
      {view.label}
    </p>
  )
}

function WorkItemEmbed({
  issueId,
  loadIssue,
  slug,
  projectIdentifier,
  states
}: {
  issueId: string
  loadIssue: (issueId: string) => Promise<IssueEmbedItem | null>
  slug: string
  projectIdentifier: string
  states: StateOption[]
}) {
  const t = useTranslations('page')
  const [loaded, setLoaded] = useState<{ id: string; issue: IssueEmbedItem | null } | null>(null)
  useEffect(() => {
    let current = true
    void loadIssue(issueId).then(
      issue => {
        if (current) setLoaded({ id: issueId, issue })
      },
      () => {
        if (current) setLoaded({ id: issueId, issue: null })
      }
    )
    return () => {
      current = false
    }
  }, [issueId, loadIssue])
  if (loaded?.id !== issueId) return <Skeleton aria-busy='true' className='my-2 h-9 w-full' />
  const { issue } = loaded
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
