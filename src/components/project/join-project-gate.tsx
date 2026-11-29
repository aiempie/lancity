'use client'

import { UsersThreeIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { joinProjectAction } from '@/server/web/actions/project'

export function JoinProjectGate({ slug, projectId, name }: { slug: string; projectId: number; name: string }) {
  const t = useTranslations('project')
  const router = useRouter()
  const { pending, run } = useServerAction()
  return (
    <div className='flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center'>
      <UsersThreeIcon className='size-10 text-muted-foreground' />
      <h1 className='text-lg font-semibold'>{t('notMemberTitle', { name })}</h1>
      <p className='max-w-sm text-sm text-muted-foreground'>{t('notMemberDescription')}</p>
      <Button
        disabled={pending}
        onClick={() =>
          run(
            () => joinProjectAction({ slug, projectId }),
            () => router.refresh()
          )
        }
      >
        {t('join')}
      </Button>
    </div>
  )
}
