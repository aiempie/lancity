'use client'

import { useFormatter, useNow } from 'next-intl'
import { useSyncExternalStore } from 'react'

const noSubscribe = () => () => {}

/** "5 minutes ago". The server and the first client render show the date instead, so hydration matches. */
export function RelativeTime({ at }: { at: string }) {
  const format = useFormatter()
  const now = useNow({ updateInterval: 60_000 })
  const hydrated = useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false
  )
  const date = new Date(at)
  const full = format.dateTime(date, { dateStyle: 'medium', timeStyle: 'short' })
  return (
    <time dateTime={at} title={full}>
      {/* `now` ticks once a minute, so a save made since then would read "in 2 seconds". */}
      {hydrated ? format.relativeTime(date, date > now ? date : now) : full}
    </time>
  )
}
