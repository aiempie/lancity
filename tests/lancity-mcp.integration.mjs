import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { createMCPClient } from '@ai-sdk/mcp'
import { test } from 'vitest'

const base = new URL(process.env.LANCITY_TEST_URL ?? 'http://localhost:4198')
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname), 'Use an isolated local Worker')
assert.ok(process.env.LANCITY_TEST_D1, 'Set LANCITY_TEST_D1 to the isolated Worker database file')

async function api(path, { cookie, method = 'GET', body, status = 200 } = {}) {
  const headers = new Headers({ origin: base.origin })
  if (cookie) headers.set('cookie', cookie)
  if (body !== undefined) headers.set('content-type', 'application/json')
  if (path === '/api/auth/sign-up/email') {
    const [network, address] = randomBytes(2)
    headers.set('cf-connecting-ip', `198.18.${network}.${address}`)
  }
  const response = await fetch(new URL(path, base), {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'manual'
  })
  assert.equal(response.status, status, `${method} ${path} returned ${response.status}`)
  return response
}

const endpoint = new URL('/api/mcp', base).href

function connect(headers, protocolVersionDiscovery = true) {
  return createMCPClient({
    protocolVersionDiscovery,
    transport: { type: 'http', url: endpoint, headers, redirect: 'error' }
  })
}

