'use client'

import { useTranslations } from 'next-intl'
import { useTransition } from 'react'
import { toast } from 'sonner'
import { getErrorMessage } from '@/data/i18n/config'
import type { ActionResult } from '@/types/common/schema'

/** Run a Server Action in a transition and show its error, translated, in a toast. */
export function useServerAction() {
  const te = useTranslations('errors')
  const [pending, startTransition] = useTransition()

  function run<T>(action: () => Promise<ActionResult<T>>, onSuccess?: (data: T) => void, onError?: () => void) {
    startTransition(async () => {
      const result = await action()
      if (result.ok) onSuccess?.(result.data)
      else {
        toast.error(getErrorMessage(te, result.error))
        onError?.()
      }
    })
  }

  return { pending, run }
}
