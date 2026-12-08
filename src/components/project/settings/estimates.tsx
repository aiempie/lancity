'use client'

import { ArrowsLeftRightIcon, CheckIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react'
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
  estimateValueError,
  estimateValuesError,
  formatEstimateValue,
  type EstimateValueError
} from '@/lib/estimate/value'
import {
  addEstimatePointAction,
  createEstimateAction,
  deleteEstimateAction,
  deleteEstimatePointAction,
  setProjectEstimateAction,
  updateEstimateAction
} from '@/server/web/actions/estimate'
import {
  ESTIMATE_TYPES,
  type EstimatePointOption,
  type EstimateType,
  type EstimateView
} from '@/types/issue/view-schema'

type Scope = { slug: string; projectId: number }
type TemplateKey = 'fibonacci' | 'linear' | 'squares' | 'tShirt' | 'easyToHard' | 'hours' | 'custom'

/**
 * Estimate templates, plus "Custom" for every type (starting from two values). Time values are minutes;
 * "Hours" uses the standard preset (1h, 2h, 3h, 4h, 5h 30m, 6h 30m).
 */
const TEMPLATES: Record<EstimateType, { key: TemplateKey; values: string[] }[]> = {
  points: [
    { key: 'fibonacci', values: ['1', '2', '3', '5', '8', '13'] },
    { key: 'linear', values: ['1', '2', '3', '4', '5', '6'] },
    { key: 'squares', values: ['1', '4', '9', '16', '25', '36'] },
    { key: 'custom', values: ['1', '2'] }
  ],
  categories: [
    { key: 'tShirt', values: ['XS', 'S', 'M', 'L', 'XL', 'XXL'] },
    { key: 'easyToHard', values: ['Easy', 'Medium', 'Hard', 'Very hard'] },
    { key: 'custom', values: ['Easy', 'Hard'] }
  ],
  time: [
    { key: 'hours', values: ['60', '120', '180', '240', '330', '390'] },
    { key: 'custom', values: ['60', '120'] }
  ]
}
const MIN_VALUES = 2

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
        <EstimateCard key={`${active.id}-${active.type}`} scope={scope} estimate={active} active canEdit={canEdit} />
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
                  {estimate.points.map(point => formatEstimateValue(estimate.type, point.value)).join(', ')}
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

      {creating && <CreateEstimateDialog onClose={() => setCreating(false)} scope={scope} />}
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

/**
 * One value of an estimate. Points and categories are typed as text; a time value is entered as hours and minutes
 * and kept as minutes (`"150"` for 2h 30m).
 */
function EstimateValueInput({
  type,
  value,
  onChange,
  label,
  invalid = false,
  disabled
}: {
  type: EstimateType
  value: string
  onChange: (value: string) => void
  label: string
  invalid?: boolean
  disabled?: boolean
}) {
  const t = useTranslations('estimate')
  if (type !== 'time')
    return (
      <Input
        aria-label={label}
        disabled={disabled}
        maxLength={20}
        inputMode={type === 'points' ? 'decimal' : undefined}
        value={value}
        aria-invalid={invalid}
        onChange={event => onChange(event.target.value)}
        className='max-w-48'
      />
    )
  const minutes = /^[0-9]+$/.test(value) ? Number(value) : null
  const hours = minutes === null ? '' : String(Math.floor(minutes / 60))
  const rest = minutes === null ? '' : String(minutes % 60)
  const combine = (nextHours: string, nextMinutes: string) => {
    if (nextHours === '' && nextMinutes === '') return onChange('')
    onChange(String(Number(nextHours || 0) * 60 + Math.min(59, Number(nextMinutes || 0))))
  }
  return (
    <span role='group' aria-label={label} className='flex items-center gap-1'>
      <Input
        type='number'
        min={0}
        step={1}
        aria-label={`${label}: ${t('hours')}`}
        disabled={disabled}
        value={hours}
        aria-invalid={invalid}
        onChange={event => combine(event.target.value.replace(/\D/g, ''), rest)}
        className='w-20'
      />
      <span className='text-xs text-muted-foreground'>{t('hoursShort')}</span>
      <Input
        type='number'
        min={0}
        max={59}
        step={1}
        aria-label={`${label}: ${t('minutes')}`}
        disabled={disabled}
        value={rest}
        aria-invalid={invalid}
        onChange={event => combine(hours, event.target.value.replace(/\D/g, ''))}
        className='w-20'
      />
      <span className='text-xs text-muted-foreground'>{t('minutesShort')}</span>
    </span>
  )
}

/** The rule of the type under the values, and the first problem when there is one. */
function ValuesHint({ type, error }: { type: EstimateType; error: EstimateValueError | null }) {
  const t = useTranslations('estimate')
  if (error) return <p className='text-xs text-destructive'>{t(`error.${error}`)}</p>
  return <p className='text-xs text-muted-foreground'>{t(`hint.${type}`)}</p>
}