function mcpRequest(headers) {
  return fetch(endpoint, {
    method: 'POST',
    headers: { accept: 'application/json, text/event-stream', 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    redirect: 'manual'
  })
}

function toolPayload(result) {
  if (result.structuredContent) return result.structuredContent
  const content = result.content.find(part => part.type === 'text')
  assert.ok(content, 'Expected the tool to return text or structured data')
  return JSON.parse(content.text)
}

test('MCP tools update Lancity tickets, isolate workspaces, and deduplicate concurrent writes', async () => {
  const runId = randomUUID().replaceAll('-', '').slice(0, 12)
  const username = `mcp${runId}`
  const registration = await api('/api/auth/sign-up/email', {
    method: 'POST',
    body: { name: 'MCP Test Owner', username, email: `${username}@example.com`, password: 'isolated-test-password' }
  })
  const { user } = await registration.json()
  const cookie = registration.headers
    .getSetCookie()
    .map(header => header.split(';', 1)[0])
    .join('; ')
  const post = async (path, body) => (await api(path, { cookie, method: 'POST', body, status: 201 })).json()
  const slug = `mcp-${runId}`
  const outsideSlug = `${slug}-outside`
  const workspace = await post('/api/v1/workspaces', { name: 'MCP test', slug })
  await post('/api/v1/workspaces', { name: 'MCP outside scope', slug: outsideSlug })
  const project = await post(`/api/v1/workspaces/${slug}/projects`, { name: 'MCP test', identifier: 'MCP' })
  const outsideProject = await post(`/api/v1/workspaces/${outsideSlug}/projects`, {
    name: 'Outside',
    identifier: 'OUT'
  })
  const projectPath = `/api/v1/workspaces/${slug}/projects/${project.id}`
  const [bug, reviewed, preserve, outsideLabel] = await Promise.all([
    post(`${projectPath}/labels`, { name: 'Bug' }),
    post(`${projectPath}/labels`, { name: 'Reviewed' }),
    post(`${projectPath}/labels`, { name: 'Preserve' }),
    post(`/api/v1/workspaces/${outsideSlug}/projects/${outsideProject.id}/labels`, { name: 'Outside' })
  ])
  const token = await post('/api/v1/users/api-tokens', { workspaceId: workspace.id, label: 'MCP test token' })
  const expired = await post('/api/v1/users/api-tokens', {
    workspaceId: workspace.id,
    expiredAt: new Date(Date.now() - 60_000).toISOString()
  })
  assert.equal((await mcpRequest({ cookie })).status, 401)
  assert.equal((await mcpRequest({ 'x-api-key': expired.token })).status, 401)
  assert.equal((await mcpRequest({ 'x-api-key': token.token, origin: 'https://other.example' })).status, 403)

  const client = await connect({ authorization: `Bearer ${token.token}` })
  const alternate = await connect({ 'x-api-key': token.token }, false)
  const db = new DatabaseSync(process.env.LANCITY_TEST_D1, { timeout: 5_000 })

  const execute = async (name, args = {}, from = client) => {
    const result = await from.callTool({ name, arguments: args })
    assert.ok(!result.isError, `${name}: ${JSON.stringify(result)}`)
    return toolPayload(result)
  }
  const rejects = async (name, args, code) => {
    const result = await client.callTool({ name, arguments: args })
    assert.equal(result.isError, true, `${name}: ${JSON.stringify(result)}`)
    if (code) assert.equal(toolPayload(result).error.code, code)
  }

  try {
    assert.equal(client.initializeResult.protocolVersion, '2026-07-28')
    assert.equal(alternate.initializeResult.protocolVersion, '2025-11-25')
    const { tools } = await client.listTools()
    assert.deepEqual(tools.map(tool => tool.name).sort(), [
      'add_issue_comment',
      'add_issue_relation',
      'create_issue',
      'get_issue',
      'list_issue_labels',
      'list_issue_relations',
      'list_issue_states',
      'list_projects',
      'list_sub_issues',
      'remove_issue_relation',
      'search_issues',
      'update_issue'
    ])
    const projects = (await execute('list_projects', {}, alternate)).items
    assert.deepEqual(
      projects.map(item => item.id),
      [project.id]
    )
    await rejects('list_issue_states', { projectId: outsideProject.id })

    const { items: states } = await execute('list_issue_states', { projectId: project.id })
    const done = states.find(state => state.name === 'Done')
    const backlog = states.find(state => state.name === 'Backlog')
    assert.ok(done && backlog)
    const labels = (await execute('list_issue_labels', { projectId: project.id })).items
    assert.deepEqual(new Set(labels.map(item => item.id)), new Set([bug.id, reviewed.id, preserve.id]))

    const input = {
      requestId: randomUUID(),
      projectId: project.id,
      name: 'Findable MCP ticket COVID-19',
      descriptionMarkdown: '## Details\n\nFirst **draft**',
      labelIds: [bug.id, preserve.id],
      stateId: backlog.id
    }
    const [created, replay] = await Promise.all([
      execute('create_issue', input),
      execute('create_issue', input, alternate)
    ])
    assert.equal(replay.id, created.id)
    assert.match(created.key, /^MCP-\d+$/)
    assert.equal(created.url, new URL(`/${slug}/browse/${created.key}`, base).href)
    assert.equal(db.prepare('SELECT count(*) AS n FROM issues WHERE project_id = ?').get(project.id).n, 1)
    await rejects('create_issue', { ...input, name: 'Different payload' }, 'MCP_REQUEST_ID_CONFLICT')
    await rejects('create_issue', {
      ...input,
      requestId: randomUUID(),
      projectId: outsideProject.id,
      labelIds: [],
      stateId: undefined
    })

    const found = (await execute('search_issues', { projectId: project.id, query: created.key })).items
    assert.ok(found.some(item => item.id === created.id))
    const keywordMatches = (await execute('search_issues', { query: 'Findable' })).items
    assert.deepEqual(
      keywordMatches.map(item => item.id),
      [created.id]
    )
    const titleMatches = (await execute('search_issues', { query: input.name })).items
    assert.deepEqual(
      titleMatches.map(item => item.id),
      [created.id]
    )
    const first = await execute('get_issue', { issueKey: created.key })
    assert.match(first.descriptionMarkdown, /draft/)
    assert.equal(first.stateId, backlog.id)

    await rejects('update_issue', { issueKey: created.key, addLabelIds: [outsideLabel.id] })
    const updated = await execute('update_issue', {
      issueKey: created.key,
      descriptionMarkdown: 'Second **draft**',
      stateId: done.id,
      addLabelIds: [reviewed.id],
      removeLabelIds: [bug.id],
      expectedUpdatedAt: first.updatedAt
    })
    assert.equal(updated.stateId, done.id)
    await rejects(
      'update_issue',
      { issueKey: created.key, name: 'Stale update', expectedUpdatedAt: first.updatedAt },
      'ISSUE_CONFLICT'
    )

    const note = { issueKey: created.key, requestId: randomUUID(), bodyMarkdown: 'Checked **all** cases.' }
    const [comment, repeated] = await Promise.all([
      execute('add_issue_comment', note),
      execute('add_issue_comment', note, alternate)
    ])
    assert.equal(repeated.id, comment.id)
    await rejects('add_issue_comment', { ...note, bodyMarkdown: 'Different comment' }, 'MCP_REQUEST_ID_CONFLICT')

    const detail = await execute('get_issue', { projectId: project.id, issueId: created.id })
    assert.equal(detail.name, input.name)
    assert.match(detail.descriptionMarkdown, /Second.*draft/)
    assert.deepEqual(new Set(detail.labelIds), new Set([reviewed.id, preserve.id]))
    assert.equal(detail.comments.length, 1)
    assert.equal(detail.comments[0].id, comment.id)
    assert.match(detail.comments[0].bodyMarkdown, /Checked.*all.*cases/)

    const childInput = { projectId: project.id, requestId: randomUUID(), name: 'Child', parentIssueKey: created.key }
    const [child, childRetry] = await Promise.all([
      execute('create_issue', childInput),
      execute('create_issue', childInput, alternate)
    ])
    assert.equal(child.id, childRetry.id)
    assert.equal((await execute('get_issue', { issueKey: child.key })).parentId, created.id)
    assert.equal((await execute('get_issue', { issueKey: child.key })).parentKey, created.key)
    assert.ok((await execute('list_sub_issues', { issueKey: created.key })).items.some(item => item.id === child.id))
    await rejects('update_issue', { issueKey: created.key, parentIssueKey: child.key }, 'INVALID_PARENT')
    await execute('update_issue', { issueKey: child.key, parentIssueKey: null })
    assert.equal((await execute('get_issue', { issueKey: child.key })).parentId, null)
    await execute('update_issue', { issueKey: child.key, parentIssueKey: created.key })
    const relation = { issueKey: created.key, relatedIssueKey: child.key, relationType: 'blocking' }
    await execute('add_issue_relation', relation)
    await execute('add_issue_relation', relation)
    assert.ok(
      (await execute('list_issue_relations', { issueKey: created.key })).relations.blocking.some(
        row => row.id === child.id && row.key === child.key
      )
    )
    assert.ok(
      (await execute('list_issue_relations', { issueKey: child.key })).relations.blocked_by.some(
        row => row.id === created.id
      )
    )
    await rejects('add_issue_relation', { ...relation, relationType: 'duplicate' }, 'RELATION_CONFLICT')
    await rejects('add_issue_relation', { ...relation, relatedIssueKey: 'OUT-1' })
    await execute('remove_issue_relation', { issueKey: created.key, relatedIssueKey: child.key })
    assert.deepEqual((await execute('list_issue_relations', { issueKey: created.key })).relations.blocking, [])
    const otherProject = await post(`/api/v1/workspaces/${slug}/projects`, {
      name: 'Other project',
      identifier: 'OTHER'
    })
    const otherIssue = await execute('create_issue', {
      projectId: otherProject.id,
      requestId: randomUUID(),
      name: 'Related'
    })
    await rejects(
      'create_issue',
      { projectId: project.id, requestId: randomUUID(), name: 'Wrong parent', parentIssueKey: otherIssue.key },
      'INVALID_PARENT'
    )
    await execute('add_issue_relation', {
      issueKey: created.key,
      relatedIssueKey: otherIssue.key,
      relationType: 'relates_to'
    })
    assert.ok(
      (await execute('list_issue_relations', { issueKey: created.key })).relations.relates_to.some(
        row => row.key === otherIssue.key
      )
    )

    const issueRow = db
      .prepare('SELECT state_id, description_html, updated_by_id FROM issues WHERE id = ?')
      .get(created.id)
    assert.equal(issueRow.state_id, done.id)
    assert.match(issueRow.description_html, /<strong>draft<\/strong>/)
    assert.equal(issueRow.updated_by_id, Number(user.id))
    const persistedComments = db
      .prepare('SELECT actor_id, comment_html FROM issue_comments WHERE issue_id = ?')
      .all(created.id)
    assert.equal(persistedComments.length, 1)
    assert.equal(persistedComments[0].actor_id, Number(user.id))
    assert.match(persistedComments[0].comment_html, /<strong>all<\/strong>/)

    db.prepare('UPDATE project_members SET is_active = 0 WHERE project_id = ? AND member_id = ?').run(
      project.id,
      Number(user.id)
    )
    assert.deepEqual((await execute('search_issues', { query: 'Findable' })).items, [])
    await rejects('get_issue', { issueKey: created.key })
    await rejects('list_sub_issues', { issueKey: created.key })
    await rejects('list_issue_relations', { issueKey: created.key })
    await rejects('add_issue_relation', relation)
    await rejects('create_issue', input)
    await rejects('add_issue_comment', note)

    await api(`/api/v1/users/api-tokens/${token.id}`, { cookie, method: 'DELETE', status: 204 })
    assert.equal((await mcpRequest({ authorization: `Bearer ${token.token}` })).status, 401)
  } finally {
    db.close()
    await Promise.all([client.close(), alternate.close()])
  }
})
