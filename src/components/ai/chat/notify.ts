'use client'

/** The browser setting for "notify me when a reply is done" (the permission itself belongs to the browser). */
export const NOTIFY_KEY = 'lancity.ai.chat.notify'

let originalTitle: string | null = null

/**
 * A reply finished while the page was in the background: mark the tab title until the page is seen again, and show a
 * browser notification when the member turned them on and allowed them.
 */
export function notifyReplyDone(chatTitle: string, reply: string) {
  if (typeof document === 'undefined' || !document.hidden) return
  if (originalTitle === null) {
    originalTitle = document.title
    document.title = `✓ ${originalTitle}`
    document.addEventListener(
      'visibilitychange',
      () => {
        if (originalTitle !== null) document.title = originalTitle
        originalTitle = null
      },
      { once: true }
    )
  }
  if (localStorage.getItem(NOTIFY_KEY) !== 'on' || !('Notification' in window)) return
  if (Notification.permission !== 'granted') return
  const notification = new Notification(chatTitle, {
    body: reply
      .replace(/[#*_`>|]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 160),
    tag: 'lancity-ai-reply'
  })
  notification.onclick = () => {
    window.focus()
    notification.close()
  }
}
