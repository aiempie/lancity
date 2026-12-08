'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type Method = 'password' | 'code'

/**
 * Password and email code forms sit side by side in a track. Switching to the code form slides it in from
 * the right, switching back slides the password form in from the left. The box follows the height of the
 * visible form, and the hidden one is inert.
 */
export function SignInMethods({ password, code }: { password: ReactNode; code: ReactNode }) {
  const t = useTranslations('auth.entry')
  const [method, setMethod] = useState<Method>('password')
  const [height, setHeight] = useState<number>()
  const panels = useRef<Record<Method, HTMLDivElement | null>>({ password: null, code: null })
  const switched = useRef(false)

  // Follow the visible form's height, also when it grows (an error message, the code step).
  useEffect(() => {
    const panel = panels.current[method]
    if (!panel) return
    const observer = new ResizeObserver(() => setHeight(panel.offsetHeight))
    observer.observe(panel)
    return () => observer.disconnect()
  }, [method])

  // Move focus into the form that slid in. `preventScroll` keeps the browser from scrolling the clipped
  // track to the field, which would skip the animation.
  useEffect(() => {
    if (!switched.current) return
    panels.current[method]?.querySelector<HTMLElement>('input:not([type=hidden])')?.focus({ preventScroll: true })
  }, [method])

  function toggle() {
    switched.current = true
    setMethod(value => (value === 'password' ? 'code' : 'password'))
  }

  const panelClass = 'w-1/2 shrink-0 px-1 py-1 transition-opacity duration-300 motion-reduce:transition-none'
  return (
    <div className='space-y-3'>
      <div
        className='-mx-1 -my-1 overflow-hidden transition-[height] duration-300 ease-out motion-reduce:transition-none'
        style={{ height }}
      >
        <div
          className='flex w-[200%] items-start transition-transform duration-300 ease-out motion-reduce:transition-none'
          style={{ transform: method === 'code' ? 'translateX(-50%)' : 'translateX(0)' }}
        >
          <div
            ref={node => {
              panels.current.password = node
            }}
            className={cn(panelClass, method !== 'password' && 'opacity-0')}
            inert={method !== 'password'}
            data-method='password'
          >
            {password}
          </div>
          <div
            ref={node => {
              panels.current.code = node
            }}
            className={cn(panelClass, method !== 'code' && 'opacity-0')}
            inert={method !== 'code'}
            data-method='code'
          >
            {code}
          </div>
        </div>
      </div>
      <Button className='w-full' type='button' variant='link' size='sm' onClick={toggle}>
        {t(method === 'password' ? 'useCode' : 'usePassword')}
      </Button>
    </div>
  )
}
