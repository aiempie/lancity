import { NotFoundView } from '@/components/workspace/not-found-view'
import { pageMetadata } from '@/lib/metadata'

export const generateMetadata = () => pageMetadata('common.notFoundTitle')

export default function NotFound() {
  return <NotFoundView />
}
