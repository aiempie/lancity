'use client'

import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { SelectField } from '@/components/ui/custom/select-field'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { linkto } from '@/data/linkto'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { createProjectAction } from '@/server/web/actions/project'

/** Build the project identifier from the name: letters and digits only, upper case, at most 5 characters. */
export function identifierFromName(name: string) {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'D')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 5)
}

export function CreateProjectDialog({
  slug,
  open,
  onOpenChange
}: {
  slug: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const t = useTranslations('project')
  const tc = useTranslations('common')
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [name, setName] = useState('')
  const [identifier, setIdentifier] = useState('')
  const [identifierEdited, setIdentifierEdited] = useState(false)
  const [description, setDescription] = useState('')
  const [network, setNetwork] = useState('2')

  function reset() {
    setName('')
    setIdentifier('')
    setIdentifierEdited(false)
    setDescription('')
    setNetwork('2')
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    run(
      () =>
        createProjectAction(slug, {
          name: name.trim(),
          identifier,
          description,
          network: Number(network)
        }),
      projectId => {
        onOpenChange(false)
        reset()
        router.push(linkto.projectIssues(slug, projectId))
      }
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='sm:max-w-lg'>
        <form onSubmit={submit} className='space-y-4'>
          <DialogHeader>
            <DialogTitle>{t('createTitle')}</DialogTitle>
          </DialogHeader>
          <div className='grid gap-3 sm:grid-cols-[1fr_8rem]'>
            <div className='space-y-1.5'>
              <Label htmlFor='project-name'>{t('name')}</Label>
              <Input
                id='project-name'
                required
                autoFocus
                maxLength={255}
                value={name}
                onChange={event => {
                  setName(event.target.value)
                  if (!identifierEdited) setIdentifier(identifierFromName(event.target.value))
                }}
              />
            </div>
            <div className='space-y-1.5'>
              <Label htmlFor='project-identifier'>{t('identifier')}</Label>
              <Input
                id='project-identifier'
                required
                maxLength={12}
                value={identifier}
                onChange={event => {
                  setIdentifierEdited(true)
                  setIdentifier(event.target.value.replace(/[^a-zA-Z0-9_]/g, '').toUpperCase())
                }}
              />
            </div>
          </div>
          <p className='-mt-2 text-xs text-muted-foreground'>{t('identifierHint')}</p>
          <div className='space-y-1.5'>
            <Label htmlFor='project-description'>{tc('description')}</Label>
            <Textarea
              id='project-description'
              maxLength={10000}
              value={description}
              onChange={event => setDescription(event.target.value)}
            />
          </div>
          <div className='space-y-1.5'>
            <Label htmlFor='project-network'>{t('visibility')}</Label>
            <SelectField
              id='project-network'
              value={network}
              onValueChange={setNetwork}
              items={[
                { value: '2', label: t('public') },
                { value: '0', label: t('private') }
              ]}
            />
            <p className='text-xs text-muted-foreground'>{network === '2' ? t('publicHint') : t('privateHint')}</p>
          </div>
          <DialogFooter>
            <Button type='button' variant='secondary' onClick={() => onOpenChange(false)}>
              {tc('cancel')}
            </Button>
            <Button type='submit' disabled={pending || !name.trim() || !identifier}>
              {t('create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
