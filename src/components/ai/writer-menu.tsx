'use client'

import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import {
  ArrowsInLineVerticalIcon,
  ArrowsOutLineVerticalIcon,
  CheckIcon,
  CircleNotchIcon,
  MagicWandIcon,
  PaperPlaneRightIcon,
  PenNibIcon,
  TextAaIcon
} from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { AiRequestError, aiApi, streamAiText } from '@/components/ai/api'
import { AiMarkdown } from '@/components/ai/markdown'
import type { TAIMenuProps } from '@/components/editor'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { getErrorMessage } from '@/data/i18n/config'
import { cn } from '@/lib/utils'
import type { AiWriterAction } from '@/types/ai/schema'

/** Characters of context sent around the block: enough for the style and topic, not the whole page. */
const BEFORE = 6000
const AFTER = 2000

type Range = { from: number; to: number }
type Serializer = { serialize: (node: ProseMirrorNode) => string }

const ACTIONS: { action: Exclude<AiWriterAction, 'custom'>; icon: typeof PenNibIcon }[] = [
  { action: 'continue', icon: PenNibIcon },
  { action: 'improve', icon: MagicWandIcon },
  { action: 'shorten', icon: ArrowsInLineVerticalIcon },
  { action: 'expand', icon: ArrowsOutLineVerticalIcon },
  { action: 'fix', icon: TextAaIcon }
]

/**
 * The editor's AI menu (side menu AI handle, `aiHandler.menu`): writes after the selected block or rewrites it on the
 * member's `writer` agent, shows the result, then inserts it below or replaces the block.
 */
export function AiWriterMenu({ isOpen, ...props }: TAIMenuProps & { slug: string }) {
  // Mounted only while open, so closing drops what was written.
  return isOpen ? <WriterPanel {...props} /> : null
}

