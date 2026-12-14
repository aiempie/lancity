'use client'

import {
  CurrencyDollarIcon,
  DownloadSimpleIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
  XIcon
} from '@phosphor-icons/react'
import { useFormatter, useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { TextField } from '@/components/admin/admin-fields'
import { OptionPicker } from '@/components/issue/pickers'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { ConfirmDialog } from '@/components/ui/custom/confirm-dialog'
import { TableLayout } from '@/components/ui/custom/table-layout'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { cn } from '@/lib/utils'
import {
  addAiModelsAction,
  deleteAiModelAction,
  fetchAiCatalogPricesAction,
  fetchAiRemoteModelsAction,
  listAiCatalogSourcesAction,
  saveAiModelAction
} from '@/server/web/actions/ai'
import {
  AI_DEFAULT_CONTEXT_WINDOW,
  AI_PRICE_FIELDS,
  type AiModelView,
  type AiPriceField,
  type AiProviderView,
  type AiRemoteModel
} from '@/types/ai/schema'

/** A price as typed by the admin, trailing zeros dropped for display. */
const showPrice = (value: string | null) => (value ? value.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '') : '—')

/** One provider's models with their prices per million tokens, and the tools to add and price them. */
export function AdminAiProviderModels({ provider, models }: { provider: AiProviderView; models: AiModelView[] }) {
  const t = useTranslations('ai.models')
  const tc = useTranslations('common')
  const format = useFormatter()
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [editing, setEditing] = useState<AiModelView | 'new' | null>(null)
  const [importing, setImporting] = useState(false)
  const [removing, setRemoving] = useState<AiModelView | null>(null)
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const rows = models.filter(
    item => item.modelId.toLowerCase().includes(query) || item.label.toLowerCase().includes(query)
  )

  return (
    <>
      <TableLayout
        search={{ value: search, onChange: setSearch, placeholder: t('search') }}
        actions={
          <>
            <Button variant='secondary' onClick={() => setImporting(true)}>
              <DownloadSimpleIcon />
              {t('import')}
            </Button>
            <Button onClick={() => setEditing('new')}>
              <PlusIcon />
              {t('add')}
            </Button>
          </>
        }
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('model')}</TableHead>
              {AI_PRICE_FIELDS.map(field => (
                <TableHead key={field} className='w-24 text-right'>
                  {t(`price.${field}`)}
                </TableHead>
              ))}
              <TableHead className='w-24 text-right'>{t('contextWindowShort')}</TableHead>
              <TableHead className='w-28'>{t('status')}</TableHead>
              <TableHead className='w-24'>
                <span className='sr-only'>{tc('more')}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length ? (
              rows.map(model => (
                <TableRow key={model.id}>
                  <TableCell>
                    <p className='font-mono text-xs font-medium'>{model.modelId}</p>
                    <p className='flex flex-wrap items-center gap-1 text-xs text-muted-foreground'>
                      {model.label}
                      {model.pricingTiers.length > 0 && (
                        <Badge variant='outline'>{t('tierCount', { count: model.pricingTiers.length })}</Badge>
                      )}
                      {!model.supportsTools && <Badge variant='outline'>{t('noTools')}</Badge>}
                      {model.supportsWebSearch && <Badge variant='outline'>{t('webSearchBadge')}</Badge>}
                    </p>
                  </TableCell>
                  {AI_PRICE_FIELDS.map(field => (
                    <TableCell key={field} className='text-right font-mono text-xs tabular-nums'>
                      {showPrice(model[field])}
                    </TableCell>
                  ))}
                  <TableCell
                    className={cn(
                      'text-right font-mono text-xs tabular-nums',
                      !model.contextWindow && 'text-muted-foreground'
                    )}
                    title={model.contextWindow ? undefined : t('contextWindowDefault')}
                  >
                    {format.number(model.contextWindow ?? AI_DEFAULT_CONTEXT_WINDOW)}
                  </TableCell>
                  <TableCell>
                    <Badge variant={model.isActive ? 'secondary' : 'outline'}>
                      {model.isActive ? t('active') : t('inactive')}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className='flex justify-end gap-1'>
                      <Button
                        size='icon-sm'
                        variant='secondary'
                        aria-label={tc('edit')}
                        onClick={() => setEditing(model)}
                      >
                        <PencilSimpleIcon />
                      </Button>
                      <Button
                        size='icon-sm'
                        variant='destructive'
                        aria-label={tc('delete')}
                        onClick={() => setRemoving(model)}
                      >
                        <TrashIcon />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={8} className='py-10 text-center text-muted-foreground'>
                  {search ? tc('noResults') : t('empty')}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableLayout>
      <p className='text-xs text-muted-foreground'>{t('priceHint')}</p>

      {editing && (
        <ModelDialog
          providerId={provider.id}
          model={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
      {importing && <ImportModelsDialog providerId={provider.id} onClose={() => setImporting(false)} />}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={open => !open && setRemoving(null)}
        title={t('deleteTitle', { model: removing?.modelId ?? '' })}
        description={t('deleteDescription')}
        confirmLabel={tc('delete')}
        pending={pending}
        onConfirm={() =>
          removing &&
          run(
            () => deleteAiModelAction(removing.id),
            () => {
              setRemoving(null)
              toast.success(t('deleted'))
              router.refresh()
            }
          )
        }
      />
    </>
  )
}

type PriceValues = Record<AiPriceField, string>
type TierValues = PriceValues & { inputTokens: string }
const prices = (source: Partial<Record<AiPriceField, string | null>>): PriceValues =>
  Object.fromEntries(AI_PRICE_FIELDS.map(field => [field, source[field] ?? ''])) as PriceValues

/** Create or edit a model: its API id, prices per million tokens and long-context price tiers. */
function ModelDialog({
  providerId,
  model,
  onClose
}: {
  providerId: number
  model: AiModelView | null
  onClose: () => void
}) {
  const t = useTranslations('ai.models')
  const tc = useTranslations('common')
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [modelId, setModelId] = useState(model?.modelId ?? '')
  const [label, setLabel] = useState(model?.label ?? '')
  const [base, setBase] = useState<PriceValues>(prices(model ?? {}))
  const [tiers, setTiers] = useState<TierValues[]>(
    (model?.pricingTiers ?? []).map(tier => ({ ...prices(tier), inputTokens: String(tier.inputTokens) }))
  )
  const [supportsTools, setSupportsTools] = useState(model?.supportsTools ?? true)
  const [supportsWebSearch, setSupportsWebSearch] = useState(model?.supportsWebSearch ?? false)
  const [contextWindow, setContextWindow] = useState(model?.contextWindow ? String(model.contextWindow) : '')
  const [imagePrice, setImagePrice] = useState(model?.imagePrice ?? '')
  const [isActive, setIsActive] = useState(model?.isActive ?? true)
  const sourceKey = `lancity.ai.priceSource.${providerId}`
  // The price source is remembered per provider in this browser; '' means automatic.
  const [source, setSource] = useState(() =>
    typeof window === 'undefined' ? '' : (localStorage.getItem(sourceKey) ?? '')
  )
  const [catalogModelId, setCatalogModelId] = useState('')
  const [sources, setSources] = useState<{ id: string; name: string }[] | null>(null)

  // Loaded apart from `run`: its pending state disables the form, which would close the source picker.
  useEffect(() => {
    let active = true
    void listAiCatalogSourcesAction().then(result => active && setSources(result.ok ? result.data : []))
    return () => {
      active = false
    }
  }, [])

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      {/* Only the fields scroll; the header and footer stay put (the footer bleeds to the dialog edges). */}
      <DialogContent className='flex max-h-[85svh] flex-col sm:max-w-2xl'>
        <form
          className='flex min-h-0 flex-col gap-4'
          onSubmit={event => {
            event.preventDefault()
            run(
              () =>
                saveAiModelAction(model?.id ?? null, {
                  providerId,
                  modelId: modelId.trim(),
                  label: label.trim(),
                  ...base,
                  pricingTiers: tiers.map(tier => ({ ...tier, inputTokens: Number(tier.inputTokens) })),
                  supportsTools,
                  supportsWebSearch,
                  contextWindow: contextWindow ? Number(contextWindow) : null,
                  imagePrice,
                  isActive
                }),
              () => {
                toast.success(t('saved'))
                onClose()
                router.refresh()
              }
            )
          }}
        >
          <DialogHeader>
            <DialogTitle>{model ? t('editTitle') : t('addTitle')}</DialogTitle>
            <DialogDescription>{t('priceHint')}</DialogDescription>
          </DialogHeader>
          {/* A fieldset does not shrink as a flex item, so a div does the scrolling. It takes its content height and
              only shrinks (and scrolls) when the dialog reaches its maximum height. `pb-2` holds the switches' larger
              touch area (`after:-inset-y-2`), which would otherwise always overflow by a few pixels. */}
          <div className='-mx-4 min-h-0 overflow-y-auto px-4 pb-2'>
            <fieldset disabled={pending} className='space-y-5'>
              <div className='grid gap-4 sm:grid-cols-2'>
                <TextField
                  label={t('modelId')}
                  hint={t('modelIdHint')}
                  value={modelId}
                  onChange={setModelId}
                  placeholder='gpt-6.1-terra'
                  required
                />
                <TextField label={t('label')} value={label} onChange={setLabel} />
                <div className='space-y-1.5'>
                  <Label htmlFor='model-context-window'>{t('contextWindow')}</Label>
                  <Input
                    id='model-context-window'
                    inputMode='numeric'
                    value={contextWindow}
                    placeholder={String(AI_DEFAULT_CONTEXT_WINDOW)}
                    onChange={event => setContextWindow(event.target.value.replace(/\D/g, '').slice(0, 9))}
                  />
                  <p className='text-xs text-muted-foreground'>
                    {t('contextWindowHint', { tokens: AI_DEFAULT_CONTEXT_WINDOW })}
                  </p>
                </div>
                <div className='space-y-1.5'>
                  <Label htmlFor='model-image-price'>{t('imagePrice')}</Label>
                  <Input
                    id='model-image-price'
                    inputMode='decimal'
                    placeholder='0'
                    value={imagePrice}
                    onChange={event => setImagePrice(event.target.value.replace(/[^\d.]/g, ''))}
                  />
                  <p className='text-xs text-muted-foreground'>{t('imagePriceHint')}</p>
                </div>
              </div>
              <div className='space-y-2'>
                <div className='flex items-center justify-between gap-2'>
                  <p className='text-sm font-medium'>{t('prices')}</p>
                  <Button
                    type='button'
                    size='sm'
                    variant='secondary'
                    disabled={!modelId.trim()}
                    onClick={() =>
                      run(
                        () =>
                          fetchAiCatalogPricesAction(providerId, {
                            modelId: modelId.trim(),
                            ...(source && { source }),
                            ...(catalogModelId.trim() && { catalogModelId: catalogModelId.trim() })
                          }),
                        found => {
                          setBase(prices(found.prices))
                          if (found.prices.contextWindow) setContextWindow(String(found.prices.contextWindow))
                          setTiers(
                            found.prices.pricingTiers.map(tier => ({
                              ...prices(tier),
                              inputTokens: String(tier.inputTokens)
                            }))
                          )
                          toast.success(t('pricesFilled', { source: found.sourceName, model: found.catalogModelId }))
                        }
                      )
                    }
                  >
                    <CurrencyDollarIcon />
                    {t('fetchPrices')}
                  </Button>
                </div>
                <PriceInputs values={base} onChange={setBase} />
                <div className='grid gap-3 sm:grid-cols-2'>
                  <div className='space-y-1.5'>
                    <Label>{t('priceSource')}</Label>
                    <OptionPicker
                      appearance='input'
                      label={t('priceSource')}
                      searchPlaceholder={t('searchSource')}
                      matching='contains'
                      selected={[source]}
                      items={[
                        { value: '', label: t('sourceAuto') },
                        ...(sources ?? []).map(item => ({ value: item.id, label: item.name, keywords: [item.id] }))
                      ]}
                      onChange={([value = '']) => {
                        setSource(value)
                        if (value) localStorage.setItem(sourceKey, value)
                        else localStorage.removeItem(sourceKey)
                      }}
                      trigger={
                        <span className='truncate'>
                          {source ? (sources?.find(item => item.id === source)?.name ?? source) : t('sourceAuto')}
                        </span>
                      }
                      contentClassName='w-72'
                    />
                  </div>
                  <TextField
                    label={t('catalogModelId')}
                    value={catalogModelId}
                    onChange={setCatalogModelId}
                    placeholder={modelId.includes('/') ? modelId.slice(modelId.lastIndexOf('/') + 1) : modelId}
                  />
                </div>
                <p className='text-xs text-muted-foreground'>{t('fetchPricesHint')}</p>
              </div>
              <div className='space-y-3 rounded-lg border p-3'>
                <div className='flex items-center justify-between gap-2'>
                  <div>
                    <p className='text-sm font-medium'>{t('tiers')}</p>
                    <p className='text-xs text-muted-foreground'>{t('tiersHint')}</p>
                  </div>
                  <Button
                    type='button'
                    size='sm'
                    variant='secondary'
                    onClick={() => setTiers(current => [...current, { ...prices({}), inputTokens: '200001' }])}
                  >
                    <PlusIcon />
                    {t('addTier')}
                  </Button>
                </div>
                {tiers.map((tier, index) => (
                  <div key={index} className='space-y-2 rounded-md bg-muted/40 p-2'>
                    <div className='flex items-end gap-2'>
                      <div className='flex-1 space-y-1.5'>
                        <Label htmlFor={`tier-${index}`}>{t('tierFrom')}</Label>
                        <Input
                          id={`tier-${index}`}
                          inputMode='numeric'
                          value={tier.inputTokens}
                          onChange={event =>
                            setTiers(current =>
                              current.map((item, i) =>
                                i === index ? { ...item, inputTokens: event.target.value.replace(/\D/g, '') } : item
                              )
                            )
                          }
                        />
                      </div>
                      <Button
                        type='button'
                        size='icon-sm'
                        variant='destructive'
                        aria-label={t('removeTier')}
                        onClick={() => setTiers(current => current.filter((_, i) => i !== index))}
                      >
                        <XIcon />
                      </Button>
                    </div>
                    <PriceInputs
                      values={tier}
                      onChange={next =>
                        setTiers(current => current.map((item, i) => (i === index ? { ...item, ...next } : item)))
                      }
                    />
                  </div>
                ))}
              </div>
              <div className='flex flex-wrap gap-6'>
                <label className='flex items-center gap-2 text-sm'>
                  <Switch checked={supportsTools} onCheckedChange={setSupportsTools} />
                  {t('supportsTools')}
                </label>
                <label className='flex items-center gap-2 text-sm'>
                  <Switch checked={supportsWebSearch} onCheckedChange={setSupportsWebSearch} />
                  {t('supportsWebSearch')}
                </label>
                <label className='flex items-center gap-2 text-sm'>
                  <Switch checked={isActive} onCheckedChange={setIsActive} />
                  {t('activeLabel')}
                </label>
              </div>
              <p className='-mt-3 text-xs text-muted-foreground'>{t('supportsWebSearchHint')}</p>
            </fieldset>
          </div>
          <DialogFooter>
            <Button type='button' variant='secondary' onClick={onClose}>
              {tc('cancel')}
            </Button>
            <Button type='submit' disabled={pending || !modelId.trim()}>
              {pending ? tc('saving') : tc('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Four price inputs (USD per million tokens). Blank means free. */
function PriceInputs({ values, onChange }: { values: PriceValues; onChange: (values: PriceValues) => void }) {
  const t = useTranslations('ai.models')
  return (
    <div className='grid grid-cols-2 gap-3 sm:grid-cols-4'>
      {AI_PRICE_FIELDS.map(field => (
        <div key={field} className='space-y-1.5'>
          <Label className='text-xs'>{t(`price.${field}`)}</Label>
          <Input
            inputMode='decimal'
            placeholder='0'
            aria-label={t(`price.${field}`)}
            value={values[field]}
            onChange={event => onChange({ ...values, [field]: event.target.value.replace(/[^\d.]/g, '') })}
          />
        </div>
      ))}
    </div>
  )
}

/** Pick models from the provider API's list. Opening it also checks that the API key works. */
function ImportModelsDialog({ providerId, onClose }: { providerId: number; onClose: () => void }) {
  const t = useTranslations('ai.models')
  const tc = useTranslations('common')
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [models, setModels] = useState<AiRemoteModel[] | null>(null)
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  const [search, setSearch] = useState('')

  useEffect(() => {
    run(
      () => fetchAiRemoteModelsAction(providerId),
      setModels,
      () => setModels([])
    )
    // Load once when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [providerId])

  const query = search.trim().toLowerCase()
  const visible = (models ?? []).filter(
    item => item.modelId.toLowerCase().includes(query) || item.label.toLowerCase().includes(query)
  )
  const allChosen = visible.length > 0 && visible.every(item => chosen.has(item.modelId))

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className='sm:max-w-lg'>
        <DialogHeader>
          <DialogTitle>{t('importTitle')}</DialogTitle>
          <DialogDescription>{t('importDescription')}</DialogDescription>
        </DialogHeader>
        {models === null ? (
          <p className='py-6 text-center text-sm text-muted-foreground'>{t('loading')}</p>
        ) : models.length === 0 ? (
          <p className='py-6 text-center text-sm text-muted-foreground'>{t('importEmpty')}</p>
        ) : (
          <div className='space-y-2'>
            <Input
              type='search'
              value={search}
              onChange={event => setSearch(event.target.value)}
              placeholder={t('search')}
              aria-label={t('search')}
            />
            <label className='flex items-center gap-2 px-1 text-sm font-medium'>
              <Checkbox
                checked={allChosen}
                onCheckedChange={checked =>
                  setChosen(current => {
                    const next = new Set(current)
                    for (const item of visible) {
                      if (checked) next.add(item.modelId)
                      else next.delete(item.modelId)
                    }
                    return next
                  })
                }
              />
              {t('selectAll', { count: visible.length })}
            </label>
            <ul className='max-h-80 space-y-0.5 overflow-y-auto rounded-md border p-1'>
              {visible.map(item => (
                <li key={item.modelId}>
                  <label className='flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted'>
                    <Checkbox
                      checked={chosen.has(item.modelId)}
                      onCheckedChange={checked =>
                        setChosen(current => {
                          const next = new Set(current)
                          if (checked) next.add(item.modelId)
                          else next.delete(item.modelId)
                          return next
                        })
                      }
                    />
                    <span className='min-w-0 flex-1 truncate font-mono text-xs'>{item.modelId}</span>
                    {item.label !== item.modelId && (
                      <span className='truncate text-xs text-muted-foreground'>{item.label}</span>
                    )}
                  </label>
                </li>
              ))}
            </ul>
          </div>
        )}
        <DialogFooter>
          <Button type='button' variant='secondary' onClick={onClose}>
            {tc('cancel')}
          </Button>
          <Button
            disabled={pending || chosen.size === 0}
            onClick={() =>
              run(
                () =>
                  addAiModelsAction(
                    providerId,
                    (models ?? []).filter(item => chosen.has(item.modelId))
                  ),
                count => {
                  toast.success(t('imported', { count }))
                  onClose()
                  router.refresh()
                }
              )
            }
          >
            {t('importConfirm', { count: chosen.size })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
