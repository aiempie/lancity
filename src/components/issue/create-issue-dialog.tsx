'use client'

import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ProjectLogo } from '@/components/workspace/logos'
import { EFileAssetType } from '@/types/editor/schema'
import type { IssueRow } from '@/types/issue/view-schema'
import { hasEditorContent, hasPendingUploads, IssueTextEditor } from './description-editor'
import { DatePicker, EstimatePicker, LabelsPicker, MembersPicker, PriorityPicker, StatePicker } from './pickers'
import { useIssueView } from './view-context'

/** Plane's "Create work item" modal. "Create more" keeps it open with the same properties for the next item. */
export function CreateIssueDialog() {
  const { createDefaults, closeCreate } = useIssueView()
  return (
    <Dialog open={createDefaults !== null} onOpenChange={open => !open && closeCreate()}>
      <DialogContent className='sm:max-w-2xl'>
        {createDefaults !== null && <CreateIssueForm defaults={createDefaults} onDone={closeCreate} />}
      </DialogContent>
    </Dialog>
  )
}

function CreateIssueForm({ defaults, onDone }: { defaults: Partial<IssueRow>; onDone: () => void }) {
  const t = useTranslations('issue')
  const tc = useTranslations('common')
  const { slug, project, options, createIssue } = useIssueView()
  const initial = () => ({
    name: '',
    description: '',
    stateId: defaults.stateId ?? options.states.find(state => state.default)?.id ?? options.states[0]?.id ?? null,
    priority: defaults.priority ?? ('none' as IssueRow['priority']),
    assigneeIds: defaults.assigneeIds ?? [],
    labelIds: defaults.labelIds ?? [],
    startDate: defaults.startDate ?? null,
    targetDate: defaults.targetDate ?? null,
    estimatePointId: defaults.estimatePointId ?? null
  })
  const [value, setValue] = useState(initial)
  const [more, setMore] = useState(false)
  const [pending, setPending] = useState(false)
  // A new key empties the description editor for the next item.
  const [round, setRound] = useState(0)
  const set = (patch: Partial<typeof value>) => setValue(previous => ({ ...previous, ...patch }))

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!value.name.trim() || hasPendingUploads(value.description)) return
    setPending(true)
    const id = await createIssue({
      name: value.name.trim(),
      descriptionHtml: hasEditorContent(value.description) ? value.description : undefined,
      stateId: value.stateId,
      priority: value.priority,
      assigneeIds: value.assigneeIds,
      labelIds: value.labelIds,
      startDate: value.startDate,
      targetDate: value.targetDate,
      estimatePointId: value.estimatePointId
    })
    setPending(false)
    if (id === null) return
    if (more) {
      set({ name: '', description: '' })
      setRound(previous => previous + 1)
    } else onDone()
  }

  return (
    <form onSubmit={submit} className='space-y-4'>
      <DialogHeader>
        <DialogTitle className='flex items-center gap-2'>
          <ProjectLogo logoProps={null} identifier={project.identifier} />
          {t('createTitle')}
        </DialogTitle>
      </DialogHeader>
      <div className='space-y-1.5'>
        <Label htmlFor='issue-title' className='sr-only'>
          {t('properties.title')}
        </Label>
        <Input
          id='issue-title'
          autoFocus
          required
          maxLength={255}
          placeholder={t('properties.title')}
          value={value.name}
          onChange={event => set({ name: event.target.value })}
          className='h-10 text-base'
        />
      </div>
      <div className='rounded-md border px-2 py-1'>
        <IssueTextEditor
          key={round}
          id={`issue-create-${project.id}-${round}`}
          variant='rich'
          scope={{ workspaceSlug: slug, projectId: project.id, entityType: EFileAssetType.ISSUE_DESCRIPTION }}
          members={options.members}
          initialValue=''
          editable
          placeholder={t('descriptionPlaceholder')}
          onChange={description => set({ description })}
          className='max-h-80 min-h-28 overflow-y-auto'
        />
      </div>
      <div className='flex flex-wrap items-center gap-1.5'>
        <StatePicker states={options.states} value={value.stateId} onChange={stateId => set({ stateId })} />
        <PriorityPicker value={value.priority} showLabel onChange={priority => set({ priority })} />
        <MembersPicker
          members={options.members}
          value={value.assigneeIds}
          onChange={assigneeIds => set({ assigneeIds })}
        />
        {options.estimate && (
          <EstimatePicker
            estimate={options.estimate}
            value={value.estimatePointId}
            onChange={estimatePointId => set({ estimatePointId })}
          />
        )}
        <LabelsPicker labels={options.labels} value={value.labelIds} onChange={labelIds => set({ labelIds })} />
        <DatePicker
          kind='start'
          value={value.startDate}
          max={value.targetDate}
          onChange={startDate => set({ startDate })}
        />
        <DatePicker
          kind='due'
          value={value.targetDate}
          min={value.startDate}
          onChange={targetDate => set({ targetDate })}
        />
      </div>
      <DialogFooter className='items-center sm:justify-between'>
        <label className='flex items-center gap-2 text-sm'>
          <Checkbox checked={more} onCheckedChange={checked => setMore(Boolean(checked))} />
          {t('createMore')}
        </label>
        <div className='flex gap-2'>
          <Button type='button' variant='secondary' onClick={onDone}>
            {tc('cancel')}
          </Button>
          <Button type='submit' disabled={pending || !value.name.trim() || hasPendingUploads(value.description)}>
            {t('create')}
          </Button>
        </div>
      </DialogFooter>
    </form>
  )
}
