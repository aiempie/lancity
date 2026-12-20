import { redirect } from 'next/navigation'
import { linkto } from '@/data/linkto'
import { pageMetadata } from '@/lib/metadata'

export const generateMetadata = () => pageMetadata('admin.aiNavLabel')

/** `/admin/ai` opens on the providers list. */
export default function AdminAiIndexPage() {
  redirect(linkto.adminAi('providers'))
}
