'use client'

import {
  ArchiveIcon,
  ArrowCounterClockwiseIcon,
  DotsThreeIcon,
  GlobeIcon,
  LinkIcon,
  LockIcon,
  LockOpenIcon,
  SparkleIcon,
  StarIcon,
  TrashIcon
} from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { toast } from 'sonner'
import { useAiEnabled } from '@/components/ai/ai-enabled'
import { PageWorkItemsDialog } from '@/components/ai/planner/page-work-items'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/custom/confirm-dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import {
  deletePageAction,
  setPageAccessAction,
  setPageArchivedAction,
  setPageFavoriteAction,
  setPageLockedAction
} from '@/server/web/actions/page'
import { pagePermissions } from '@/lib/page/permissions'
import type { PageListItem } from '@/types/content/schema'
import type { LabelOption, MemberOption } from '@/types/issue/view-schema'
import { EUserRole } from '@/types/permission/schema'

export function PageMenu({
  slug,
  projectId,
  page,
  userId,
  role,
  afterDelete,
  aiOptions
}: {
  slug: string
  projectId: number
  page: PageListItem
  userId: number
  role: number
  /** Where to go after the page is deleted (the list stays where it is). */
  afterDelete?: string
  /** Members and labels of the project: with them (and AI on), "Create work items with AI" is offered. */
  aiOptions?: { members: MemberOption[]; labels: LabelOption[] }
}) {
  const t = useTranslations('page')
  const tc = useTranslations('common')
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [confirming, setConfirming] = useState(false)
  const [planning, setPlanning] = useState(false)
  const aiEnabled = useAiEnabled()
  const ta = useTranslations('ai.planner.page')
  const can = pagePermissions(page, userId, role)
  const scope = { slug, projectId, pageId: page.id }
  const archived = Boolean(page.archivedAt)

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button size='icon-sm' variant='ghost' aria-label={t('actionsFor', { name: page.name || t('untitled') })}>
              <DotsThreeIcon />
            </Button>
          }
        />
        <DropdownMenuContent align='end'>
          <DropdownMenuItem
            onClick={() => {
              void navigator.clipboard.writeText(
                new URL(linkto.projectPage(slug, projectId, page.id), window.location.origin).href
              )
              toast.success(tc('linkCopied'))
            }}
          >
            <LinkIcon />
            {tc('copyLink')}
          </DropdownMenuItem>
          {aiEnabled && aiOptions && !archived && role >= EUserRole.MEMBER && (
            <DropdownMenuItem onClick={() => setPlanning(true)}>
              <SparkleIcon />
              {ta('menu')}
            </DropdownMenuItem>
          )}
          {can.canFavorite && !archived && (
            <DropdownMenuItem onClick={() => run(() => setPageFavoriteAction(scope, !page.isFavorite))}>
              <StarIcon weight={page.isFavorite ? 'fill' : 'regular'} />
              {page.isFavorite ? t('unfavorite') : t('favorite')}
            </DropdownMenuItem>
          )}
          {can.canChangeAccess && (
            <DropdownMenuItem onClick={() => run(() => setPageAccessAction(scope, page.access === 0 ? 1 : 0))}>
              {page.access === 0 ? <LockIcon /> : <GlobeIcon />}
              {page.access === 0 ? t('makePrivate') : t('makePublic')}
            </DropdownMenuItem>
          )}
          {page.isLocked
            ? can.canUnlock && (
                <DropdownMenuItem onClick={() => run(() => setPageLockedAction(scope, false))}>
                  <LockOpenIcon />
                  {t('unlock')}
                </DropdownMenuItem>
              )
            : can.canLock && (
                <DropdownMenuItem onClick={() => run(() => setPageLockedAction(scope, true))}>
                  <LockIcon />
                  {t('lock')}
                </DropdownMenuItem>
              )}
          {can.canArchive && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => run(() => setPageArchivedAction(scope, !archived))}>
                {archived ? <ArrowCounterClockwiseIcon /> : <ArchiveIcon />}
                {archived ? t('restore') : t('archive')}
              </DropdownMenuItem>
              {archived && (
                <DropdownMenuItem variant='destructive' onClick={() => setConfirming(true)}>
                  <TrashIcon />
                  {tc('delete')}
                </DropdownMenuItem>
              )}
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {planning && aiOptions && (
        <PageWorkItemsDialog
          slug={slug}
          projectId={projectId}
          pageId={page.id}
          members={aiOptions.members}
          labels={aiOptions.labels}
          onClose={() => setPlanning(false)}
        />
      )}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t('deleteTitle', { name: page.name || t('untitled') })}
        description={t('deleteDescription')}
        confirmLabel={tc('delete')}
        pending={pending}
        onConfirm={() =>
          run(
            () => deletePageAction(scope),
            () => {
              setConfirming(false)
              if (afterDelete) router.push(afterDelete)
            }
          )
        }
      />
    </>
  )
}
