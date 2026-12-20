import { getTranslations } from 'next-intl/server'
import { AdminPage } from '@/components/admin/admin-page'
import { AdminAiSkills } from '@/components/admin/ai/skills'
import { loadAdminAiSkills } from '@/server/web/context'
import { pageMetadata } from '@/lib/metadata'

export const generateMetadata = () => pageMetadata('ai.skills.title')

/** `/admin/ai/skills`: skills agents can load. */
export default async function AdminAiSkillsPage() {
  const [skills, t] = await Promise.all([loadAdminAiSkills(), getTranslations()])
  return (
    <AdminPage
      crumbs={[{ label: t('admin.aiNav.skills') }]}
      title={t('ai.skills.title')}
      description={t('ai.skills.description')}
    >
      <AdminAiSkills skills={skills} />
    </AdminPage>
  )
}