/** The values of an estimate being created or switched: edit each one, add more, remove down to two. */
function ValuesEditor({
  type,
  values,
  onChange,
  fixedCount = false
}: {
  type: EstimateType
  values: string[]
  onChange: (values: string[]) => void
  /** When switching the type, each value replaces the point at the same place, so none is added or removed. */
  fixedCount?: boolean
}) {
  const t = useTranslations('estimate')
  return (
    <div className='space-y-2'>
      <ul className='space-y-1.5'>
        {values.map((value, index) => (
          <li key={index} className='flex items-center gap-2'>
            <span className='w-5 text-right text-xs text-muted-foreground tabular-nums'>{index + 1}</span>
            <EstimateValueInput
              type={type}
              value={value}
              label={t('pointValue', { key: index + 1 })}
              invalid={
                estimateValueError(
                  type,
                  value,
                  values.filter((_, at) => at !== index)
                ) !== null
              }
              onChange={next => onChange(values.map((item, at) => (at === index ? next : item)))}
            />
            {!fixedCount && (
              <Button
                type='button'
                size='icon-sm'
                variant='destructive'
                aria-label={t('removeValue', { key: index + 1 })}
                disabled={values.length <= MIN_VALUES}
                title={values.length <= MIN_VALUES ? t('minPoints') : undefined}
                onClick={() => onChange(values.filter((_, at) => at !== index))}
              >
                <TrashIcon />
              </Button>
            )}
          </li>
        ))}
      </ul>
      {!fixedCount && (
        <Button type='button' size='sm' variant='secondary' onClick={() => onChange([...values, ''])}>
          <PlusIcon />
          {t('addValue')}
        </Button>
      )}
    </div>
  )
}

