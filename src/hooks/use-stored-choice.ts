'use client'

import { useCallback, useSyncExternalStore } from 'react'

const STORE_EVENT = 'lancity:stored-choice'

/** A choice kept in localStorage (like upstream's `useLocalStorage`); the server render uses `fallback`. */
export function useStoredChoice<T extends string>(
  key: string,
  fallback: T,
  allowed: readonly T[]
): [T, (value: T) => void] {
  const value = useSyncExternalStore(
    listener => {
      window.addEventListener(STORE_EVENT, listener)
      window.addEventListener('storage', listener)
      return () => {
        window.removeEventListener(STORE_EVENT, listener)
        window.removeEventListener('storage', listener)
      }
    },
    () => {
      const stored = window.localStorage.getItem(key) as T | null
      return stored !== null && allowed.includes(stored) ? stored : fallback
    },
    () => fallback
  )
  const set = useCallback(
    (next: T) => {
      window.localStorage.setItem(key, next)
      window.dispatchEvent(new Event(STORE_EVENT))
    },
    [key]
  )
  return [value, set]
}

/** A list of choices kept in localStorage as a comma separated string; unknown entries are dropped. */
export function useStoredList<T extends string>(key: string, allowed: readonly T[]): [T[], (value: T[]) => void] {
  const raw = useSyncExternalStore(
    listener => {
      window.addEventListener(STORE_EVENT, listener)
      window.addEventListener('storage', listener)
      return () => {
        window.removeEventListener(STORE_EVENT, listener)
        window.removeEventListener('storage', listener)
      }
    },
    () => window.localStorage.getItem(key) ?? '',
    () => ''
  )
  const value = raw.split(',').filter((item): item is T => allowed.includes(item as T))
  const set = useCallback(
    (next: T[]) => {
      window.localStorage.setItem(key, next.join(','))
      window.dispatchEvent(new Event(STORE_EVENT))
    },
    [key]
  )
  return [value, set]
}

/** Upstream's "comment shortcut" preference: which key sends a comment. */
export const COMMENT_SUBMIT_KEYS = ['enter', 'mod-enter'] as const
export type CommentSubmitKey = (typeof COMMENT_SUBMIT_KEYS)[number]
export const useCommentSubmitKey = () =>
  useStoredChoice<CommentSubmitKey>('lancity:comment-submit', 'enter', COMMENT_SUBMIT_KEYS)
