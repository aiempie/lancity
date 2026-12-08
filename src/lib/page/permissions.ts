import type { PageListItem } from '@/types/content/schema'

/**
 * What the user may do with a page, from upstream's page permissions: the owner and project admins manage it, members
 * edit public pages, only the owner changes access. The server checks again.
 */
export function pagePermissions(page: PageListItem, userId: number, role: number) {
  const owner = page.ownedById === userId
  const canEdit = !page.archivedAt && !page.isLocked && (owner || (role >= 15 && page.access === 0))
  return {
    owner,
    canEdit,
    canLock: !page.archivedAt && (owner || role >= 15),
    canUnlock: !page.archivedAt && (owner || role >= 20),
    canChangeAccess: owner && !page.archivedAt,
    canArchive: owner || role >= 20,
    canFavorite: role >= 15
  }
}
