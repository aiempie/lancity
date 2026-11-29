'use client'

import { usePathname } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { useRouter } from '@/hooks/use-router'
import type { IssueDetailData } from '@/types/issue/view-schema'
import { IssueDetail } from './issue-detail'
import { useIssueView } from './view-context'

/** Plane's peek overview: the issue detail in a side panel over the layout, opened by `?peekId=`. */
export function IssuePeek({ data }: { data: IssueDetailData | null }) {
  const t = useTranslations('issue')
  const router = useRouter()
  const pathname = usePathname()
  const { slug, project, options, canEdit, isAdmin, currentUserId, issues } = useIssueView()
  const close = () => router.replace(pathname, { scroll: false })
  return (
    <Sheet open={data !== null} onOpenChange={open => !open && close()}>
      <SheetContent side='right' showCloseButton={false} className='w-full gap-0 p-0 sm:max-w-2xl'>
        <SheetTitle className='sr-only'>{data?.issue.name ?? t('detail.title')}</SheetTitle>
        <SheetDescription className='sr-only'>{t('detail.peekDescription')}</SheetDescription>
        {data && (
          <IssueDetail
            key={data.issue.id}
            mode='peek'
            slug={slug}
            project={project}
            options={options}
            canEdit={canEdit}
            isAdmin={isAdmin}
            currentUserId={currentUserId}
            data={data}
            projectIssues={issues}
            onClose={close}
          />
        )}
      </SheetContent>
    </Sheet>
  )
}
