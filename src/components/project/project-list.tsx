'use client'

import {
  ArchiveIcon,
  ArrowCounterClockwiseIcon,
  DotsThreeIcon,
  GearSixIcon,
  GlobeIcon,
  LinkIcon,
  LockIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  SignOutIcon,
  StarIcon,
  TrashIcon,
  UsersIcon
} from '@phosphor-icons/react'
import { useFormatter, useTranslations } from 'next-intl'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { CreateProjectDialog } from '@/components/project/create-project-dialog'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/custom/confirm-dialog'
import { Link } from '@/components/ui/custom/link'
import { SelectField } from '@/components/ui/custom/select-field'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { ProjectLogo } from '@/components/workspace/logos'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { cn } from '@/lib/utils'
import {
  deleteProjectAction,
  joinProjectAction,
  leaveProjectAction,
  setProjectArchivedAction,
  setProjectFavoriteAction
} from '@/server/web/actions/project'
import { EUserRole } from '@/types/permission/schema'
import type { ProjectCardData } from '@/types/project/schema'

type Scope = 'all' | 'joined' | 'favorites' | 'public' | 'private'

export function ProjectList({
  slug,
  projects,
  canCreate,
  archived = false
}: {
  slug: string
  projects: ProjectCardData[]
  canCreate: boolean
  archived?: boolean
}) {
  const t = useTranslations('project')
  const [query, setQuery] = useState('')
  const [scope, setScope] = useState<Scope>('all')
  const [creating, setCreating] = useState(false)

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return projects.filter(project => {
      if (needle && !`${project.name} ${project.identifier}`.toLowerCase().includes(needle)) return false
      if (scope === 'joined') return project.memberRole !== null
      if (scope === 'favorites') return project.isFavorite
      if (scope === 'public') return project.network === 2
      if (scope === 'private') return project.network === 0
      return true
    })
  }, [projects, query, scope])

  return (
    <div className='flex flex-col gap-4 p-4 md:p-6'>
      <div className='flex flex-wrap items-center gap-2'>
        <div className='relative min-w-48 flex-1 sm:max-w-72'>
          <MagnifyingGlassIcon className='absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground' />
          <Input
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder={t('searchPlaceholder')}
            aria-label={t('searchPlaceholder')}
            className='pl-8'
          />
        </div>
        {!archived && (
          <SelectField
            aria-label={t('filter')}
            className='w-44'
            value={scope}
            onValueChange={value => setScope(value as Scope)}
            items={[
              { value: 'all', label: t('scopeAll') },
              { value: 'joined', label: t('scopeJoined') },
              { value: 'favorites', label: t('scopeFavorites') },
              { value: 'public', label: t('public') },
              { value: 'private', label: t('private') }
            ]}
          />
        )}
        <div className='ml-auto flex items-center gap-2'>
          {!archived && (
            <Button
              variant='secondary'
              nativeButton={false}
              render={<Link href={linkto.workspaceArchivedProjects(slug)} />}
            >
              <ArchiveIcon />
              {t('archives')}
            </Button>
          )}
          {canCreate && !archived && (
            <Button onClick={() => setCreating(true)}>
              <PlusIcon />
              {t('add')}
            </Button>
          )}
        </div>
      </div>
      {visible.length === 0 ? (
        <div className='flex flex-col items-center gap-2 rounded-lg border border-dashed py-16 text-center'>
          <p className='font-medium'>{projects.length ? t('noMatch') : archived ? t('noArchived') : t('empty')}</p>
          {!projects.length && !archived && (
            <p className='max-w-sm text-sm text-muted-foreground'>{t('emptyDescription')}</p>
          )}
        </div>
      ) : (
        <ul className='grid gap-4 sm:grid-cols-2 xl:grid-cols-3'>
          {visible.map(project => (
            <li key={project.id}>
              <ProjectCard slug={slug} project={project} archived={archived} />
            </li>
          ))}
        </ul>
      )}
      {canCreate && <CreateProjectDialog slug={slug} open={creating} onOpenChange={setCreating} />}
    </div>
  )
}

