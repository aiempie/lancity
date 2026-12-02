'use client'

import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { ConfirmDialog } from '@/components/ui/custom/confirm-dialog'
import { SelectField } from '@/components/ui/custom/select-field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Item, ItemGroup } from '@/components/ui/item'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { deleteProjectAction, setProjectArchivedAction, updateProjectAction } from '@/server/web/actions/project'

type Member = { memberId: number; name: string }

/** Plane's project features (Settings > Features); each adds a section to the project. */
const FEATURES = ['cycleView', 'moduleView', 'issueViewsView', 'pageView', 'intakeView'] as const
type FeatureKey = (typeof FEATURES)[number]

export function ProjectGeneralForm({
  slug,
  project,
  members,
  canEdit
}: {
  slug: string
  project: {
    id: number
    name: string
    identifier: string
    description: string
    network: number
    projectLeadId: number | null
    defaultAssigneeId: number | null
    features: Record<FeatureKey, boolean>
  }
  members: Member[]
  canEdit: boolean
}) {
  const t = useTranslations('projectSettings')
  const tp = useTranslations('project')
  const tc = useTranslations('common')
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [name, setName] = useState(project.name)
  const [identifier, setIdentifier] = useState(project.identifier)
  const [description, setDescription] = useState(project.description)
  const [network, setNetwork] = useState(String(project.network))
  const [lead, setLead] = useState(String(project.projectLeadId ?? ''))
  const [assignee, setAssignee] = useState(String(project.defaultAssigneeId ?? ''))
  const [confirm, setConfirm] = useState<'archive' | 'delete' | null>(null)
  const scope = { slug, projectId: project.id }
  const memberItems = [
    { value: '', label: tc('none') },
    ...members.map(member => ({ value: String(member.memberId), label: member.name }))
  ]

  function submit(event: React.FormEvent) {
    event.preventDefault()
    run(
      () =>
        updateProjectAction(scope, {
          name: name.trim(),
          identifier,
          description,
          network: Number(network),
          projectLeadId: lead ? Number(lead) : null,
          defaultAssigneeId: assignee ? Number(assignee) : null
        }),
      () => toast.success(t('saved'))
    )
  }

  return (
    <div className='space-y-10'>
      <form onSubmit={submit} className='space-y-4'>
        <h2 className='text-lg font-semibold'>{t('general')}</h2>
        <fieldset disabled={!canEdit} className='space-y-4'>
          <div className='grid gap-3 sm:grid-cols-[1fr_10rem]'>
            <div className='space-y-1.5'>
              <Label htmlFor='settings-name'>{tp('name')}</Label>
              <Input id='settings-name' required maxLength={255} value={name} onChange={e => setName(e.target.value)} />
            </div>
            <div className='space-y-1.5'>
              <Label htmlFor='settings-identifier'>{tp('identifier')}</Label>
              <Input
                id='settings-identifier'
                required
                maxLength={12}
                value={identifier}
                onChange={e => setIdentifier(e.target.value.replace(/[^a-zA-Z0-9_]/g, '').toUpperCase())}
              />
            </div>
          </div>
          <div className='space-y-1.5'>
            <Label htmlFor='settings-description'>{tc('description')}</Label>
            <Textarea
              id='settings-description'
              maxLength={10000}
              value={description}
              onChange={e => setDescription(e.target.value)}
            />
          </div>
          <div className='grid gap-3 sm:grid-cols-3'>
            <div className='space-y-1.5'>
              <Label htmlFor='settings-network'>{tp('visibility')}</Label>
              <SelectField
                id='settings-network'
                disabled={!canEdit}
                value={network}
                onValueChange={setNetwork}
                items={[
                  { value: '2', label: tp('public') },
                  { value: '0', label: tp('private') }
                ]}
              />
            </div>
            <div className='space-y-1.5'>
              <Label htmlFor='settings-lead'>{t('lead')}</Label>
              <SelectField
                id='settings-lead'
                disabled={!canEdit}
                value={lead}
                onValueChange={setLead}
                items={memberItems}
              />
            </div>
            <div className='space-y-1.5'>
              <Label htmlFor='settings-assignee'>{t('defaultAssignee')}</Label>
              <SelectField
                id='settings-assignee'
                disabled={!canEdit}
                value={assignee}
                onValueChange={setAssignee}
                items={memberItems}
              />
            </div>
          </div>
          {canEdit && (
            <Button type='submit' disabled={pending || !name.trim() || !identifier}>
              {pending ? tc('saving') : tc('save')}
            </Button>
          )}
        </fieldset>
      </form>
      <section aria-labelledby='project-features' className='space-y-2'>
        <h2 id='project-features' className='text-lg font-semibold'>
          {t('features')}
        </h2>
        <ItemGroup render={<ul />} className='gap-0 rounded-lg border'>
          {FEATURES.map(key => (
            <Item render={<li />} variant='row' key={key} className='gap-3 flex-nowrap'>
              <div className='min-w-0 flex-1'>
                <p className='text-sm font-medium'>{t(`feature.${key}.title`)}</p>
                <p className='text-xs text-muted-foreground'>{t(`feature.${key}.description`)}</p>
              </div>
              <Checkbox
                aria-label={t(`feature.${key}.title`)}
                checked={project.features[key]}
                disabled={!canEdit || pending}
                onCheckedChange={checked => run(() => updateProjectAction(scope, { [key]: Boolean(checked) }))}
              />
            </Item>
          ))}
        </ItemGroup>
      </section>
      {canEdit && (
        <section className='space-y-3 rounded-lg border border-destructive/30 p-4'>
          <h2 className='font-semibold'>{t('dangerZone')}</h2>
          <div className='flex flex-wrap items-center justify-between gap-3'>
            <div>
              <p className='text-sm font-medium'>{tp('archive')}</p>
              <p className='text-sm text-muted-foreground'>{t('archiveDescription')}</p>
            </div>
            <Button variant='destructive' onClick={() => setConfirm('archive')}>
              {tp('archive')}
            </Button>
          </div>
          <div className='flex flex-wrap items-center justify-between gap-3'>
            <div>
              <p className='text-sm font-medium'>{t('deleteProject')}</p>
              <p className='text-sm text-muted-foreground'>{tp('deleteDescription')}</p>
            </div>
            <Button variant='destructive' onClick={() => setConfirm('delete')}>
              {tc('delete')}
            </Button>
          </div>
        </section>
      )}
      <ConfirmDialog
        open={confirm === 'archive'}
        onOpenChange={open => !open && setConfirm(null)}
        title={tp('archiveTitle', { name: project.name })}
        description={t('archiveDescription')}
        confirmLabel={tp('archive')}
        pending={pending}
        onConfirm={() =>
          run(
            () => setProjectArchivedAction(scope, true),
            () => router.push(linkto.workspaceProjects(slug))
          )
        }
      />
      <ConfirmDialog
        open={confirm === 'delete'}
        onOpenChange={open => !open && setConfirm(null)}
        title={tp('deleteTitle', { name: project.name })}
        description={tp('deleteDescription')}
        confirmLabel={tc('delete')}
        pending={pending}
        onConfirm={() =>
          run(
            () => deleteProjectAction(scope),
            () => router.push(linkto.workspaceProjects(slug))
          )
        }
      />
    </div>
  )
}
