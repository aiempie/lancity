import { PageBody, PageHeader, type Crumb } from '@/components/workspace/page-header'
import { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'

/**
 * Frame of an admin console page (upstream `PageWrapper`): breadcrumbs under "Instance admin", then the page title,
 * description and content in the page body.
 */
export async function AdminPage({
  crumbs,
  title,
  description,
  children
}: {
  crumbs: Crumb[]
  title: ReactNode
  description?: ReactNode
  children: ReactNode
}) {
  const t = await getTranslations('admin')
  return (
    <>
      <PageHeader crumbs={[{ label: t('title') }, ...crumbs]} />
      <PageBody>
        <div className='w-full max-w-6xl mx-auto space-y-8 p-4 md:p-6'>
          <div className='space-y-1'>
            <h1 className='text-lg font-semibold'>{title}</h1>
            {description && <p className='text-sm text-muted-foreground'>{description}</p>}
          </div>
          {children}
        </div>
      </PageBody>
    </>
  )
}
