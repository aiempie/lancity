'use client'

import { useTranslations } from 'next-intl'
import { useId, useState } from 'react'
import { toast } from 'sonner'
import { TextField } from '@/components/admin/admin-fields'
import { Button } from '@/components/ui/button'
import { Link } from '@/components/ui/custom/link'
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from '@/components/ui/input-group'
import { Label } from '@/components/ui/label'
import { slugFromName } from '@/components/workspace/create-workspace-form'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { createAdminWorkspaceAction } from '@/server/web/actions/instance'

/** Create workspace page of the admin console: the admin becomes the owner. The URL follows the name until edited. */
export function AdminCreateWorkspaceForm({ origin }: { origin: string }) {
  const t = useTranslations('admin.workspace')
  const tw = useTranslations('workspace')
  const tc = useTranslations('common')
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [slugEdited, setSlugEdited] = useState(false)
  const slugId = useId()

  return (
    <form
      className='space-y-6'
      onSubmit={event => {
        event.preventDefault()
        run(
          () => createAdminWorkspaceAction({ name: name.trim(), slug }),
          () => {
            toast.success(t('createdToast'))
            router.push(linkto.adminWorkspaces())
          }
        )
      }}
    >
      <fieldset disabled={pending} className='grid gap-4 md:grid-cols-2'>
        <TextField
          label={tw('name')}
          value={name}
          placeholder={tw('namePlaceholder')}
          required
          onChange={value => {
            setName(value)
            if (!slugEdited) setSlug(slugFromName(value))
          }}
        />
        <div className='space-y-1.5'>
          <Label htmlFor={slugId}>{tw('url')}</Label>
          <InputGroup>
            <InputGroupAddon>
              <InputGroupText>{`${origin}/`}</InputGroupText>
            </InputGroupAddon>
            <InputGroupInput
              id={slugId}
              required
              maxLength={48}
              value={slug}
              className='pl-0'
              onChange={event => {
                setSlugEdited(true)
                setSlug(event.target.value.replace(/[^a-zA-Z0-9_-]/g, ''))
              }}
            />
          </InputGroup>
          <p className='text-xs text-muted-foreground'>{tw('urlHint')}</p>
        </div>
      </fieldset>
      <div className='flex flex-wrap gap-2'>
        <Button type='submit' disabled={pending || !name.trim() || !slug}>
          {pending ? tw('creating') : tw('create')}
        </Button>
        <Button variant='secondary' render={<Link href={linkto.adminWorkspaces()} />} nativeButton={false}>
          {tc('back')}
        </Button>
      </div>
    </form>
  )
}
