import { redirect } from 'next/navigation'
import { linkto } from '@/data/linkto'

/** `/admin/ai` opens on the providers list. */
export default function AdminAiIndexPage() {
  redirect(linkto.adminAi('providers'))
}