function EstimateCard({
  scope,
  estimate,
  active,
  canEdit
}: {
  scope: Scope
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
  const [switching, setSwitching] = useState(false)
  const current = estimate.points.map(point => values[point.id] ?? point.value)
  const changed = estimate.points.filter(point => values[point.id] !== undefined && values[point.id] !== point.value)
  const error = estimateValuesError(estimate.type, current)
  const addError = adding ? estimateValueError(estimate.type, adding, current) : null
  const label = (value: string) => formatEstimateValue(estimate.type, value)

  return (
    <section aria-label={estimate.name} className='space-y-3 rounded-lg border p-4'>
      <div className='flex flex-wrap items-center gap-2'>
        <h3 className='font-semibold'>{estimate.name}</h3>
        <Badge variant='secondary'>{t(`type.${estimate.type}`)}</Badge>
        {active && <Badge>{t('inUse')}</Badge>}
        {canEdit && (
          <Button size='sm' variant='secondary' className='ml-auto' onClick={() => setSwitching(true)}>
            <ArrowsLeftRightIcon />
            {t('changeType')}
          </Button>
        )}
      </div>
      <ul className='space-y-1.5'>
        {estimate.points.map((point, index) => (
          <li key={point.id} className='flex items-center gap-2'>
            <EstimateValueInput
              type={estimate.type}
              value={current[index]}
              label={t('pointValue', { key: point.key })}
              disabled={!canEdit}
              invalid={
                estimateValueError(
                  estimate.type,
                  current[index],
                  current.filter((_, at) => at !== index)
                ) !== null
              }
              onChange={next => setValues(previous => ({ ...previous, [point.id]: next }))}
            />
            {canEdit && (
              <Button
                size='icon-sm'
                variant='destructive'
                aria-label={t('deletePoint', { value: label(point.value) })}
                disabled={estimate.points.length <= MIN_VALUES}
                title={estimate.points.length <= MIN_VALUES ? t('minPoints') : undefined}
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
              if (!adding || addError) return
              const key = Math.max(0, ...estimate.points.map(point => point.key)) + 1
              run(
                () => addEstimatePointAction(scope, estimate.id, { key, value: adding.trim() }),
                () => setAdding('')
              )
            }}
          >
            <EstimateValueInput
              type={estimate.type}
              value={adding}
              label={t('newPoint')}
              invalid={addError !== null}
              onChange={setAdding}
            />
            <Button type='submit' variant='secondary' disabled={pending || !adding || addError !== null}>
              <PlusIcon />
              {tc('add')}
            </Button>
          </form>
          <Button
            className='ml-auto'
            disabled={pending || !changed.length || error !== null}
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
      <ValuesHint type={estimate.type} error={error ?? addError} />
      <Dialog open={removing !== null} onOpenChange={open => !open && setRemoving(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('deletePoint', { value: removing ? label(removing.value) : '' })}</DialogTitle>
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
                  .map(point => ({ value: String(point.id), label: label(point.value) }))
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
      {switching && <ChangeTypeDialog scope={scope} estimate={estimate} onClose={() => setSwitching(false)} />}
    </section>
  )
}

/** Values of the first template of a type, one for each of `count` places (empty when the template is shorter). */
const templateValues = (type: EstimateType, count: number) =>
  Array.from({ length: count }, (_, index) => TEMPLATES[type][0].values[index] ?? '')

/**
 * "Change estimate type" dialog: the estimate takes another type with a new value for each point. The points stay
 * the same (updating the type and the values in one request), so every work item keeps its
 * point: the value at place N becomes the new value at place N.
 */
function ChangeTypeDialog({ scope, estimate, onClose }: { scope: Scope; estimate: EstimateView; onClose: () => void }) {
  const t = useTranslations('estimate')
  const tc = useTranslations('common')
  const { pending, run } = useServerAction()
  const choices = ESTIMATE_TYPES.filter(type => type !== estimate.type)
  const [type, setType] = useState<EstimateType>(choices[0])
  const [values, setValues] = useState(() => templateValues(choices[0], estimate.points.length))
  const error = estimateValuesError(type, values)
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className='sm:max-w-lg'>
        <form
          className='space-y-4'
          onSubmit={event => {
            event.preventDefault()
            if (error) return
            run(
              () =>
                updateEstimateAction(scope, estimate.id, {
                  estimate: { type },
                  estimate_points: estimate.points.map((point, index) => ({
                    id: point.id,
                    value: values[index].trim()
                  }))
                }),
              onClose
            )
          }}
        >
          <DialogHeader>
            <DialogTitle>{t('changeTypeTitle', { name: estimate.name })}</DialogTitle>
          </DialogHeader>
          <p className='text-sm text-muted-foreground'>{t('changeTypeDescription')}</p>
          <div className='space-y-1.5'>
            <Label htmlFor='estimate-new-type'>{t('newType')}</Label>
            <SelectField
              id='estimate-new-type'
              value={type}
              onValueChange={value => {
                const next = value as EstimateType
                setType(next)
                setValues(templateValues(next, estimate.points.length))
              }}
              items={choices.map(value => ({ value, label: t(`type.${value}`) }))}
            />
          </div>
          <div className='space-y-1.5'>
            <p className='text-sm font-medium'>{t('points')}</p>
            <ValuesEditor type={type} values={values} onChange={setValues} fixedCount />
            <ValuesHint type={type} error={error} />
          </div>
          <DialogFooter>
            <Button type='button' variant='secondary' onClick={onClose}>
              {tc('cancel')}
            </Button>
            <Button type='submit' disabled={pending || error !== null}>
              {t('changeType')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function CreateEstimateDialog({ onClose, scope }: { onClose: () => void; scope: Scope }) {
  const t = useTranslations('estimate')
  const tc = useTranslations('common')
  const { pending, run } = useServerAction()
  const [type, setType] = useState<EstimateType>('points')
  const [template, setTemplate] = useState<TemplateKey>('fibonacci')
  const [name, setName] = useState('')
  const [values, setValues] = useState(TEMPLATES.points[0].values)
  const chooseType = (next: EstimateType) => {
    setType(next)
    setTemplate(TEMPLATES[next][0].key)
    setValues(TEMPLATES[next][0].values)
  }
  const error = values.length < MIN_VALUES ? null : estimateValuesError(type, values)
  const valid = values.length >= MIN_VALUES && error === null

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className='max-h-[90svh] overflow-y-auto sm:max-w-lg'>
        <form
          className='space-y-4'
          onSubmit={event => {
            event.preventDefault()
            if (!valid) return
            run(
              () =>
                createEstimateAction(scope, {
                  estimate: { name: name.trim() || t(`template.${template}`), type },
                  estimate_points: values.map((value, index) => ({ key: index + 1, value: value.trim() }))
                }),
              onClose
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
                items={ESTIMATE_TYPES.map(value => ({ value, label: t(`type.${value}`) }))}
              />
            </div>
            <div className='space-y-1.5'>
              <Label htmlFor='estimate-template'>{t('templateLabel')}</Label>
              <SelectField
                id='estimate-template'
                value={template}
                onValueChange={value => {
                  const next = TEMPLATES[type].find(item => item.key === value)
                  if (!next) return
                  setTemplate(next.key)
                  setValues(next.values)
                }}
                items={TEMPLATES[type].map(item => ({ value: item.key, label: t(`template.${item.key}`) }))}
              />
            </div>
          </div>
          <div className='space-y-1.5'>
            <Label htmlFor='estimate-name'>{t('name')}</Label>
            <Input
              id='estimate-name'
              maxLength={255}
              placeholder={t(`template.${template}`)}
              value={name}
              onChange={event => setName(event.target.value)}
            />
          </div>
          <div className='space-y-1.5'>
            <p className='text-sm font-medium'>{t('points')}</p>
            <ValuesEditor type={type} values={values} onChange={setValues} />
            <ValuesHint type={type} error={error} />
          </div>
          <DialogFooter>
            <Button type='button' variant='secondary' onClick={onClose}>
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