function WriterPanel({ slug, onClose, editor }: Omit<TAIMenuProps, 'isOpen'> & { slug: string }) {
  const t = useTranslations('ai.writer')
  const te = useTranslations('errors')
  const [prompt, setPrompt] = useState('')
  const [result, setResult] = useState('')
  const [running, setRunning] = useState<AiWriterAction | null>(null)
  const [last, setLast] = useState<{ action: AiWriterAction; range: Range } | null>(null)
  const [error, setError] = useState('')
  // The highlighted action of the list, moved with the arrow keys from the prompt box.
  const [active, setActive] = useState(0)
  const listId = useId()
  const abort = useRef<AbortController | null>(null)
  const primary = useRef<HTMLButtonElement>(null)

  // Closing the menu stops a running request.
  useEffect(() => () => abort.current?.abort(), [])
  // A finished result: Enter accepts it (Replace, or Insert below after "continue").
  const ready = Boolean(last && !running && result.trim())
  useEffect(() => {
    if (ready) primary.current?.focus()
  }, [ready])

  // Back to writing where the cursor was. After the menu has closed: focus that moves while the focused button is
  // being removed is lost (a dialog around the editor then takes it).
  const close = () => {
    onClose()
    requestAnimationFrame(() => editor.commands.focus())
  }

  const markdownOf = (from: number, to: number) => {
    const serializer = (editor.storage as unknown as { markdown?: { serializer?: Serializer } }).markdown?.serializer
    const slice = editor.state.doc.cut(from, to)
    return serializer ? serializer.serialize(slice) : slice.textContent
  }

  const run = async (action: AiWriterAction, range: Range = editor.state.selection) => {
    const size = editor.state.doc.content.size
    const body = {
      action,
      prompt: action === 'custom' ? prompt.trim() : '',
      before: markdownOf(0, range.from).slice(-BEFORE),
      selection: markdownOf(range.from, range.to),
      after: markdownOf(range.to, size).slice(0, AFTER)
    }
    abort.current?.abort()
    const controller = new AbortController()
    abort.current = controller
    setRunning(action)
    setLast({ action, range: { from: range.from, to: range.to } })
    setResult('')
    setError('')
    try {
      const { text } = await streamAiText(aiApi.writer(slug), body, setResult, controller.signal)
      if (!text.trim()) setError(t('empty'))
    } catch (failure) {
      if (controller.signal.aborted) return
      setError(getErrorMessage(te, failure instanceof AiRequestError ? failure.errorKey : 'aiRequestFailed'))
    } finally {
      if (abort.current === controller) setRunning(null)
    }
  }

  const insert = (mode: 'replace' | 'below') => {
    if (!last || !result.trim()) return
    const { from, to } = last.range
    editor
      .chain()
      .insertContentAt(mode === 'replace' ? { from, to } : to, result.trim())
      .run()
    close()
  }

  // ← / → (and Home / End) move between the result buttons, skipping disabled ones; Enter picks the focused one.
  const moveBetweenButtons = (event: KeyboardEvent<HTMLDivElement>) => {
    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End']
    if (!keys.includes(event.key)) return
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (!buttons.length) return
    event.preventDefault()
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? buttons.length - 1
          : (index + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length
    buttons[next].focus()
  }

  // Enter runs the typed instruction, or the highlighted action when nothing is typed.
  const submit = () => {
    if (running) return
    if (prompt.trim()) void run('custom')
    else if (!last) void run(ACTIONS[active].action)
  }

  // Handled here, and kept from the page: the editor can sit in a form or a dialog of its own (create work item),
  // whose Enter would submit it and whose Escape would close it.
  const onPromptKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault()
      event.stopPropagation()
      submit()
    } else if (!last && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      setActive(current => (current + step + ACTIONS.length) % ACTIONS.length)
    }
  }

  return (
    <div
      className='w-96 max-w-[calc(100vw-2rem)] space-y-2 rounded-lg border bg-popover p-2 text-popover-foreground shadow-md'
      onKeyDown={event => {
        // Escape closes this menu only, not a dialog around the editor.
        if (event.key !== 'Escape') return
        event.preventDefault()
        event.stopPropagation()
        close()
      }}
    >
      <div className='flex gap-1'>
        <Input
          autoFocus
          value={prompt}
          onChange={event => setPrompt(event.target.value)}
          onKeyDown={onPromptKeyDown}
          placeholder={t('promptPlaceholder')}
          aria-label={t('promptPlaceholder')}
          maxLength={2000}
          role={last ? undefined : 'combobox'}
          aria-expanded={last ? undefined : true}
          aria-controls={last ? undefined : listId}
          aria-activedescendant={last ? undefined : `${listId}-${ACTIONS[active].action}`}
        />
        <Button
          type='button'
          size='icon'
          aria-label={t('title')}
          onClick={submit}
          disabled={!prompt.trim() || running !== null}
        >
          <PaperPlaneRightIcon />
        </Button>
      </div>
      {last ? (
        <div className='space-y-2'>
          <div className='max-h-72 overflow-y-auto rounded-md border bg-background p-2'>
            {result ? (
              <AiMarkdown text={result} />
            ) : running ? (
              <p className='flex items-center gap-2 text-sm text-muted-foreground'>
                <CircleNotchIcon className='size-4 animate-spin' />
                {t('writing')}
              </p>
            ) : null}
            {error && <p className='text-sm text-destructive'>{error}</p>}
          </div>
          <div
            role='toolbar'
            aria-label={t('resultActions')}
            className='flex flex-wrap gap-1'
            onKeyDown={moveBetweenButtons}
          >
            {last.action !== 'continue' && (
              <Button
                ref={primary}
                size='sm'
                disabled={running !== null || !result.trim()}
                onClick={() => insert('replace')}
              >
                <CheckIcon />
                {t('replace')}
              </Button>
            )}
            <Button
              ref={last.action === 'continue' ? primary : undefined}
              size='sm'
              variant={last.action === 'continue' ? 'default' : 'secondary'}
              disabled={running !== null || !result.trim()}
              onClick={() => insert('below')}
            >
              {t('insertBelow')}
            </Button>
            <Button
              size='sm'
              variant='secondary'
              disabled={running !== null}
              onClick={() => void run(last.action, last.range)}
            >
              {t('tryAgain')}
            </Button>
            <Button size='sm' variant='secondary' onClick={close}>
              {t('discard')}
            </Button>
          </div>
        </div>
      ) : (
        <ul id={listId} role='listbox' aria-label={t('title')} className='space-y-0.5'>
          {ACTIONS.map(({ action, icon: Icon }, index) => (
            <li
              key={action}
              id={`${listId}-${action}`}
              role='option'
              aria-selected={index === active}
              // Not a tab stop: the prompt box keeps the focus and the arrow keys move the highlight.
              tabIndex={-1}
              className={cn(
                'flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm',
                index === active && 'bg-muted'
              )}
              onMouseEnter={() => setActive(index)}
              onMouseDown={event => event.preventDefault()}
              onClick={() => void run(action)}
            >
              <Icon className='size-4 text-muted-foreground' />
              {t(action)}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
