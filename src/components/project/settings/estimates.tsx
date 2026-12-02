'use client'

import { CheckIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/custom/confirm-dialog'
import { SelectField } from '@/components/ui/custom/select-field'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Item, ItemGroup } from '@/components/ui/item'
import { useServerAction } from '@/hooks/use-server-action'
import {
  addEstimatePointAction,
  createEstimateAction,
  deleteEstimateAction,
  deleteEstimatePointAction,
  setProjectEstimateAction,
  updateEstimateAction
} from '@/server/web/actions/estimate'
import type { EstimatePointOption, EstimateView } from '@/types/issue/view-schema'

type EstimateType = EstimateView['type']

/** Plane's estimate templates. Points must be numbers; categories are free text up to 20 characters. */
const TEMPLATES: Record<EstimateType, { key: string; values: string[] }[]> = {
  points: [
    { key: 'fibonacci', values: ['1', '2', '3', '5', '8', '13'] },
    { key: 'linear', values: ['1', '2', '3', '4', '5', '6'] },
    { key: 'squares', values: ['1', '4', '9', '16', '25', '36'] }
  ],
  categories: [
    { key: 'tShirt', values: ['XS', 'S', 'M', 'L', 'XL', 'XXL'] },
    { key: 'easyToHard', values: ['Easy', 'Medium', 'Hard', 'Very hard'] }
  ]
}

const isNumber = (value: string) => value.trim() !== '' && Number.isFinite(Number(value))

export function ProjectEstimates({
  slug,
  projectId,
  estimates,
  activeId,
  canEdit
}: {
  slug: string
  projectId: number
  estimates: EstimateView[]
  activeId: number | null
  canEdit: boolean
}) {
  const t = useTranslations('estimate')
  const tc = useTranslations('common')
  const { pending, run } = useServerAction()
  const [creating, setCreating] = useState(false)
  const [deleting, setDeleting] = useState<EstimateView | null>(null)
  const scope = { slug, projectId }
  const active = estimates.find(item => item.id === activeId) ?? null
  const others = estimates.filter(item => item.id !== activeId)

  return (
    <div className='space-y-6'>
      <div className='flex items-start justify-between gap-3'>
        <div>
          <h2 className='text-lg font-semibold'>{t('title')}</h2>
          <p className='text-sm text-muted-foreground'>{t('description')}</p>
        </div>
        {canEdit && (
          <Button onClick={() => setCreating(true)}>
            <PlusIcon />
            {t('create')}
          </Button>
        )}
      </div>

      {active ? (
        <EstimateCard scope={scope} estimate={active} active canEdit={canEdit} />
      ) : (
        <p className='rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground'>{t('off')}</p>
      )}

      {others.length > 0 && (
        <section className='space-y-2'>
          <h3 className='text-sm font-medium text-muted-foreground'>{t('others')}</h3>
          <ItemGroup render={<ul />} className='gap-0 rounded-lg border'>
            {others.map(estimate => (
              <Item render={<li />} variant='row' key={estimate.id} className='gap-2 py-2'>
                <span className='font-medium'>{estimate.name}</span>
                <Badge variant='secondary'>{t(`type.${estimate.type}`)}</Badge>
                <span className='min-w-0 flex-1 truncate text-sm text-muted-foreground'>
                  {estimate.points.map(point => point.value).join(', ')}
                </span>
                {canEdit && (
                  <>
                    <Button
                      size='sm'
                      variant='secondary'
                      disabled={pending}
                      onClick={() => run(() => setProjectEstimateAction(scope, estimate.id))}
                    >
                      <CheckIcon />
                      {t('use')}
                    </Button>
                    <Button
                      size='icon-sm'
                      variant='destructive'
                      aria-label={t('deleteTitle', { name: estimate.name })}
                      onClick={() => setDeleting(estimate)}
                    >
                      <TrashIcon />
                    </Button>
                  </>
                )}
              </Item>
            ))}
          </ItemGroup>
        </section>
      )}

      {active && canEdit && (
        <section className='flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4'>
          <div>
            <p className='text-sm font-medium'>{t('turnOff')}</p>
            <p className='text-sm text-muted-foreground'>{t('turnOffDescription')}</p>
          </div>
          <div className='flex gap-2'>
            <Button
              variant='secondary'
              disabled={pending}
              onClick={() => run(() => setProjectEstimateAction(scope, null))}
            >
              {t('turnOff')}
            </Button>
            <Button variant='destructive' onClick={() => setDeleting(active)}>
              {tc('delete')}
            </Button>
          </div>
        </section>
      )}

      <CreateEstimateDialog open={creating} onOpenChange={setCreating} scope={scope} />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={open => !open && setDeleting(null)}
        title={t('deleteTitle', { name: deleting?.name ?? '' })}
        description={t('deleteDescription')}
        confirmLabel={tc('delete')}
        pending={pending}
        onConfirm={() =>
          deleting &&
          run(
            () => deleteEstimateAction(scope, deleting.id),
            () => setDeleting(null)
          )
        }
      />
    </div>
  )
}

