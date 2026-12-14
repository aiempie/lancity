'use client'

import { CheckIcon, CopyIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { useEffect, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { SelectField } from '@/components/ui/custom/select-field'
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
import { linkto } from '@/data/linkto'
import { useServerAction } from '@/hooks/use-server-action'
import { shareAiDocumentAction, unshareAiDocumentAction } from '@/server/web/actions/ai'
import { AI_SHARE_EXPIRIES, type AiDocumentShare, type AiShareAudience, type AiShareExpiry } from '@/types/ai/schema'

/** The full address of a link, for copying. */
export const shareUrl = (token: string) => `${window.location.origin}${linkto.sharedDocument(token)}`

/**
 * Share a version of a document: who may open the link (members of the chat's project, when it has one, of the
 * workspace, or anyone) and until when. A shared document gets the same link when saved again, with this version.
 */
export function ShareDialog({
  slug,
  chatId,
  documentId,
  version,
  hasProject,
  share,
  onChange,
  onClose
}: {
  slug: string
  chatId: number
  documentId: string
  /** The version shown in the panel, which the link shows once saved. */
  version: number
  hasProject: boolean
  share: AiDocumentShare | null
  /** The link was made, changed (new value) or removed (null). */
  onChange: (share: AiDocumentShare | null) => void
  onClose: () => void
}) {
  const t = useTranslations('ai.chat.documents')
  const tc = useTranslations('common')
  const { pending, run } = useServerAction()
  const [audience, setAudience] = useState<AiShareAudience>(
    share?.audience === 'project' && !hasProject ? 'workspace' : (share?.audience ?? 'workspace')
  )
  // A link with an expiry keeps it unless another one is chosen.
  const [expiry, setExpiry] = useState<AiShareExpiry | 'keep'>(share?.expiresAt ? 'keep' : 'never')
  const audiences: AiShareAudience[] = [...(hasProject ? (['project'] as const) : []), 'workspace', 'public']
  const expiries = [
    ...(share?.expiresAt ? [{ value: 'keep', label: t('keepExpiry', { date: new Date(share.expiresAt) }) }] : []),
    ...AI_SHARE_EXPIRIES.map(value => ({
      value,
      label: value === 'never' ? t('expiries.never') : t('expiries.days', { days: Number(value) })
    }))
  ]
  const save = (event: FormEvent) => {
    event.preventDefault()
    run(
      () =>
        shareAiDocumentAction({
          workspaceSlug: slug,
          chatId,
          documentId,
          version,
          audience,
          ...(expiry !== 'keep' && { expiresIn: expiry })
        }),
      saved => {
        onChange(saved)
        setExpiry(saved.expiresAt ? 'keep' : 'never')
        toast.success(t('linkSaved'))
      }
    )
  }
  const stop = () =>
    run(
      () => unshareAiDocumentAction({ workspaceSlug: slug, chatId, documentId }),
      () => {
        onChange(null)
        toast.success(t('stopped'))
        onClose()
      }
    )
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <form onSubmit={save} className='space-y-4'>
          <DialogHeader>
            <DialogTitle>{t('shareTitle')}</DialogTitle>
            <DialogDescription>{t('shareDescription')}</DialogDescription>
          </DialogHeader>
          {share && <CopyLink token={share.token} />}
          <div className='grid gap-3'>
            <div className='space-y-1.5'>
              <Label htmlFor='ai-share-audience'>{t('audience')}</Label>
              <SelectField
                id='ai-share-audience'
                value={audience}
                items={audiences.map(value => ({ value, label: t(`audiences.${value}`) }))}
                onValueChange={value => setAudience(value as AiShareAudience)}
              />
            </div>
            <div className='space-y-1.5'>
              <Label htmlFor='ai-share-expiry'>{t('expiry')}</Label>
              <SelectField
                id='ai-share-expiry'
                value={expiry}
                items={expiries}
                onValueChange={value => setExpiry(value as AiShareExpiry | 'keep')}
              />
            </div>
          </div>
          {audience === 'public' && (
            <p className='rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm'>
              {t('publicWarning')}
            </p>
          )}
          {share && (
            <p className='text-sm text-muted-foreground'>
              {share.version === version
                ? t('sharedVersion', { version })
                : t('changeVersion', { shared: share.version, current: version })}
            </p>
          )}
          <DialogFooter className='gap-2 sm:justify-between'>
            {share ? (
              <Button type='button' variant='destructive' disabled={pending} onClick={stop}>
                {t('stopSharing')}
              </Button>
            ) : (
              <span />
            )}
            <div className='flex gap-2 max-sm:flex-col-reverse'>
              <Button type='button' variant='secondary' onClick={onClose}>
                {share ? tc('close') : tc('cancel')}
              </Button>
              <Button type='submit' disabled={pending}>
                {share ? t('saveLink') : t('createLink')}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** The link's address with a copy button. */
function CopyLink({ token }: { token: string }) {
  const t = useTranslations('ai.chat.documents')
  const tc = useTranslations('ai.chat')
  const [copied, setCopied] = useState(false)
  const url = shareUrl(token)
  useEffect(() => {
    if (!copied) return
    const timeout = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timeout)
  }, [copied])
  return (
    <div className='flex gap-2'>
      <Input readOnly value={url} aria-label={t('copyLink')} onFocus={event => event.target.select()} />
      <Button
        type='button'
        variant='secondary'
        onClick={() =>
          void navigator.clipboard.writeText(url).then(
            () => {
              setCopied(true)
              toast.success(t('linkCopied'))
            },
            () => toast.error(tc('copyFailed'))
          )
        }
      >
        {copied ? <CheckIcon /> : <CopyIcon />}
        {t('copyLink')}
      </Button>
    </div>
  )
}
