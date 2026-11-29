'use client'

import { SquaresFourIcon, TagIcon, UserCircleIcon } from '@phosphor-icons/react'
import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'
import { MemberAvatar } from '@/components/workspace/logos'
import { ALL_GROUP, NONE_GROUP, type ViewOptions } from '@/lib/issue/view'
import type { IssueGroupBy, IssuePriority, StateGroup } from '@/types/issue/view-schema'
import { PriorityIcon, StateGroupIcon } from './icons'

const STATE_GROUP_COLORS: Record<StateGroup, string> = {
  backlog: '#60646C',
  unstarted: '#60646C',
  started: '#F59E0B',
  completed: '#46A758',
  cancelled: '#9AA4BC'
}

/** Title and icon of a group of the list or board. */
export function useGroupTitle(groupBy: IssueGroupBy | null, options: ViewOptions) {
  const t = useTranslations('issue')
  return (key: string): { title: string; icon: ReactNode } => {
    if (groupBy === null || key === ALL_GROUP) return { title: t('allWorkItems'), icon: <SquaresFourIcon /> }
    if (groupBy === 'state') {
      const state = options.states.find(item => String(item.id) === key)
      return state
        ? { title: state.name, icon: <StateGroupIcon group={state.group} color={state.color} /> }
        : { title: t('unknown'), icon: null }
    }
    if (groupBy === 'state_detail.group') {
      const group = key as StateGroup
      return {
        title: t(`stateGroup.${group}`),
        icon: <StateGroupIcon group={group} color={STATE_GROUP_COLORS[group]} />
      }
    }
    if (groupBy === 'priority')
      return { title: t(`priority.${key as IssuePriority}`), icon: <PriorityIcon priority={key as IssuePriority} /> }
    if (groupBy === 'labels') {
      if (key === NONE_GROUP) return { title: t('noLabel'), icon: <TagIcon /> }
      const label = options.labels.find(item => String(item.id) === key)
      return {
        title: label?.name ?? t('unknown'),
        icon: <span aria-hidden className='size-2.5 rounded-full' style={{ backgroundColor: label?.color }} />
      }
    }
    if (key === NONE_GROUP) return { title: t('noAssignee'), icon: <UserCircleIcon /> }
    const member = options.members.find(item => String(item.id) === key)
    return member
      ? { title: member.name, icon: <MemberAvatar name={member.name} image={member.image} /> }
      : { title: t('unknownMember'), icon: <UserCircleIcon /> }
  }
}
