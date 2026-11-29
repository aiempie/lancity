import { Suspense } from 'react'
import { getTranslations } from 'next-intl/server'
import { CreateWorkspaceForm } from '@/components/workspace/create-workspace-form'
import { Link } from '@/components/ui/custom/link'
import { linkto } from '@/data/linkto'
import { loadWorkspaces } from '@/server/web/context'

async function CreateWorkspaceContent() {
  const [t, workspaces] = await Promise.all([getTranslations('workspace'), loadWorkspaces()])
  return (
    <main className='mx-auto w-full max-w-md space-y-6 px-5 py-12'>
      <div className='space-y-1'>
        <h1 className='text-2xl font-semibold'>{t('createTitle')}</h1>
        <p className='text-sm text-muted-foreground'>{t('createDescription')}</p>
      </div>
      <CreateWorkspaceForm />
      {workspaces.length > 0 && (
        <Link className='text-sm text-primary underline' href={linkto.home}>
          {t('backToWorkspace')}
        </Link>
      )}
    </main>
  )
}

export default function CreateWorkspacePage() {
  return (
    <Suspense>
      <CreateWorkspaceContent />
    </Suspense>
  )
}
