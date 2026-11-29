import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { Link } from '@/components/ui/custom/link'
import { linkto } from '@/data/linkto'
import { getActor } from '@/lib/auth/server-session'
import { resolveHomePath } from '@/server/web/context'

async function HomeContent() {
  // Signed-in users go straight to their workspace, like Plane's root page.
  if (await getActor()) redirect(await resolveHomePath())
  const t = await getTranslations()
  return (
    <main className='mx-auto w-full max-w-md space-y-5 px-5 py-12'>
      <h1 className='font-serif text-3xl font-semibold'>Lancity</h1>
      <div className='flex gap-4'>
        <Link className='text-primary underline' href={linkto.login}>
          {t('auth.login')}
        </Link>
        <Link className='text-primary underline' href={linkto.register}>
          {t('auth.register')}
        </Link>
      </div>
    </main>
  )
}

export default function Home() {
  return (
    <Suspense>
      <HomeContent />
    </Suspense>
  )
}
