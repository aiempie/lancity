/** Service error codes with their own message in the `errors` group. Others fall back to the HTTP status. */
const knownCodes: Record<string, string> = {
  WORKSPACE_SLUG_EXISTS: 'slugTaken',
  SLUG_IN_USE: 'slugTaken',
  LAST_AUTH_METHOD: 'lastAuthMethod',
  SMTP_NOT_CONFIGURED: 'smtpNotConfigured',
  EMAIL_CHECK_FAILED: 'testEmailFailed',
  ENCRYPTION_KEY_MISSING: 'encryptionKeyMissing',
  ADMIN_PASSWORD_REQUIRED: 'adminPasswordRequired',
  AI_BUDGET_EXCEEDED: 'aiBudgetExceeded',
  AI_NOT_AVAILABLE: 'aiNotAvailable',
  AI_AGENT_UNAVAILABLE: 'aiNotAvailable',
  AI_MODEL_EXISTS: 'aiModelExists',
  AI_PROVIDER_KEY_REQUIRED: 'aiProviderKeyRequired',
  AI_PROVIDER_KEY_MISSING: 'aiProviderKeyRequired',
  AI_PROVIDER_REQUEST_FAILED: 'aiProviderRequestFailed',
  AI_PRICES_NOT_FOUND: 'aiPricesNotFound',
  AI_PRICE_SOURCE_NOT_FOUND: 'aiPriceSourceNotFound',
  AI_PRICE_CATALOG_UNAVAILABLE: 'aiPriceCatalogUnavailable',
  AI_REQUEST_FAILED: 'aiRequestFailed',
  AI_CONTEXT_TOO_LONG: 'aiContextTooLong',
  AI_NOTHING_TO_COMPACT: 'aiNothingToCompact',
  AI_FILE_TYPE: 'aiFileType',
  AI_FILE_TOO_LARGE: 'aiFileTooLarge',
  AI_MCP_FIELDS_MISSING: 'aiMcpFieldsMissing',
  AI_MCP_CONNECT_FAILED: 'aiMcpConnectFailed',
  AI_MCP_REDIRECT: 'aiMcpConnectFailed',
  AI_MCP_URL_INVALID: 'aiMcpInvalidUrl',
  AI_MCP_HTTPS_REQUIRED: 'aiMcpHttpsRequired',
  AI_MCP_ORIGIN_DENIED: 'aiMcpOriginDenied',
  AI_MCP_CONNECTION_CHANGED: 'aiMcpConnectionChanged',
  AI_CUSTOM_MCP_DISABLED: 'aiCustomMcpDisabled',
  DECRYPTION_FAILED: 'decryptionFailed',
  WORKSPACE_CREATION_DISABLED: 'workspaceCreationDisabled',
  PROJECT_EXISTS: 'projectTaken',
  STATE_NAME_EXISTS: 'stateNameTaken',
  LABEL_NAME_EXISTS: 'labelNameTaken',
  VAULT_EXISTS: 'vaultExists',
  VAULT_NOT_FOUND: 'vaultMissing',
  VAULT_CONFLICT: 'vaultConflict',
  VAULT_HAS_NOTES: 'vaultHasNotes',
  TOO_MANY_PASSKEYS: 'tooManyPasskeys',
  PASSKEY_EXISTS: 'passkeyExists',
  STICKY_ENCRYPTED: 'stickyEncrypted',
  STICKY_NOT_ENCRYPTED: 'stickyNotEncrypted',
  STICKY_VERSION_CONFLICT: 'stickyChangedElsewhere',
  SLACK_TOKEN_INVALID: 'slackTokenInvalid',
  SLACK_REQUEST_FAILED: 'slackRequestFailed',
  SLACK_NOT_CONNECTED: 'slackNotConnected',
  SLACK_USER_NOT_FOUND: 'slackUserNotFound',
  INVALID_EMAIL: 'invalidEmail',
  EMAIL_UNCHANGED: 'emailUnchanged',
  EMAIL_TAKEN: 'emailTaken',
  EMAIL_CODE_INVALID: 'emailCodeInvalid',
  RATE_LIMIT_EXCEEDED: 'tooManyAttempts'
}

/** The `errors` message key for an error code and HTTP status, on the server and in the browser. */
export function errorKeyFor(code: string, status: number) {
  if (knownCodes[code]) return knownCodes[code]
  if (status === 401) return 'sessionExpired'
  if (status === 403) return 'forbidden'
  if (status === 404) return 'notFound'
  if (status === 409) return 'conflict'
  if (status === 400 || status === 422) return 'invalidForm'
  return 'actionFailed'
}
