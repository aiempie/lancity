import { redirect } from 'next/navigation'
import { resolveHomePath } from '@/server/web/context'

/**
 * Root page: signed-in users go to their workspace (or invitations / onboarding).
 * `resolveHomePath` sends everyone else to sign-in through `requireWebActor`.
 */
export default async function Home() {
  redirect(await resolveHomePath())
}
