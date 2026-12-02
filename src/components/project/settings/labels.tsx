'use client'

import { PencilSimpleIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/custom/confirm-dialog'
import { SelectField } from '@/components/ui/custom/select-field'
import { Input } from '@/components/ui/input'
import { Item, ItemGroup } from '@/components/ui/item'
import { useServerAction } from '@/hooks/use-server-action'
import { createLabelAction, deleteLabelAction, updateLabelAction } from '@/server/web/actions/project'
import type { LabelOption } from '@/types/issue/view-schema'

/** Plane's label color presets. */
export const LABEL_COLORS = ['#FF6B00', '#8CC1FF', '#FCBE1D', '#18904F', '#ADF672', '#05C3FF', '#5C5C5C']

type LabelValue = { name: string; color: string; parentId: number | null }

export function ProjectLabels({
  slug,
  projectId,
  labels,
  canEdit
}: {
  slug: string
  projectId: number
  labels: LabelOption[]
  canEdit: boolean
}) {
  const t = useTranslations('projectSettings')
  const [adding, setAdding] = useState(false)
  const scope = { slug, projectId }
  const roots = labels.filter(label => !label.parentId || !labels.some(item => item.id === label.parentId))

  return (
    <div className='space-y-4'>
      <div className='flex items-start justify-between gap-3'>
        <div>
          <h2 className='text-lg font-semibold'>{t('labels')}</h2>
          <p className='text-sm text-muted-foreground'>{t('labelsDescription')}</p>
        </div>
        {canEdit && (
          <Button onClick={() => setAdding(true)}>
            <PlusIcon />
            {t('addLabel')}
          </Button>
        )}
      </div>
      <ItemGroup render={<ul />} className='gap-0 rounded-lg border'>
        {adding && (
          <Item render={<li />} variant='row' className='block p-2'>
            <LabelForm
              labels={labels}
              initial={{ name: '', color: LABEL_COLORS[labels.length % LABEL_COLORS.length], parentId: null }}
              onCancel={() => setAdding(false)}
              onSubmit={(value, run) =>
                run(
                  () => createLabelAction(scope, value),
                  () => setAdding(false)
                )
              }
            />
          </Item>
        )}
        {roots.map(label => (
          <LabelRow key={label.id} scope={scope} label={label} labels={labels} canEdit={canEdit} depth={0} />
        ))}
        {!labels.length && !adding && (
          <Item render={<li />} variant='row' className='block p-6 text-center text-sm text-muted-foreground'>
            {t('noLabels')}
          </Item>
        )}
      </ItemGroup>
    </div>
  )
}

type Run = ReturnType<typeof useServerAction>['run']

function LabelRow({
  scope,
  label,
  labels,
  canEdit,
  depth
}: {
  scope: { slug: string; projectId: number }
  label: LabelOption
  labels: LabelOption[]
  canEdit: boolean
  depth: number
}) {
  const t = useTranslations('projectSettings')
  const tc = useTranslations('common')
  const { pending, run } = useServerAction()
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const children = labels.filter(item => item.parentId === label.id)

  return (
    <>
      <Item
        render={<li />}
        variant='row'
        className='group gap-3 py-2 flex-nowrap'
        style={{ paddingLeft: `${0.75 + depth * 1.5}rem` }}
      >
        {editing ? (
          <LabelForm
            labels={labels.filter(item => item.id !== label.id)}
            initial={{ name: label.name, color: label.color, parentId: label.parentId }}
            onCancel={() => setEditing(false)}
            onSubmit={(value, runAction) =>
              runAction(
                () => updateLabelAction(scope, label.id, value),
                () => setEditing(false)
              )
            }
          />
        ) : (
          <>
            <span aria-hidden className='size-3 shrink-0 rounded-full' style={{ backgroundColor: label.color }} />
            <span className='flex-1 truncate text-sm'>{label.name}</span>
            {canEdit && (
              <div className='flex items-center gap-1 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100'>
                <Button size='icon-sm' variant='secondary' aria-label={tc('edit')} onClick={() => setEditing(true)}>
                  <PencilSimpleIcon />
                </Button>
                <Button
                  size='icon-sm'
                  variant='destructive'
                  aria-label={tc('delete')}
                  onClick={() => setDeleting(true)}
                >
                  <TrashIcon />
                </Button>
              </div>
            )}
          </>
        )}
        <ConfirmDialog
          open={deleting}
          onOpenChange={setDeleting}
          title={t('deleteLabel', { name: label.name })}
          confirmLabel={tc('delete')}
          pending={pending}
          onConfirm={() =>
            run(
              () => deleteLabelAction(scope, label.id),
              () => setDeleting(false)
            )
          }
        />
      </Item>
      {children.map(child => (
        <LabelRow key={child.id} scope={scope} label={child} labels={labels} canEdit={canEdit} depth={depth + 1} />
      ))}
    </>
  )
}

function LabelForm({
  labels,
  initial,
  onCancel,
  onSubmit
}: {
  labels: LabelOption[]
  initial: LabelValue
  onCancel: () => void
  onSubmit: (value: LabelValue, run: Run) => void
}) {
  const t = useTranslations('projectSettings')
  const tc = useTranslations('common')
  const { pending, run } = useServerAction()
  const [value, setValue] = useState(initial)
  return (
    <form
      className='flex flex-1 flex-wrap items-center gap-2'
      onSubmit={event => {
        event.preventDefault()
        onSubmit({ ...value, name: value.name.trim() }, run)
      }}
    >
      <Input
        type='color'
        aria-label={tc('color')}
        value={value.color}
        onChange={event => setValue({ ...value, color: event.target.value })}
        className='size-8 shrink-0 cursor-pointer p-0.5'
      />
      <Input
        required
        autoFocus
        aria-label={tc('name')}
        placeholder={t('labelName')}
        maxLength={255}
        value={value.name}
        onChange={event => setValue({ ...value, name: event.target.value })}
        className='w-40 flex-1'
      />
      <SelectField
        aria-label={t('parentLabel')}
        className='w-44'
        value={value.parentId ? String(value.parentId) : ''}
        onValueChange={next => setValue({ ...value, parentId: next ? Number(next) : null })}
        items={[
          { value: '', label: t('noParent') },
          ...labels.filter(label => !label.parentId).map(label => ({ value: String(label.id), label: label.name }))
        ]}
      />
      <Button type='button' variant='secondary' onClick={onCancel}>
        {tc('cancel')}
      </Button>
      <Button type='submit' disabled={pending || !value.name.trim()}>
        {tc('save')}
      </Button>
    </form>
  )
}
