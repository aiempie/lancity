import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import type { Messages } from '@/types/i18n/schema'

type MessagePath<T> = {
  [K in keyof T & string]: T[K] extends string
    ? K
    : T[K] extends Record<string, unknown>
      ? `${K}.${MessagePath<T[K]>}`
      : never
}[keyof T & string]

/** Metadata for a page whose title is already in the message catalogue. */
export async function pageMetadata(path: MessagePath<Messages>): Promise<Metadata> {
  const t = await getTranslations()
  return { title: t(path) }
}

/** Metadata for a page whose title contains resource names loaded from the database. */
export function titledMetadata(...parts: (string | null | undefined)[]): Metadata {
  return { title: parts.filter(Boolean).join(' · ') }
}
