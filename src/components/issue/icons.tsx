import { cn } from '@/lib/utils'
import type { IssuePriority, StateGroup } from '@/types/issue/view-schema'

/** Plane's state group glyphs: dashed circle, circle, half circle, check and cross. */
export function StateGroupIcon({ group, color, className }: { group: StateGroup; color: string; className?: string }) {
  const common = { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true as const }
  const box = cn('shrink-0', className)
  if (group === 'backlog')
    return (
      <svg {...common} className={box}>
        <circle cx='8' cy='8' r='6.5' stroke={color} strokeWidth='1.5' strokeDasharray='2.5 2' />
      </svg>
    )
  if (group === 'unstarted')
    return (
      <svg {...common} className={box}>
        <circle cx='8' cy='8' r='6.5' stroke={color} strokeWidth='1.5' />
      </svg>
    )
  if (group === 'started')
    return (
      <svg {...common} className={box}>
        <circle cx='8' cy='8' r='6.5' stroke={color} strokeWidth='1.5' />
        <path d='M8 3.5a4.5 4.5 0 0 1 0 9z' fill={color} />
      </svg>
    )
  if (group === 'completed')
    return (
      <svg {...common} className={box}>
        <circle cx='8' cy='8' r='7' fill={color} />
        <path d='m5 8.2 2 2 4-4.2' stroke='white' strokeWidth='1.5' strokeLinecap='round' strokeLinejoin='round' />
      </svg>
    )
  return (
    <svg {...common} className={box}>
      <circle cx='8' cy='8' r='7' fill={color} />
      <path d='m5.5 5.5 5 5m0-5-5 5' stroke='white' strokeWidth='1.5' strokeLinecap='round' />
    </svg>
  )
}

/** Plane's priority glyphs: a red alert box for urgent, signal bars for high to low, a dash for none. */
export function PriorityIcon({ priority, className }: { priority: IssuePriority; className?: string }) {
  const common = {
    width: 14,
    height: 14,
    viewBox: '0 0 16 16',
    'aria-hidden': true as const,
    className: cn('shrink-0', className)
  }
  if (priority === 'urgent')
    return (
      <svg {...common}>
        <rect x='1' y='1' width='14' height='14' rx='3' fill='#ef4444' />
        <path d='M8 4.5v4.5M8 11.2v.3' stroke='white' strokeWidth='1.8' strokeLinecap='round' />
      </svg>
    )
  if (priority === 'none')
    return (
      <svg {...common} fill='none'>
        <path d='M3.5 8h9' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round' opacity='0.6' />
      </svg>
    )
  const level = priority === 'high' ? 3 : priority === 'medium' ? 2 : 1
  const color = priority === 'high' ? '#f97316' : priority === 'medium' ? '#eab308' : '#3b82f6'
  return (
    <svg {...common}>
      {[0, 1, 2].map(index => (
        <rect
          key={index}
          x={2 + index * 4.5}
          y={10 - index * 3.5}
          width='3'
          height={4 + index * 3.5}
          rx='1'
          fill={index < level ? color : 'currentColor'}
          opacity={index < level ? 1 : 0.25}
        />
      ))}
    </svg>
  )
}
