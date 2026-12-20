import { AdminLoginForm } from '@/components/admin/admin-login-form'
import { pageMetadata } from '@/lib/metadata'

export const generateMetadata = () => pageMetadata('admin.login.title')

/** `/admin/login`: email and password sign-in for instance admins. */
export default function AdminLoginPage() {
  return <AdminLoginForm />
}
