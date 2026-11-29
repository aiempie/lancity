import { getTranslations } from 'next-intl/server'
import { Button } from '@/components/ui/button'
import { Link } from '@/components/ui/custom/link'
import { linkto } from '@/data/linkto'

export async function NotFoundView() {
  const t = await getTranslations('common')
  return (
    <main className='flex flex-1 flex-col items-center justify-center gap-3 p-10 text-center'>
      <p className='font-mono text-sm text-muted-foreground'>404</p>
      <h1 className='text-xl font-semibold'>{t('notFoundTitle')}</h1>
      <p className='max-w-sm text-sm text-muted-foreground'>{t('notFoundBody')}</p>
      <Button variant='secondary' nativeButton={false} render={<Link href={linkto.home} />}>
        {t('goHome')}
      </Button>
    </main>
  )
}
