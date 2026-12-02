'use client'

import { PencilSimpleIcon, PlusIcon, StarIcon, TrashIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { StateGroupIcon } from '@/components/issue/icons'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/custom/confirm-dialog'
import { Input } from '@/components/ui/input'
import { Item, ItemGroup } from '@/components/ui/item'
import { useServerAction } from '@/hooks/use-server-action'
import {
  createStateAction,
  deleteStateAction,
  setDefaultStateAction,
  updateStateAction
} from '@/server/web/actions/project'
import { STATE_GROUPS, type StateGroup, type StateOption } from '@/types/issue/view-schema'

const GROUP_COLORS: Record<StateGroup, string> = {
  backlog: '#60646C',
  unstarted: '#60646C',
  started: '#F59E0B',
  completed: '#46A758',
  cancelled: '#9AA4BC'
}

export function ProjectStates({
  slug,
  projectId,
  states,
  canEdit
}: {
  slug: string
  projectId: number
  states: StateOption[]
  canEdit: boolean
}) {
  const t = useTranslations('projectSettings')
  const ti = useTranslations('issue')
  const [adding, setAdding] = useState<StateGroup | null>(null)
  const scope = { slug, projectId }

  return (
    <div className='space-y-4'>
      <div>
        <h2 className='text-lg font-semibold'>{t('states')}</h2>
        <p className='text-sm text-muted-foreground'>{t('statesDescription')}</p>
      </div>
      {STATE_GROUPS.map(group => {
        const items = states.filter(state => state.group === group)
        return (
          <section key={group} className='rounded-lg border'>
            <header className='flex items-center justify-between border-b bg-muted/40 px-3 py-2'>
              <h3 className='flex items-center gap-2 text-sm font-medium'>
                <StateGroupIcon group={group} color={GROUP_COLORS[group]} />
                {ti(`stateGroup.${group}`)}
              </h3>
              {canEdit && (
                <Button size='icon-sm' variant='ghost' aria-label={t('addState')} onClick={() => setAdding(group)}>
                  <PlusIcon />
                </Button>
              )}
            </header>
            <ItemGroup render={<ul />} className='gap-0'>
              {adding === group && (
                <Item render={<li />} variant='row' className='block p-2'>
                  <StateForm
                    initial={{ name: '', color: GROUP_COLORS[group], description: '' }}
                    onCancel={() => setAdding(null)}
                    onSubmit={(value, run) =>
                      run(
                        () => createStateAction(scope, { ...value, group }),
                        () => setAdding(null)
                      )
                    }
                  />
                </Item>
              )}
              {items.map(state => (
                <StateRow key={state.id} scope={scope} state={state} canEdit={canEdit} isOnly={items.length === 1} />
              ))}
            </ItemGroup>
          </section>
        )
      })}
    </div>
  )
}

type StateValue = { name: string; color: string; description: string }
type Run = ReturnType<typeof useServerAction>['run']

function StateRow({
  scope,
  state,
  canEdit,
  isOnly
}: {
  scope: { slug: string; projectId: number }
  state: StateOption
  canEdit: boolean
  isOnly: boolean
}) {
  const t = useTranslations('projectSettings')
  const tc = useTranslations('common')
  const { pending, run } = useServerAction()
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)

  if (editing)
    return (
      <Item render={<li />} variant='row' className='block p-2'>
        <StateForm
          initial={{ name: state.name, color: state.color, description: state.description ?? '' }}
          onCancel={() => setEditing(false)}
          onSubmit={(value, runAction) =>
            runAction(
              () => updateStateAction(scope, state.id, value),
              () => setEditing(false)
            )
          }
        />
      </Item>
    )

  return (
    <Item render={<li />} variant='row' className='group gap-3 py-2 flex-nowrap'>
      <span aria-hidden className='size-3 shrink-0 rounded-full' style={{ backgroundColor: state.color }} />
      <div className='min-w-0 flex-1'>
        <p className='flex items-center gap-2 text-sm font-medium'>
          {state.name}
          {state.default && <Badge variant='secondary'>{t('default')}</Badge>}
        </p>
        {state.description && <p className='truncate text-xs text-muted-foreground'>{state.description}</p>}
      </div>
      {canEdit && (
        <div className='flex items-center gap-1 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100'>
          {!state.default && (
            <Button
              size='sm'
              variant='ghost'
              disabled={pending}
              onClick={() => run(() => setDefaultStateAction(scope, state.id))}
            >
              <StarIcon />
              {t('markDefault')}
            </Button>
          )}
          <Button size='icon-sm' variant='secondary' aria-label={tc('edit')} onClick={() => setEditing(true)}>
            <PencilSimpleIcon />
          </Button>
          {!state.default && !isOnly && (
            <Button size='icon-sm' variant='destructive' aria-label={tc('delete')} onClick={() => setDeleting(true)}>
              <TrashIcon />
            </Button>
          )}
        </div>
      )}
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={t('deleteState', { name: state.name })}
        description={t('deleteStateDescription')}
        confirmLabel={tc('delete')}
        pending={pending}
        onConfirm={() =>
          run(
            () => deleteStateAction(scope, state.id),
            () => setDeleting(false)
          )
        }
      />
    </Item>
  )
}

function StateForm({
  initial,
  onCancel,
  onSubmit
}: {
  initial: StateValue
  onCancel: () => void
  onSubmit: (value: StateValue, run: Run) => void
}) {
  const t = useTranslations('projectSettings')
  const tc = useTranslations('common')
  const { pending, run } = useServerAction()
  const [value, setValue] = useState(initial)
  return (
    <form
      className='flex flex-wrap items-center gap-2'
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
        placeholder={t('stateName')}
        maxLength={255}
        value={value.name}
        onChange={event => setValue({ ...value, name: event.target.value })}
        className='w-40 flex-1'
      />
      <Input
        aria-label={tc('description')}
        placeholder={tc('description')}
        maxLength={10000}
        value={value.description}
        onChange={event => setValue({ ...value, description: event.target.value })}
        className='w-48 flex-[2]'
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