function ProjectCard({ slug, project, archived }: { slug: string; project: ProjectCardData; archived: boolean }) {
  const t = useTranslations('project')
  const tc = useTranslations('common')
  const format = useFormatter()
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [confirm, setConfirm] = useState<'leave' | 'delete' | null>(null)
  const scope = { slug, projectId: project.id }
  const joined = project.memberRole !== null
  const isAdmin = project.memberRole === EUserRole.ADMIN
  const href = linkto.projectIssues(slug, project.id)

  function copyLink() {
    void navigator.clipboard.writeText(new URL(href, window.location.origin).toString())
    toast.success(tc('linkCopied'))
  }

  return (
    <article className='group relative flex h-full flex-col overflow-hidden rounded-lg border bg-card transition-shadow hover:shadow-md'>
      <div
        className='relative h-20 bg-linear-to-br from-primary/30 via-accent to-secondary'
        style={
          project.coverImageUrl
            ? {
                backgroundImage: `url(${project.coverImageUrl})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center'
              }
            : undefined
        }
      >
        <div className='absolute top-2 right-2 flex gap-1'>
          {joined && !archived && (
            <Button
              size='icon-sm'
              variant='secondary'
              aria-label={project.isFavorite ? t('unfavorite') : t('favorite')}
              aria-pressed={project.isFavorite}
              disabled={pending}
              onClick={() => run(() => setProjectFavoriteAction(scope, !project.isFavorite))}
            >
              <StarIcon
                weight={project.isFavorite ? 'fill' : 'regular'}
                className={cn(project.isFavorite && 'text-amber-500')}
              />
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button size='icon-sm' variant='secondary' aria-label={tc('more')}>
                  <DotsThreeIcon />
                </Button>
              }
            />
            <DropdownMenuContent align='end'>
              {!archived && (
                <DropdownMenuItem onClick={copyLink}>
                  <LinkIcon />
                  {tc('copyLink')}
                </DropdownMenuItem>
              )}
              {joined && !archived && (
                <DropdownMenuItem onClick={() => router.push(linkto.projectSettings(slug, project.id))}>
                  <GearSixIcon />
                  {t('settings')}
                </DropdownMenuItem>
              )}
              {isAdmin && (
                <DropdownMenuItem onClick={() => run(() => setProjectArchivedAction(scope, !archived))}>
                  {archived ? <ArrowCounterClockwiseIcon /> : <ArchiveIcon />}
                  {archived ? t('restore') : t('archive')}
                </DropdownMenuItem>
              )}
              {(joined && !archived) || (archived && isAdmin) ? <DropdownMenuSeparator /> : null}
              {joined && !archived && (
                <DropdownMenuItem variant='destructive' onClick={() => setConfirm('leave')}>
                  <SignOutIcon />
                  {t('leave')}
                </DropdownMenuItem>
              )}
              {archived && isAdmin && (
                <DropdownMenuItem variant='destructive' onClick={() => setConfirm('delete')}>
                  <TrashIcon />
                  {tc('delete')}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div className='absolute -bottom-4 left-4 flex size-9 items-center justify-center rounded-md border bg-card shadow-sm'>
          <ProjectLogo logoProps={project.logoProps} identifier={project.identifier} className='size-6 text-xs' />
        </div>
      </div>
      <div className='flex flex-1 flex-col gap-2 p-4 pt-6'>
        <div className='min-w-0'>
          {joined && !archived ? (
            <Link href={href} className='block truncate font-medium after:absolute after:inset-0 after:top-20'>
              {project.name}
            </Link>
          ) : (
            <p className='truncate font-medium'>{project.name}</p>
          )}
          <p className='flex items-center gap-1.5 text-xs text-muted-foreground'>
            <span className='font-mono'>{project.identifier}</span>
            <span aria-hidden>·</span>
            {project.network === 0 ? <LockIcon aria-hidden /> : <GlobeIcon aria-hidden />}
            {project.network === 0 ? t('private') : t('public')}
          </p>
        </div>
        {project.description && <p className='line-clamp-2 text-sm text-muted-foreground'>{project.description}</p>}
        <div className='mt-auto flex items-center justify-between pt-2 text-xs text-muted-foreground'>
          <span className='flex items-center gap-1'>
            <UsersIcon aria-hidden />
            {t('memberCount', { count: project.totalMembers })}
          </span>
          {archived && project.archivedAt ? (
            <span>
              {t('archivedOn', { date: format.dateTime(new Date(project.archivedAt), { dateStyle: 'medium' }) })}
            </span>
          ) : joined ? (
            <span>
              {t('createdOn', { date: format.dateTime(new Date(project.createdAt), { dateStyle: 'medium' }) })}
            </span>
          ) : (
            <Button
              size='sm'
              className='relative z-10'
              disabled={pending}
              onClick={() =>
                run(
                  () => joinProjectAction(scope),
                  () => router.push(href)
                )
              }
            >
              {t('join')}
            </Button>
          )}
        </div>
      </div>
      <ConfirmDialog
        open={confirm === 'leave'}
        onOpenChange={open => !open && setConfirm(null)}
        title={t('leaveTitle', { name: project.name })}
        description={t('leaveDescription')}
        confirmLabel={t('leave')}
        pending={pending}
        onConfirm={() =>
          run(
            () => leaveProjectAction(scope),
            () => setConfirm(null)
          )
        }
      />
      <ConfirmDialog
        open={confirm === 'delete'}
        onOpenChange={open => !open && setConfirm(null)}
        title={t('deleteTitle', { name: project.name })}
        description={t('deleteDescription')}
        confirmLabel={tc('delete')}
        pending={pending}
        onConfirm={() =>
          run(
            () => deleteProjectAction(scope),
            () => setConfirm(null)
          )
        }
      />
    </article>
  )
}
