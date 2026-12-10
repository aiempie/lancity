'use client'

import { GitBranchIcon, GithubLogoIcon, GitlabLogoIcon, GoogleLogoIcon } from '@phosphor-icons/react'
import type { AdminOauthProvider } from '@/types/instance/schema'

const icons = { google: GoogleLogoIcon, github: GithubLogoIcon, gitlab: GitlabLogoIcon, gitea: GitBranchIcon }

/** Logo of an OAuth provider. Phosphor has no Gitea logo, so Gitea uses a branch icon. */
export function ProviderIcon({ provider }: { provider: AdminOauthProvider }) {
  const ProviderLogo = icons[provider]
  return <ProviderLogo aria-hidden />
}
