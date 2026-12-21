'use client'

import {
  ArrowUpIcon,
  FileTextIcon,
  MicrophoneIcon,
  NotePencilIcon,
  PaperclipIcon,
  StopIcon,
  XIcon
} from '@phosphor-icons/react'
import { useFormatter, useLocale, useTranslations } from 'next-intl'
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from '@/components/ui/input-group'
import { Textarea } from '@/components/ui/textarea'
import { speechLang, useCanDictate, useDictation } from '@/components/ai/chat/voice'
import { parseCommandText } from '@/lib/ai/commands'
import { cn } from '@/lib/utils'
import {
  AI_CHAT_FILE_EXTENSIONS,
  AI_CHAT_FILE_MAX_BYTES,
  AI_CHAT_FILE_TYPES,
  AI_CHAT_FILES_PER_MESSAGE,
  type AiChatFileType
} from '@/types/ai/schema'

/**
 * A command typed as `/name`. With `run` it does something in place of a message (it gets the text after its name,
 * and false puts the text back in the prompt); without it the text is sent as a message (a skill). `takesArgs`
 * completes the name on Enter, so the member can type the rest.
 */
export type PromptCommand = {
  name: string
  description: string
  disabled?: boolean
  takesArgs?: boolean
  run?: (args: string) => Promise<boolean>
}

const ACCEPT = [...Object.keys(AI_CHAT_FILE_TYPES), ...Object.keys(AI_CHAT_FILE_EXTENSIONS).map(ext => `.${ext}`)].join(
  ','
)
const accepted = (file: File) =>
  Object.hasOwn(AI_CHAT_FILE_TYPES, file.type) ||
  Object.hasOwn(AI_CHAT_FILE_EXTENSIONS, file.name.split('.').pop()?.toLowerCase() ?? '')

/** The type a file counts as: its own, or the one of its extension. */
const typeOf = (file: File): AiChatFileType | undefined =>
  Object.hasOwn(AI_CHAT_FILE_TYPES, file.type)
    ? (file.type as AiChatFileType)
    : AI_CHAT_FILE_EXTENSIONS[file.name.split('.').pop()?.toLowerCase() ?? '']
/** Text files open for a quick edit before they are sent. */
const editable = (file: File) => {
  const type = typeOf(file)
  return type !== undefined && AI_CHAT_FILE_TYPES[type] === 'text'
}

/** Pasted text this long goes in as a text file instead of filling the field. */
const PASTE_FILE_CHARS = 3000
const PASTE_FILE_LINES = 50
const lineCount = (text: string) => text.split('\n').length

/** A file waiting in the prompt, with a preview for images; `pasted` for text pasted in as a file. */
type Attachment = { key: string; file: File; preview: string | null; pasted?: boolean }

