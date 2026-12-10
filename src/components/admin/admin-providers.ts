import type { AdminAuthMethodKey, AdminConfigurationKey, AdminOauthProvider } from '@/types/instance/schema'

/**
 * Per-provider configuration keys and the page where the provider's OAuth app is created. No icons here, so server
 * pages can import it; the logos are in `ProviderIcon`.
 */
export type ProviderMeta = {
  name: string
  enabledKey: AdminAuthMethodKey
  clientIdKey: AdminConfigurationKey
  clientSecretKey: AdminConfigurationKey
  syncKey: AdminConfigurationKey
  /** GitLab and Gitea: the server URL (required). */
  hostKey?: AdminConfigurationKey
  /** GitHub: optional organization that users must belong to. */
  organizationKey?: AdminConfigurationKey
  docsUrl: string
}

export const PROVIDERS: Record<AdminOauthProvider, ProviderMeta> = {
  google: {
    name: 'Google',
    enabledKey: 'IS_GOOGLE_ENABLED',
    clientIdKey: 'GOOGLE_CLIENT_ID',
    clientSecretKey: 'GOOGLE_CLIENT_SECRET',
    syncKey: 'ENABLE_GOOGLE_SYNC',
    docsUrl: 'https://console.cloud.google.com/apis/credentials'
  },
  github: {
    name: 'GitHub',
    enabledKey: 'IS_GITHUB_ENABLED',
    clientIdKey: 'GITHUB_CLIENT_ID',
    clientSecretKey: 'GITHUB_CLIENT_SECRET',
    syncKey: 'ENABLE_GITHUB_SYNC',
    organizationKey: 'GITHUB_ORGANIZATION_ID',
    docsUrl: 'https://github.com/settings/applications/new'
  },
  gitlab: {
    name: 'GitLab',
    enabledKey: 'IS_GITLAB_ENABLED',
    clientIdKey: 'GITLAB_CLIENT_ID',
    clientSecretKey: 'GITLAB_CLIENT_SECRET',
    syncKey: 'ENABLE_GITLAB_SYNC',
    hostKey: 'GITLAB_HOST',
    docsUrl: 'https://docs.gitlab.com/ee/integration/oauth_provider.html'
  },
  gitea: {
    name: 'Gitea',
    enabledKey: 'IS_GITEA_ENABLED',
    clientIdKey: 'GITEA_CLIENT_ID',
    clientSecretKey: 'GITEA_CLIENT_SECRET',
    syncKey: 'ENABLE_GITEA_SYNC',
    hostKey: 'GITEA_HOST',
    docsUrl: 'https://docs.gitea.com/development/oauth2-provider'
  }
}
