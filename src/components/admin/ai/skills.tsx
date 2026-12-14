'use client'

import { PencilSimpleIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { toast } from 'sonner'
import { TextField } from '@/components/admin/admin-fields'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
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
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { deleteAiSkillAction, saveAiSkillAction } from '@/server/web/actions/ai'
import type { AiSkillView } from '@/types/ai/schema'

/** Skills page: instructions in Markdown that agents load when a task needs them. */
export function AdminAiSkills({ skills }: { skills: AiSkillView[] }) {
  const t = useTranslations('ai.skills')
  const tc = useTranslations('common')
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [editing, setEditing] = useState<AiSkillView | 'new' | null>(null)
  const [removing, setRemoving] = useState<AiSkillView | null>(null)
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const rows = skills.filter(
    item => item.name.toLowerCase().includes(query) || item.description.toLowerCase().includes(query)
  )

  return (
    <>
      <TableLayout
        search={{ value: search, onChange: setSearch, placeholder: t('search') }}
        actions={
          <Button onClick={() => setEditing('new')}>
            <PlusIcon />
            {t('add')}
          </Button>
        }
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('name')}</TableHead>
              <TableHead className='w-28 text-right'>{t('agents')}</TableHead>
              <TableHead className='w-28'>{t('status')}</TableHead>
              <TableHead className='w-24'>
                <span className='sr-only'>{tc('more')}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length ? (
              rows.map(skill => (
                <TableRow key={skill.id}>
                  <TableCell className='max-w-xl'>
                    <p className='font-medium'>{skill.name}</p>
                    <p className='truncate text-xs text-muted-foreground'>{skill.description}</p>
                  </TableCell>
                  <TableCell className='text-right tabular-nums'>{skill.agentCount}</TableCell>
                  <TableCell>
                    <Badge variant={skill.isActive ? 'secondary' : 'outline'}>
                      {skill.isActive ? t('active') : t('inactive')}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className='flex justify-end gap-1'>
                      <Button
                        size='icon-sm'
                        variant='secondary'
                        aria-label={tc('edit')}
                        onClick={() => setEditing(skill)}
                      >
                        <PencilSimpleIcon />
                      </Button>
                      <Button
                        size='icon-sm'
                        variant='destructive'
                        aria-label={tc('delete')}
                        onClick={() => setRemoving(skill)}
                      >
                        <TrashIcon />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={4} className='py-10 text-center text-muted-foreground'>
                  {search ? tc('noResults') : t('empty')}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableLayout>
      {editing && <SkillDialog skill={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={open => !open && setRemoving(null)}
        title={t('deleteTitle', { name: removing?.name ?? '' })}
        description={t('deleteDescription')}
        confirmLabel={tc('delete')}
        pending={pending}
        onConfirm={() =>
          removing &&
          run(
            () => deleteAiSkillAction(removing.id),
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

function SkillDialog({ skill, onClose }: { skill: AiSkillView | null; onClose: () => void }) {
  const t = useTranslations('ai.skills')
  const tc = useTranslations('common')
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [name, setName] = useState(skill?.name ?? '')
  const [description, setDescription] = useState(skill?.description ?? '')
  const [content, setContent] = useState(skill?.content ?? '')
  const [isActive, setIsActive] = useState(skill?.isActive ?? true)

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className='flex max-h-[90svh] flex-col sm:max-w-3xl'>
        <form
          className='flex min-h-0 flex-col gap-4'
          onSubmit={event => {
            event.preventDefault()
            run(
              () =>
                saveAiSkillAction(skill?.id ?? null, {
                  name: name.trim(),
                  description: description.trim(),
                  content,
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
            <DialogTitle>{skill ? t('editTitle') : t('addTitle')}</DialogTitle>
            <DialogDescription>{t('dialogDescription')}</DialogDescription>
          </DialogHeader>
          <div className='-mx-4 min-h-0 overflow-y-auto px-4 pb-2'>
            <fieldset disabled={pending} className='space-y-4'>
              <TextField
                label={t('name')}
                hint={t('nameHint')}
                value={name}
                onChange={setName}
                placeholder='write-release-notes'
                required
              />
              <TextField
                label={t('descriptionLabel')}
                hint={t('descriptionHint')}
                value={description}
                onChange={setDescription}
                required
              />
              <div className='space-y-1.5'>
                <Label htmlFor='skill-content'>{t('content')}</Label>
                <Textarea
                  id='skill-content'
                  rows={14}
                  className='font-mono text-xs'
                  value={content}
                  onChange={event => setContent(event.target.value)}
                  placeholder={t('contentPlaceholder')}
                />
              </div>
              <label className='flex items-center gap-2 text-sm'>
                <Switch checked={isActive} onCheckedChange={setIsActive} />
                {t('activeLabel')}
              </label>
            </fieldset>
          </div>
          <DialogFooter>
            <Button type='button' variant='secondary' onClick={onClose}>
              {tc('cancel')}
            </Button>
            <Button type='submit' disabled={pending || !name.trim() || !description.trim()}>
              {pending ? tc('saving') : tc('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
