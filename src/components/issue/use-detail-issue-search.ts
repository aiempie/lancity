'use client'

import { useEffect, useState } from 'react'
import { searchDetailIssuesAction } from '@/server/web/actions/issue'

/** Fetch bounded candidates as the picker opens and its query changes. */
export function useDetailIssueSearch(
  slug: string,
  projectId: number,
  issueId: number,
  kind: 'parent' | 'child' | 'relation',
  open: boolean
) {
  const [search, setSearch] = useState('')
  const [items, setItems] = useState<{ id: number; label: string }[]>([])
  useEffect(() => {
    if (!open) return
    let live = true
    const timer = setTimeout(
      () => {
        void searchDetailIssuesAction({ slug, projectId }, issueId, kind, search)
          .then(result => {
            if (live) setItems(result.ok ? result.data : [])
          })
          .catch(() => {
            if (live) setItems([])
          })
      },
      search ? 200 : 0
    )
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [slug, projectId, issueId, kind, open, search])
  return { items, setSearch }
}
