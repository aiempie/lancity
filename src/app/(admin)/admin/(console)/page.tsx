import { redirect } from 'next/navigation'
import { linkto } from '@/data/linkto'
import { pageMetadata } from '@/lib/metadata'

export const generateMetadata = () => pageMetadata('admin.title')

/** `/admin` has no page of its own; the console opens on General, like upstream's post-sign-in redirect. */
export default function AdminIndexPage() {
  redirect(linkto.adminSettings())
}
