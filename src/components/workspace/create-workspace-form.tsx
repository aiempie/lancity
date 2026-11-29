'use client'

import { useTranslations } from 'next-intl'
import { useState, useSyncExternalStore, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from '@/components/ui/input-group'
import { linkto } from '@/data/linkto'
import { getErrorMessage } from '@/data/i18n/config'
import { useRouter } from '@/hooks/use-router'
import { createWorkspaceAction } from '@/server/web/actions/workspace'

/** Plane derives the URL from the name until the user edits it: lowercase, spaces to hyphens, other symbols dropped. */
export function slugFromName(name: string) {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 48)
}

const noSubscribe = () => () => {}

export function CreateWorkspaceForm() {
  const t = useTranslations('workspace')
  const te = useTranslations('errors')
  const router = useRouter()
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [slugEdited, setSlugEdited] = useState(false)
  const [error, setError] = useState<string>()
  const [pending, startTransition] = useTransition()
  // The host is only known in the browser; the server renders an empty prefix and the client fills it in after hydration.
  const origin = useSyncExternalStore(
    noSubscribe,
    () => window.location.host,
    () => ''
  )

  function submit(event: React.FormEvent) {
    event.preventDefault()
    setError(undefined)
    startTransition(async () => {
      const result = await createWorkspaceAction({ name, slug })
      if (!result.ok) return setError(result.error)
      router.push(linkto.workspace(result.data))
    })
  }

  return (
    <form onSubmit={submit} className='space-y-4'>
      <div className='space-y-1.5'>
        <Label htmlFor='workspace-name'>{t('name')}</Label>
        <Input
          id='workspace-name'
          required
          maxLength={80}
          value={name}
          placeholder={t('namePlaceholder')}
          onChange={event => {
            setName(event.target.value)
            if (!slugEdited) setSlug(slugFromName(event.target.value))
          }}
        />
      </div>
      <div className='space-y-1.5'>
        <Label htmlFor='workspace-slug'>{t('url')}</Label>
        <InputGroup>
          <InputGroupAddon>
            <InputGroupText>{`${origin}/`}</InputGroupText>
          </InputGroupAddon>
          <InputGroupInput
            id='workspace-slug'
            required
            maxLength={48}
            pattern='[a-zA-Z0-9_\-]+'
            value={slug}
            className='pl-0'
            onChange={event => {
              setSlugEdited(true)
              setSlug(event.target.value.replace(/[^a-zA-Z0-9_-]/g, ''))
            }}
          />
        </InputGroup>
        <p className='text-xs text-muted-foreground'>{t('urlHint')}</p>
      </div>
      {error && (
        <p role='alert' className='text-sm text-destructive'>
          {getErrorMessage(te, error)}
        </p>
      )}
      <Button type='submit' disabled={pending || !name.trim() || !slug}>
        {pending ? t('creating') : t('create')}
      </Button>
    </form>
  )
}