/** Prompt Input: the message field with `/` commands and attachments, the menus, and send or stop. */
export function PromptInput({
  agentName,
  busy,
  disabled,
  menus,
  commands = [],
  canQueue = false,
  voiceControl,
  onSend,
  onStop
}: {
  agentName: string
  busy: boolean
  /** A message sent while busy waits in the queue (the send button shows next to stop). */
  canQueue?: boolean
  /** The voice mode button, next to dictation. */
  voiceControl?: ReactNode
  disabled?: boolean
  menus: ReactNode
  commands?: PromptCommand[]
  /** Sends the message; false puts the text and files back in the prompt. */
  onSend: (text: string, files: File[]) => Promise<boolean>
  onStop?: () => void
}) {
  const t = useTranslations('ai.chat')
  const format = useFormatter()
  const listId = useId()
  const form = useRef<HTMLFormElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [sending, setSending] = useState(false)
  const [dragging, setDragging] = useState(false)
  // Dictation adds the spoken words after the text that was there when it started.
  const locale = useLocale()
  const canDictate = useCanDictate()
  const dictationBase = useRef('')
  const dictation = useDictation(speechLang(locale), {
    onText: heard => setText(`${dictationBase.current}${dictationBase.current && heard ? ' ' : ''}${heard}`),
    onError: () => toast.error(t('voice.failed'))
  })
  // The command menu shows while the first word is typed after `/`, until Esc.
  const [active, setActive] = useState(0)
  const [dismissed, setDismissed] = useState(false)
  const typed = /^\/(\S*)$/.exec(text)?.[1]
  const matches = typed === undefined || dismissed ? [] : commands.filter(item => item.name.startsWith(typed))
  const menuOpen = matches.length > 0
  const highlighted = matches[Math.min(active, matches.length - 1)]

  // Previews are object URLs; let them go with the attachment.
  const previews = useRef(new Set<string>())
  useEffect(() => {
    const urls = previews.current
    return () => urls.forEach(url => URL.revokeObjectURL(url))
  }, [])
  const attach = (files: Iterable<File>) => {
    const added: Attachment[] = []
    for (const file of files) {
      if (!accepted(file)) {
        toast.error(t('files.unsupported', { name: file.name }))
        continue
      }
      if (file.size > AI_CHAT_FILE_MAX_BYTES) {
        toast.error(t('files.tooLarge', { name: file.name, size: AI_CHAT_FILE_MAX_BYTES / 1024 / 1024 }))
        continue
      }
      const preview = file.type.startsWith('image/') ? URL.createObjectURL(file) : null
      if (preview) previews.current.add(preview)
      added.push({ key: crypto.randomUUID(), file, preview })
    }
    setAttachments(current => {
      const next = [...current, ...added]
      if (next.length > AI_CHAT_FILES_PER_MESSAGE) toast.error(t('files.tooMany', { count: AI_CHAT_FILES_PER_MESSAGE }))
      return next.slice(0, AI_CHAT_FILES_PER_MESSAGE)
    })
  }
  // Long pasted text becomes `pasted-text-N.txt`, so the field stays readable; it opens for editing.
  const pasted = useRef(0)
  const attachText = (value: string) => {
    if (attachments.length >= AI_CHAT_FILES_PER_MESSAGE) return false
    const name = `pasted-text-${++pasted.current}.txt`
    const file = new File([value], name, { type: 'text/plain' })
    if (file.size > AI_CHAT_FILE_MAX_BYTES) return false
    setAttachments(current => [...current, { key: crypto.randomUUID(), file, preview: null, pasted: true }])
    return true
  }
  const [editing, setEditing] = useState<{ key: string; name: string; text: string } | null>(null)
  const openEditor = async (item: Attachment) =>
    setEditing({ key: item.key, name: item.file.name, text: await item.file.text() })
  // Saved text replaces the file (same name and type); empty text removes it, or it goes back into the field.
  const saveEdit = (value: string) => {
    if (!editing) return
    if (!value.trim()) detach(editing.key)
    else
      setAttachments(current =>
        current.map(item =>
          item.key === editing.key
            ? { ...item, file: new File([value], item.file.name, { type: item.file.type || 'text/plain' }) }
            : item
        )
      )
    setEditing(null)
  }
  const insertEdit = (value: string) => {
    if (!editing) return
    detach(editing.key)
    setText(current => (current.trim() ? `${current.replace(/\s+$/, '')}\n\n${value}` : value))
    setEditing(null)
  }
  const detach = (key: string) =>
    setAttachments(current => {
      const removed = current.find(item => item.key === key)
      if (removed?.preview) {
        URL.revokeObjectURL(removed.preview)
        previews.current.delete(removed.preview)
      }
      return current.filter(item => item.key !== key)
    })

  const parsed = parseCommandText(text)
  const command = parsed && commands.find(item => item.name === parsed.name)
  const hasContent = text.trim().length > 0 || attachments.length > 0
  const canSend = hasContent && (!busy || (canQueue && !command?.run)) && !sending && !disabled && !command?.disabled
  const send = async (value: string, run?: PromptCommand['run'], args = '') => {
    const files = attachments
    setSending(true)
    setText('')
    if (!run) setAttachments([])
    const done = await (
      run
        ? run(args)
        : onSend(
            value,
            files.map(item => item.file)
          )
    ).finally(() => setSending(false))
    if (!done) {
      setText(value)
      if (!run) setAttachments(files)
    } else if (!run) files.forEach(item => item.preview && URL.revokeObjectURL(item.preview))
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!canSend) return
    const value = text.trim()
    await send(value, command?.run, parsed?.args)
  }
  const pick = (item: PromptCommand) => {
    if (item.disabled || busy || sending) return
    if (item.takesArgs || !item.run) {
      setText(`/${item.name} `)
      return
    }
    void send(`/${item.name}`, item.run)
  }

  return (
    // A container, so the menus fold to icons when the chat is narrow (also beside the document panel).
    <div className='@container/prompt mx-auto w-full max-w-4xl px-4 pb-4'>
      <form
        ref={form}
        onSubmit={submit}
        className='relative'
        onDragOver={event => {
          if (!event.dataTransfer.types.includes('Files')) return
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={event => {
          if (!event.dataTransfer.files.length) return
          event.preventDefault()
          setDragging(false)
          if (!disabled) attach(event.dataTransfer.files)
        }}
      >
        {menuOpen && (
          <ul
            id={listId}
            role='listbox'
            aria-label={t('commands.label')}
            className='scrollbar-sm absolute inset-x-0 bottom-full z-10 mb-2 max-h-64 overflow-y-auto rounded-lg bg-popover p-1 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10'
          >
            {matches.map(item => (
              <li
                key={item.name}
                id={`${listId}-${item.name}`}
                role='option'
                aria-selected={item === highlighted}
                aria-disabled={item.disabled}
                className={cn(
                  'flex cursor-default items-baseline gap-3 rounded-md px-2 py-1.5',
                  item === highlighted && 'bg-accent text-accent-foreground',
                  item.disabled && 'opacity-50'
                )}
                // Keep the focus in the field.
                onMouseDown={event => event.preventDefault()}
                onMouseEnter={() => setActive(matches.indexOf(item))}
                onClick={() => pick(item)}
              >
                <span className='shrink-0 font-mono'>/{item.name}</span>
                <span className='truncate text-xs text-muted-foreground'>{item.description}</span>
              </li>
            ))}
          </ul>
        )}
        <InputGroup
          className={cn(
            'has-disabled:bg-transparent has-disabled:opacity-100 dark:has-disabled:bg-input/30',
            'has-[textarea:disabled]:bg-input/50 has-[textarea:disabled]:opacity-50 dark:has-[textarea:disabled]:bg-input/80',
            dragging && 'ring-3 ring-ring/50'
          )}
        >
          {attachments.length > 0 && (
            <InputGroupAddon align='block-start' className='flex-wrap gap-1.5'>
              {attachments.map(item => (
                <span
                  key={item.key}
                  className='flex max-w-56 items-center gap-1.5 rounded-md border bg-background py-1 pr-1 pl-1.5 text-xs'
                >
                  {item.preview ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a local object URL
                    <img src={item.preview} alt='' className='size-6 rounded object-cover' />
                  ) : editable(item.file) ? (
                    <button
                      type='button'
                      className='flex min-w-0 items-center gap-1.5 rounded text-left hover:text-foreground hover:underline'
                      aria-label={t('files.edit', { name: item.file.name })}
                      title={t('files.edit', { name: item.file.name })}
                      onClick={() => void openEditor(item)}
                    >
                      <NotePencilIcon className='size-4 shrink-0 text-muted-foreground' />
                      <span className='min-w-0 truncate'>{item.pasted ? t('files.pasted') : item.file.name}</span>
                    </button>
                  ) : (
                    <FileTextIcon className='size-4 shrink-0 text-muted-foreground' />
                  )}
                  {!editable(item.file) && <span className='min-w-0 truncate'>{item.file.name}</span>}
                  <span className='shrink-0 text-muted-foreground'>
                    {format.number(item.file.size / 1024, { maximumFractionDigits: 0 })} KB
                  </span>
                  <InputGroupButton
                    size='icon-xs'
                    variant='ghost'
                    aria-label={t('files.remove', { name: item.file.name })}
                    onClick={() => detach(item.key)}
                  >
                    <XIcon />
                  </InputGroupButton>
                </span>
              ))}
            </InputGroupAddon>
          )}
          <InputGroupTextarea
            value={text}
            onChange={event => {
              setText(event.target.value)
              setActive(0)
              setDismissed(false)
            }}
            onPaste={event => {
              const files = [...event.clipboardData.files]
              if (files.length) {
                event.preventDefault()
                attach(files)
                return
              }
              const pastedText = event.clipboardData.getData('text/plain')
              if (pastedText.length < PASTE_FILE_CHARS && lineCount(pastedText) < PASTE_FILE_LINES) return
              // Otherwise it stays in the field (too many files, or too large for one).
              if (attachText(pastedText)) event.preventDefault()
            }}
            onKeyDown={event => {
              if (menuOpen && highlighted) {
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  event.preventDefault()
                  const step = event.key === 'ArrowDown' ? 1 : -1
                  setActive((matches.indexOf(highlighted) + step + matches.length) % matches.length)
                  return
                }
                if (event.key === 'Tab') {
                  event.preventDefault()
                  setText(`/${highlighted.name} `)
                  return
                }
                if (event.key === 'Escape') {
                  event.preventDefault()
                  setDismissed(true)
                  return
                }
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  pick(highlighted)
                  return
                }
              }
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault()
                form.current?.requestSubmit()
              }
            }}
            placeholder={t('placeholder', { agent: agentName })}
            aria-label={t('placeholder', { agent: agentName })}
            aria-controls={menuOpen ? listId : undefined}
            aria-activedescendant={menuOpen && highlighted ? `${listId}-${highlighted.name}` : undefined}
            aria-autocomplete={commands.length ? 'list' : undefined}
            disabled={disabled}
            data-chat-prompt=''
            className='max-h-48 min-h-14 p-3'
          />
          <InputGroupAddon align='block-end' className='min-w-0 gap-1'>
            <input
              ref={picker}
              type='file'
              multiple
              accept={ACCEPT}
              className='hidden'
              onChange={event => {
                if (event.target.files) attach(event.target.files)
                event.target.value = ''
              }}
            />
            {canDictate && (
              <InputGroupButton
                size='icon-xs'
                variant='ghost'
                aria-pressed={dictation.listening}
                aria-label={dictation.listening ? t('voice.stopDictation') : t('voice.dictate')}
                title={dictation.listening ? t('voice.stopDictation') : t('voice.dictate')}
                disabled={disabled}
                className={cn('shrink-0', dictation.listening && 'text-destructive')}
                onClick={() => {
                  if (dictation.listening) return dictation.stop()
                  dictationBase.current = text.trim()
                  dictation.start()
                }}
              >
                <MicrophoneIcon
                  weight={dictation.listening ? 'fill' : 'regular'}
                  className={cn(dictation.listening && 'animate-pulse')}
                />
              </InputGroupButton>
            )}
            {voiceControl}
            <InputGroupButton
              size='icon-xs'
              variant='ghost'
              aria-label={t('files.attach')}
              title={t('files.attach')}
              disabled={disabled || attachments.length >= AI_CHAT_FILES_PER_MESSAGE}
              className='shrink-0'
              onClick={() => picker.current?.click()}
            >
              <PaperclipIcon />
            </InputGroupButton>
            {menus}
            {busy && onStop && (
              <InputGroupButton
                size='icon-sm'
                variant='secondary'
                className='shrink-0 rounded-full'
                aria-label={t('stop')}
                title={t('stop')}
                onClick={onStop}
              >
                <StopIcon weight='fill' />
              </InputGroupButton>
            )}
            {(!busy || !onStop || (canQueue && hasContent)) && (
              <InputGroupButton
                type='submit'
                size='icon-sm'
                variant='default'
                className='shrink-0 rounded-full'
                aria-label={busy && canQueue ? t('queue.send') : t('send')}
                title={busy && canQueue ? t('queue.send') : t('send')}
                disabled={!canSend}
              >
                <ArrowUpIcon />
              </InputGroupButton>
            )}
          </InputGroupAddon>
        </InputGroup>
      </form>
      <p className='mt-1 px-1 text-xs text-muted-foreground'>
        {commands.length ? t('sendHintCommands') : t('sendHint')}
      </p>
      {editing && (
        <TextFileDialog
          key={editing.key}
          name={editing.name}
          text={editing.text}
          onClose={() => setEditing(null)}
          onSave={saveEdit}
          onInsert={insertEdit}
        />
      )}
    </div>
  )
}