function EstimateCard({
  scope,
  estimate,
  active,
  canEdit
}: {
  scope: { slug: string; projectId: number }
  estimate: EstimateView
  active: boolean
  canEdit: boolean
}) {
  const t = useTranslations('estimate')
  const tc = useTranslations('common')
  const { pending, run } = useServerAction()
  const [values, setValues] = useState<Record<number, string>>({})
  const [adding, setAdding] = useState('')
  const [removing, setRemoving] = useState<EstimatePointOption | null>(null)
  const [replacement, setReplacement] = useState('')
  const changed = estimate.points.filter(point => values[point.id] !== undefined && values[point.id] !== point.value)
  const valid = (value: string) =>
    value.trim().length > 0 && value.length <= 20 && (estimate.type !== 'points' || isNumber(value))

  return (
    <section aria-label={estimate.name} className='space-y-3 rounded-lg border p-4'>
      <div className='flex items-center gap-2'>
        <h3 className='font-semibold'>{estimate.name}</h3>
        <Badge variant='secondary'>{t(`type.${estimate.type}`)}</Badge>
        {active && <Badge>{t('inUse')}</Badge>}
      </div>
      <ul className='space-y-1.5'>
        {estimate.points.map(point => (
          <li key={point.id} className='flex items-center gap-2'>
            <Input
              aria-label={t('pointValue', { key: point.key })}
              disabled={!canEdit}
              maxLength={20}
              inputMode={estimate.type === 'points' ? 'decimal' : undefined}
              value={values[point.id] ?? point.value}
              onChange={event => setValues(previous => ({ ...previous, [point.id]: event.target.value }))}
              aria-invalid={!valid(values[point.id] ?? point.value)}
              className='max-w-48'
            />
            {canEdit && (
              <Button
                size='icon-sm'
                variant='destructive'
                aria-label={t('deletePoint', { value: point.value })}
                disabled={estimate.points.length <= 2}
                title={estimate.points.length <= 2 ? t('minPoints') : undefined}
                onClick={() => {
                  setReplacement('')
                  setRemoving(point)
                }}
              >
                <TrashIcon />
              </Button>
            )}
          </li>
        ))}
      </ul>
      {canEdit && (
        <div className='flex flex-wrap items-center gap-2'>
          <form
            className='flex items-center gap-2'
            onSubmit={event => {
              event.preventDefault()
              if (!valid(adding)) return
              const key = Math.max(0, ...estimate.points.map(point => point.key)) + 1
              run(
                () => addEstimatePointAction(scope, estimate.id, { key, value: adding.trim() }),
                () => setAdding('')
              )
            }}
          >
            <Input
              aria-label={t('newPoint')}
              placeholder={t('newPoint')}
              maxLength={20}
              value={adding}
              onChange={event => setAdding(event.target.value)}
              className='max-w-48'
            />
            <Button type='submit' variant='secondary' disabled={pending || !valid(adding)}>
              <PlusIcon />
              {tc('add')}
            </Button>
          </form>
          <Button
            className='ml-auto'
            disabled={pending || !changed.length || !changed.every(point => valid(values[point.id]))}
            onClick={() =>
              run(
                () =>
                  updateEstimateAction(scope, estimate.id, {
                    estimate_points: changed.map(point => ({ id: point.id, value: values[point.id].trim() }))
                  }),
                () => setValues({})
              )
            }
          >
            {tc('save')}
          </Button>
        </div>
      )}
      {estimate.type === 'points' && <p className='text-xs text-muted-foreground'>{t('pointsHint')}</p>}
      <Dialog open={removing !== null} onOpenChange={open => !open && setRemoving(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('deletePoint', { value: removing?.value ?? '' })}</DialogTitle>
          </DialogHeader>
          <div className='space-y-1.5'>
            <Label htmlFor='estimate-replacement'>{t('replacement')}</Label>
            <SelectField
              id='estimate-replacement'
              value={replacement}
              onValueChange={setReplacement}
              items={[
                { value: '', label: t('noReplacement') },
                ...estimate.points
                  .filter(point => point.id !== removing?.id)
                  .map(point => ({ value: String(point.id), label: point.value }))
              ]}
            />
          </div>
          <DialogFooter>
            <Button variant='secondary' onClick={() => setRemoving(null)}>
              {tc('cancel')}
            </Button>
            <Button
              variant='destructive'
              disabled={pending}
              onClick={() =>
                removing &&
                run(
                  () =>
                    deleteEstimatePointAction(
                      scope,
                      estimate.id,
                      removing.id,
                      replacement ? Number(replacement) : null
                    ),
                  () => setRemoving(null)
                )
              }
            >
              {tc('delete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}

function CreateEstimateDialog({
  open,
  onOpenChange,
  scope
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  scope: { slug: string; projectId: number }
}) {
  const t = useTranslations('estimate')
  const tc = useTranslations('common')
  const { pending, run } = useServerAction()
  const [type, setType] = useState<EstimateType>('points')
  const [template, setTemplate] = useState('fibonacci')
  const [name, setName] = useState('')
  const [values, setValues] = useState(TEMPLATES.points[0].values)
  const chooseType = (next: EstimateType) => {
    setType(next)
    setTemplate(TEMPLATES[next][0].key)
    setValues(TEMPLATES[next][0].values)
  }
  const valid =
    values.length >= 2 &&
    values.every(value => value.trim() && value.length <= 20 && (type !== 'points' || isNumber(value)))

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='sm:max-w-lg'>
        <form
          className='space-y-4'
          onSubmit={event => {
            event.preventDefault()
            if (!valid) return
            run(
              () =>
                createEstimateAction(scope, {
                  estimate: { name: name.trim() || t(`template.${template as TemplateKey}`), type },
                  estimate_points: values.map((value, index) => ({ key: index + 1, value: value.trim() }))
                }),
              () => {
                onOpenChange(false)
                setName('')
                chooseType('points')
              }
            )
          }}
        >
          <DialogHeader>
            <DialogTitle>{t('create')}</DialogTitle>
          </DialogHeader>
          <div className='grid gap-3 sm:grid-cols-2'>
            <div className='space-y-1.5'>
              <Label htmlFor='estimate-type'>{t('typeLabel')}</Label>
              <SelectField
                id='estimate-type'
                value={type}
                onValueChange={value => chooseType(value as EstimateType)}
                items={[
                  { value: 'points', label: t('type.points') },
                  { value: 'categories', label: t('type.categories') }
                ]}
              />
            </div>
            <div className='space-y-1.5'>
              <Label htmlFor='estimate-template'>{t('templateLabel')}</Label>
              <SelectField
                id='estimate-template'
                value={template}
                onValueChange={value => {
                  setTemplate(value)
                  setValues(TEMPLATES[type].find(item => item.key === value)?.values ?? values)
                }}
                items={TEMPLATES[type].map(item => ({
                  value: item.key,
                  label: t(`template.${item.key as TemplateKey}`)
                }))}
              />
            </div>
          </div>
          <div className='space-y-1.5'>
            <Label htmlFor='estimate-name'>{t('name')}</Label>
            <Input
              id='estimate-name'
              maxLength={255}
              placeholder={t(`template.${template as TemplateKey}`)}
              value={name}
              onChange={event => setName(event.target.value)}
            />
          </div>
          <div className='space-y-1.5'>
            <p className='text-sm font-medium'>{t('points')}</p>
            <div className='grid grid-cols-3 gap-2'>
              {values.map((value, index) => (
                <Input
                  key={index}
                  aria-label={t('pointValue', { key: index + 1 })}
                  maxLength={20}
                  value={value}
                  aria-invalid={!(value.trim() && (type !== 'points' || isNumber(value)))}
                  onChange={event =>
                    setValues(previous => previous.map((item, at) => (at === index ? event.target.value : item)))
                  }
                />
              ))}
            </div>
            {type === 'points' && <p className='text-xs text-muted-foreground'>{t('pointsHint')}</p>}
          </div>
          <DialogFooter>
            <Button type='button' variant='secondary' onClick={() => onOpenChange(false)}>
              {tc('cancel')}
            </Button>
            <Button type='submit' disabled={pending || !valid}>
              {t('create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

type TemplateKey = 'fibonacci' | 'linear' | 'squares' | 'tShirt' | 'easyToHard'
