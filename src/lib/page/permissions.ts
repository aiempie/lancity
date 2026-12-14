import type { PageListItem } from '@/types/content/schema'
import { EUserRole } from '@/types/permission/schema'

/**
 * What the user may do with a page, from upstream's page permissions: the owner and project admins manage it, members
 * edit public pages, only the owner changes access. The server checks again.
 */
export function pagePermissions(page: PageListItem, userId: number, role: number) {
  const owner = page.ownedById === userId
  const canEdit = !page.archivedAt && !page.isLocked && (owner || (role >= EUserRole.MEMBER && page.access === 0))
  return {
    owner,
    canEdit,
    canLock: !page.archivedAt && (owner || role >= EUserRole.MEMBER),
    canUnlock: !page.archivedAt && (owner || role >= EUserRole.ADMIN),
    canChangeAccess: owner && !page.archivedAt,
    canArchive: owner || role >= EUserRole.ADMIN,
    canFavorite: role >= EUserRole.MEMBER
  }
}
