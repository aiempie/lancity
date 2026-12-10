import { redirect } from 'next/navigation'
import { linkto } from '@/data/linkto'

/** `/admin` has no page of its own; the console opens on General, like upstream's post-sign-in redirect. */
export default function AdminIndexPage() {
  redirect(linkto.adminSettings())
}