/** A text attachment opened for a quick edit: save it, or put its text back in the message field. */
function TextFileDialog({
  name,
  text,
  onClose,
  onSave,
  onInsert
}: {
  name: string
  text: string
  onClose: () => void
  onSave: (text: string) => void
  onInsert: (text: string) => void
}) {
  const t = useTranslations('ai.chat.files')
  const tc = useTranslations('common')
  const [value, setValue] = useState(text)
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className='flex max-h-[90svh] flex-col sm:max-w-3xl'>
        <DialogHeader>
          <DialogTitle className='truncate'>{name}</DialogTitle>
          <DialogDescription>{t('editHint', { lines: lineCount(value), characters: value.length })}</DialogDescription>
        </DialogHeader>
        <Textarea
          autoFocus
          value={value}
          spellCheck={false}
          aria-label={name}
          onChange={event => setValue(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault()
              onSave(value)
            }
          }}
          className='min-h-64 flex-1 resize-none font-mono text-xs leading-relaxed [field-sizing:fixed]'
        />
        <DialogFooter className='gap-2 sm:justify-between'>
          <Button variant='secondary' onClick={() => onInsert(value)}>
            {t('insertAsText')}
          </Button>
          <div className='flex gap-2 max-sm:flex-col-reverse'>
            <Button variant='secondary' onClick={onClose}>
              {tc('cancel')}
            </Button>
            <Button onClick={() => onSave(value)}>{tc('save')}</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
