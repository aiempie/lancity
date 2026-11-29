'use client'

import { KanbanIcon, PlusIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { useIssueView } from '../view-context'

/** No issue to show: either the project has none yet, or the filters hide them all. */
export function EmptyIssues() {
  const t = useTranslations('issue')
  const { scoped, canEdit, openCreate, updateSettings } = useIssueView()
  const filtered = scoped.length > 0
  return (
    <div className='flex flex-1 flex-col items-center justify-center gap-3 p-10 text-center'>
      <KanbanIcon className='size-10 text-muted-foreground' />
      <p className='font-medium'>{filtered ? t('noMatch') : t('empty')}</p>
      <p className='max-w-sm text-sm text-muted-foreground'>{filtered ? t('noMatchHint') : t('emptyHint')}</p>
      {filtered ? (
        <Button
          variant='secondary'
          onClick={() =>
            updateSettings({
              filters: {
                priority: null,
                state: null,
                state_group: null,
                assignees: null,
                labels: null,
                created_by: null
              }
            })
          }
        >
          {t('clearFilters')}
        </Button>
      ) : (
        canEdit && (
          <Button onClick={() => openCreate()}>
            <PlusIcon />
            {t('createTitle')}
          </Button>
        )
      )}
    </div>
  )
}
