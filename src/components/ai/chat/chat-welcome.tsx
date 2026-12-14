'use client'

import { SparkleIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'

/** Empty: what to ask, shown before the first message. */
export function ChatWelcome({ hasProject }: { hasProject: boolean }) {
  const t = useTranslations('ai.chat')
  return (
    <Empty className='h-full'>
      <EmptyHeader>
        <EmptyMedia variant='icon'>
          <SparkleIcon />
        </EmptyMedia>
        <EmptyTitle>{t('welcome')}</EmptyTitle>
        {!hasProject && <EmptyDescription>{t('projectHint')}</EmptyDescription>}
      </EmptyHeader>
    </Empty>
  )
}
