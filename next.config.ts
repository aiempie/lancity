import type { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'

const nextConfig: NextConfig = {
  /* config options here */
  // Pages render without Suspense boundaries: a navigation keeps the current screen until the next one is ready
  // (BProgress shows progress). cacheComponents would require a Suspense or loading.tsx around every dynamic read.
  cacheComponents: false,
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css'
      }
    }
  }
}

export default createNextIntlPlugin()(nextConfig)
