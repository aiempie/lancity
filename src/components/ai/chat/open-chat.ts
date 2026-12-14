'use client'

import { useSyncExternalStore } from 'react'
import type { AiChatListItem } from '@/types/ai/schema'

// The chat open on the page, for the history list beside it. A chat just created or branched opens before the list
// (rendered by the layout) knows it; the list shows it from here instead of reloading the page, because a reload
// while the chat page opens can interrupt the first reply.
let openChat: AiChatListItem | null = null
const listeners = new Set<() => void>()

export function setOpenChat(chat: AiChatListItem | null) {
  openChat = chat
  listeners.forEach(listener => listener())
}

export function useOpenChat() {
  return useSyncExternalStore(
    listener => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => openChat,
    () => null
  )
}
