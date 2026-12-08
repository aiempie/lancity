import { useMemo, useState } from 'react'
import { useEditorTranslations } from '@/components/editor/i18n'
import { ChevronDownOutline, SearchOutline, TickOutline } from '@/components/editor/icons'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/editor/propel/components/popover'
import { cn } from '@/lib/utils'
import { CODE_LANGUAGES, PLAIN_TEXT_LANGUAGE, resolveCodeLanguage } from './code-languages'

type Props = {
  language: string | null | undefined
  onChange: (language: string | null) => void
}

/** Button on a code block that opens a searchable list of languages for syntax highlighting. */
export function CodeLanguageSelect({ language, onChange }: Props) {
  const t = useEditorTranslations()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const current = resolveCodeLanguage(language)

  const options = useMemo(() => [{ value: PLAIN_TEXT_LANGUAGE, label: t('code.plainText') }, ...CODE_LANGUAGES], [t])
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return needle
      ? options.filter(item => item.label.toLowerCase().includes(needle) || item.value.includes(needle))
      : options
  }, [options, query])
  const currentLabel = options.find(item => item.value === current)?.label ?? current

  const select = (value: string) => {
    onChange(value === PLAIN_TEXT_LANGUAGE ? null : value)
    setOpen(false)
  }

  return (
    <Popover
      open={open}
      onOpenChange={value => {
        setOpen(value)
        if (!value) setQuery('')
      }}
    >
      <PopoverTrigger
        aria-label={t('code.language')}
        render={
          <button
            type='button'
            className='flex h-7 items-center gap-1 rounded-md bg-layer-3 px-2 text-xs font-medium text-fg-primary outline-none hover:bg-layer-3-hover focus-visible:ring-2 focus-visible:ring-accent-strong'
          />
        }
      >
        {currentLabel}
        <ChevronDownOutline className='size-3.5' />
      </PopoverTrigger>
      <PopoverContent
        variant='rich'
        side='bottom'
        align='end'
        sideOffset={4}
        data-prevent-outside-click='true'
        onMouseDown={e => e.stopPropagation()}
        onClick={e => e.stopPropagation()}
        onFocus={e => e.stopPropagation()}
        onKeyDown={e => {
          if (e.key !== 'Escape' && e.key !== 'Tab') e.stopPropagation()
        }}
      >
        <div className='flex w-56 flex-col'>
          <div className='flex items-center gap-2 border-b border-subtle px-2 py-1.5'>
            <SearchOutline className='size-4 shrink-0 text-fg-tertiary' />
            <input
              autoFocus
              value={query}
              onChange={e => setQuery(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && visible[0]) {
                  e.preventDefault()
                  select(visible[0].value)
                }
              }}
              placeholder={t('code.searchLanguage')}
              aria-label={t('code.searchLanguage')}
              className='w-full bg-transparent text-sm text-fg-primary outline-none placeholder:text-fg-tertiary'
            />
          </div>
          <div role='listbox' aria-label={t('code.language')} className='max-h-64 overflow-y-auto p-1'>
            {visible.length === 0 && <p className='px-2 py-2 text-sm text-fg-tertiary'>{t('code.noLanguage')}</p>}
            {visible.map(item => (
              <button
                key={item.value}
                type='button'
                role='option'
                aria-selected={item.value === current}
                onClick={() => select(item.value)}
                className={cn(
                  'flex w-full items-center justify-between rounded-md px-2 py-1.5 text-start text-sm text-fg-primary outline-none hover:bg-layer-transparent-hover focus-visible:bg-layer-transparent-hover',
                  item.value === current && 'font-medium'
                )}
              >
                {item.label}
                {item.value === current && <TickOutline className='size-4' />}
              </button>
            ))}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
