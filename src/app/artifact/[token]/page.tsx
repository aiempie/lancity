import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { SharedDocumentView } from '@/components/ai/shared-document'
import { Button } from '@/components/ui/button'
import { Link } from '@/components/ui/custom/link'
import { linkto } from '@/data/linkto'
import { loadSharedDocument } from '@/server/web/context'

export async function generateMetadata({ params }: PageProps<'/artifact/[token]'>): Promise<Metadata> {
  const { token } = await params
  const result = await loadSharedDocument(token)
  return {
    title: result.status === 'ok' && result.document.title ? result.document.title : { absolute: 'Lancity' },
    robots: { index: false, follow: false },
    referrer: 'no-referrer'
  }
}

/**
 * `/artifact/:token`: a chat document shared by link. A public link opens for anyone; a link for members asks a
 * visitor to sign in, and shows nothing to someone outside the workspace or project.
 */
export default async function SharedDocumentPage({ params }: PageProps<'/artifact/[token]'>) {
  const { token } = await params
  const [result, t] = await Promise.all([loadSharedDocument(token), getTranslations('ai.sharedDocument')])
  if (result.status === 'ok') return <SharedDocumentView document={result.document} />
  const login = result.status === 'login'
  return (
    <main className='flex flex-1 flex-col items-center justify-center gap-3 p-10 text-center'>
      <h1 className='text-xl font-semibold'>{login ? t('loginTitle') : t('missingTitle')}</h1>
      <p className='max-w-sm text-sm text-muted-foreground'>
        {login ? t('loginDescription') : t('missingDescription')}
      </p>
      {login && (
        <Button nativeButton={false} render={<Link href={linkto.login} />}>
          {t('login')}
        </Button>
      )}
    </main>
  )
}
