import type { AiMcpPreset } from '@/types/ai/schema'

/**
 * MCP server presets listed under `/admin/ai/mcp`. Only hosted servers that accept a key in a header are here: the
 * MCP client has no OAuth flow. Field labels and descriptions come from `ai.mcp.presets` messages so they are filled
 * in the admin's language. Header values left empty after filling are not sent (`connectMcp`), so an optional key
 * must be the whole header value, not `Bearer {{key}}`.
 */
export const mcpPresets: AiMcpPreset[] = [
  {
    id: 'github',
    name: 'GitHub',
    transport: 'http',
    url: 'https://api.githubcopilot.com/mcp/',
    headers: [
      { name: 'Authorization', value: 'Bearer {{github_token}}' },
      { name: 'X-MCP-Toolsets', value: '{{toolsets}}' },
      { name: 'X-MCP-Readonly', value: '{{readonly}}' }
    ],
    fields: [
      { key: 'github_token', type: 'secret', required: true, text: 'githubToken' },
      { key: 'toolsets', type: 'text', required: false, text: 'githubToolsets' },
      { key: 'readonly', type: 'text', required: false, text: 'githubReadonly' }
    ],
    docsUrl: 'https://github.com/github/github-mcp-server/blob/main/docs/remote-server.md'
  },
  {
    id: 'linear',
    name: 'Linear',
    transport: 'http',
    url: 'https://mcp.linear.app/mcp',
    headers: [{ name: 'Authorization', value: 'Bearer {{linear_api_key}}' }],
    fields: [{ key: 'linear_api_key', type: 'secret', required: true, text: 'linearKey' }],
    docsUrl: 'https://linear.app/docs/mcp'
  },
  {
    // `Basic base64(email:api_token)` or `Bearer <service account key>`; the client cannot base64-encode.
    id: 'atlassian',
    name: 'Atlassian',
    transport: 'http',
    url: 'https://mcp.atlassian.com/v2/mcp',
    headers: [{ name: 'Authorization', value: '{{atlassian_auth}}' }],
    fields: [{ key: 'atlassian_auth', type: 'secret', required: true, text: 'atlassianAuth' }],
    docsUrl: 'https://developer.atlassian.com/cloud/rovo-mcp/guides/configuring-authentication-via-api-token/'
  },
  {
    // MCP tokens exist on Business and Enterprise plans only.
    id: 'notion',
    name: 'Notion',
    transport: 'http',
    url: 'https://mcp.notion.com/mcp',
    headers: [{ name: 'Authorization', value: 'Bearer {{notion_token}}' }],
    fields: [{ key: 'notion_token', type: 'secret', required: true, text: 'notionToken' }],
    docsUrl: 'https://developers.notion.com/guides/mcp/get-started-with-mcp'
  },
  {
    // Streamable HTTP only, user token of an internal or Marketplace app.
    id: 'slack',
    name: 'Slack',
    transport: 'http',
    url: 'https://mcp.slack.com/mcp',
    headers: [{ name: 'Authorization', value: 'Bearer {{slack_token}}' }],
    fields: [{ key: 'slack_token', type: 'secret', required: true, text: 'slackToken' }],
    docsUrl: 'https://docs.slack.dev/ai/slack-mcp-server/'
  },
  {
    // `?project_ref=…&read_only=true` can be added to the URL by hand.
    id: 'supabase',
    name: 'Supabase',
    transport: 'http',
    url: 'https://mcp.supabase.com/mcp',
    headers: [{ name: 'Authorization', value: 'Bearer {{supabase_token}}' }],
    fields: [{ key: 'supabase_token', type: 'secret', required: true, text: 'supabaseToken' }],
    docsUrl: 'https://supabase.com/docs/guides/getting-started/mcp'
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    transport: 'http',
    url: 'https://mcp.cloudflare.com/mcp',
    headers: [{ name: 'Authorization', value: 'Bearer {{cloudflare_api_token}}' }],
    fields: [{ key: 'cloudflare_api_token', type: 'secret', required: true, text: 'cloudflareToken' }],
    docsUrl: 'https://developers.cloudflare.com/agents/model-context-protocol/mcp-servers-for-cloudflare/'
  },
  {
    id: 'render',
    name: 'Render',
    transport: 'http',
    url: 'https://mcp.render.com/mcp',
    headers: [{ name: 'Authorization', value: 'Bearer {{render_api_key}}' }],
    fields: [{ key: 'render_api_key', type: 'secret', required: true, text: 'renderKey' }],
    docsUrl: 'https://render.com/docs/mcp-server'
  },
  {
    // Agent API keys only from 2027-01-11; full-access and non-agent restricted keys get 401.
    id: 'stripe',
    name: 'Stripe',
    transport: 'http',
    url: 'https://mcp.stripe.com',
    headers: [{ name: 'Authorization', value: 'Bearer {{stripe_agent_key}}' }],
    fields: [{ key: 'stripe_agent_key', type: 'secret', required: true, text: 'stripeKey' }],
    docsUrl: 'https://docs.stripe.com/mcp'
  },
  {
    // The key is optional upstream, but `Bearer ` with no key would still be sent, so it is required here.
    id: 'context7',
    name: 'Context7',
    transport: 'http',
    url: 'https://mcp.context7.com/mcp',
    headers: [{ name: 'Authorization', value: 'Bearer {{context7_api_key}}' }],
    fields: [{ key: 'context7_api_key', type: 'secret', required: true, text: 'context7Key' }],
    docsUrl: 'https://context7.com/docs/resources/all-clients'
  },
  {
    // Works without a key at a low free rate limit.
    id: 'exa',
    name: 'Exa',
    transport: 'http',
    url: 'https://mcp.exa.ai/mcp',
    headers: [{ name: 'x-api-key', value: '{{exa_api_key}}' }],
    fields: [{ key: 'exa_api_key', type: 'secret', required: false, text: 'exaKey' }],
    docsUrl: 'https://docs.exa.ai/reference/exa-mcp'
  },
  {
    id: 'firecrawl',
    name: 'Firecrawl',
    transport: 'http',
    url: 'https://mcp.firecrawl.dev/v2/mcp',
    headers: [{ name: 'Authorization', value: 'Bearer {{firecrawl_api_key}}' }],
    fields: [{ key: 'firecrawl_api_key', type: 'secret', required: true, text: 'firecrawlKey' }],
    docsUrl: 'https://docs.firecrawl.dev/mcp-server'
  },
  {
    id: 'tinyfish',
    name: 'TinyFish',
    transport: 'http',
    url: 'https://agent.tinyfish.ai/mcp',
    headers: [{ name: 'X-API-Key', value: '{{tinyfish_api_key}}' }],
    fields: [{ key: 'tinyfish_api_key', type: 'secret', required: true, text: 'tinyfishKey' }],
    docsUrl: 'https://docs.tinyfish.ai/mcp-integration'
  },
  {
    // The key goes in `Authorization` without a `Bearer` prefix, next to the account ID.
    id: 'wix',
    name: 'Wix',
    transport: 'http',
    url: 'https://mcp.wix.com/mcp',
    headers: [
      { name: 'Authorization', value: '{{wix_api_key}}' },
      { name: 'wix-account-id', value: '{{wix_account_id}}' }
    ],
    fields: [
      { key: 'wix_api_key', type: 'secret', required: true, text: 'wixKey' },
      { key: 'wix_account_id', type: 'text', required: true, text: 'wixAccountId' }
    ],
    docsUrl: 'https://dev.wix.com/docs/api-reference/articles/ai-tools/wix-mcp/about-the-wix-mcp'
  },
  {
    id: 'metricool',
    name: 'Metricool',
    transport: 'http',
    url: 'https://ai.metricool.com/mcp',
    headers: [{ name: 'X-Mc-Auth', value: '{{metricool_api_key}}' }],
    fields: [{ key: 'metricool_api_key', type: 'secret', required: true, text: 'metricoolKey' }],
    docsUrl: 'https://help.metricool.com/how-to-connect-metricools-mcp-eqp9h'
  },
  {
    id: 'windsor',
    name: 'Windsor.ai',
    transport: 'http',
    url: 'https://mcp.windsor.ai/',
    headers: [{ name: 'Authorization', value: 'Bearer {{windsor_api_key}}' }],
    fields: [{ key: 'windsor_api_key', type: 'secret', required: true, text: 'windsorKey' }],
    docsUrl: 'https://windsor.ai/documentation/mcp/any-ai-client/'
  },
  {
    // API-key connections are read only.
    id: 'vidiq',
    name: 'vidIQ',
    transport: 'http',
    url: 'https://mcp.vidiq.com/mcp',
    headers: [{ name: 'Authorization', value: 'Bearer {{vidiq_api_key}}' }],
    fields: [{ key: 'vidiq_api_key', type: 'secret', required: true, text: 'vidiqKey' }],
    docsUrl: 'https://support.vidiq.com/en/articles/15082430-vidiq-mcp'
  }
]
