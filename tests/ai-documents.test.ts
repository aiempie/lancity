import assert from 'node:assert/strict'
import { test } from 'vitest'
import {
  applyDocumentEdits,
  codeFence,
  documentFileName,
  documentVersions,
  documentView,
  latestDocuments
} from '../src/lib/ai/documents'
import { SANDBOX_CSP, sandboxDocument } from '../src/lib/ai/sandbox'
import { documentsPrompt, documentTools, withoutDocumentText } from '../src/server/ai/documents'
import type { AiChatMessage, AiDocumentVersion } from '../src/types/ai/schema'

const version = (documentId: string, number: number, content: string, extra: Partial<AiDocumentVersion> = {}) =>
  ({
    documentId,
    version: number,
    title: `Doc ${documentId}`,
    kind: 'markdown',
    content,
    ...extra
  }) as AiDocumentVersion

const call = (tool: 'create_document' | 'update_document', toolCallId: string, input: object, output?: object) => ({
  type: `tool-${tool}`,
  toolCallId,
  state: output ? 'output-available' : 'input-streaming',
  input,
  ...(output && { output })
})

const reply = (id: string, ...parts: object[]) => ({ id, role: 'assistant', parts }) as unknown as AiChatMessage
const user = (id: string, text: string) => ({ id, role: 'user', parts: [{ type: 'text', text }] }) as AiChatMessage

const branch = [
  user('u1', 'Viết kế hoạch'),
  reply(
    'a1',
    call('create_document', 'c1', { title: 'Doc a', kind: 'markdown', content: 'one' }, version('a', 1, 'one'))
  ),
  user('u2', 'Thêm trang'),
  reply(
    'a2',
    call(
      'create_document',
      'c2',
      { title: 'Doc b', kind: 'html', content: '<p>b</p>' },
      version('b', 1, '<p>b</p>', { kind: 'html' })
    ),
    call('update_document', 'c3', { documentId: 'a', content: 'two' }, version('a', 2, 'two')),
    call('update_document', 'c4', { documentId: 'a', edits: [{ find: 'x', replace: 'y' }] }, { error: 'not found' })
  )
]

test('edits replace passages that appear exactly once, and stop at the first that does not fit', () => {
  assert.deepEqual(
    applyDocumentEdits('a b c', [
      { find: 'b', replace: 'B' },
      { find: 'c', replace: 'C' }
    ]),
    {
      ok: true,
      content: 'a B C'
    }
  )
  // A later edit sees the text as the earlier ones left it.
  assert.deepEqual(
    applyDocumentEdits('a', [
      { find: 'a', replace: 'ab' },
      { find: 'ab', replace: 'x' }
    ]),
    {
      ok: true,
      content: 'x'
    }
  )
  const missing = applyDocumentEdits('a b', [{ find: 'z', replace: '' }])
  assert.equal(missing.ok, false)
  assert.match(!missing.ok ? missing.error : '', /Edit 1: .*not in the document/)
  const twice = applyDocumentEdits('a a', [{ find: 'a', replace: 'c' }])
  assert.match(!twice.ok ? twice.error : '', /more than once/)
})

test('versions come from the document calls on the branch; failed calls are not versions', () => {
  const versions = documentVersions(branch)
  assert.deepEqual([...versions.keys()], ['a', 'b'])
  assert.deepEqual(
    versions.get('a')!.map(item => item.content),
    ['one', 'two']
  )
  // The most recently changed first: a changed after b was made.
  assert.deepEqual(
    latestDocuments(branch).map(item => `${item.documentId}${item.version}`),
    ['a2', 'b1']
  )
})

test('the panel view follows a call, a version, or the text still being written', () => {
  assert.equal(documentView(branch, { documentId: 'a' })?.content, 'two')
  assert.deepEqual(documentView(branch, { documentId: 'a', version: 1 })?.versions, [1, 2])
  assert.equal(documentView(branch, { toolCallId: 'c1' })?.content, 'one')
  // A failed update shows the document as it is.
  assert.equal(documentView(branch, { toolCallId: 'c4' })?.version, 2)
  assert.equal(documentView(branch, { documentId: 'zz' }), null)
  const writing = [...branch, reply('a3', call('update_document', 'c5', { documentId: 'b', content: '<p>new' }))]
  assert.deepEqual(
    (({ content, writing, version }) => ({ content, writing, version }))(documentView(writing, { toolCallId: 'c5' })!),
    { content: '<p>new', writing: true, version: 1 }
  )
  const creating = [reply('a4', call('create_document', 'c6', { title: 'Mới', content: '# Ti' }))]
  assert.equal(documentView(creating, { toolCallId: 'c6' })?.content, '# Ti')
  assert.equal(documentView(creating, { toolCallId: 'c6' })?.documentId, null)
})

test('file names come from the title and kind', () => {
  assert.equal(documentFileName({ title: 'Kế hoạch Quý 3 / Đội A', kind: 'markdown' }), 'ke-hoach-quy-3-doi-a.md')
  assert.equal(documentFileName({ title: 'API', kind: 'code', language: 'Python' }), 'api.py')
  assert.equal(documentFileName({ title: 'x', kind: 'code', language: 'cobol' }), 'x.txt')
  assert.equal(documentFileName({ title: '!!!', kind: 'react' }), 'document.jsx')
})

test('a code fence is longer than any backtick run in the code', () => {
  assert.equal(codeFence('a', 'ts'), '```ts\na\n```')
  assert.equal(codeFence('x ```` y'), '`````\nx ```` y\n`````')
})

test('the sandbox puts its policy before anything of the document and keeps the source out of the markup', () => {
  const html = sandboxDocument('html', '<!DOCTYPE html><script>fetch("https://evil.test")</script>')
  assert.ok(
    html.startsWith('<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy"')
  )
  assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('fetch('))
  assert.equal(html.match(/<!doctype/gi)?.length, 1)
  assert.match(SANDBOX_CSP, /connect-src 'none'/)
  // Links are handled by the frame's own script, which runs before the document.
  assert.ok(html.indexOf("closest('a[href]')") < html.indexOf('fetch('))
  assert.match(SANDBOX_CSP, /img-src data: blob:(;|$)/)
  const react = sandboxDocument('react', 'export default () => <p>{"</script><script>alert(1)</script>"}</p>')
  // The component's text is JSON in one script element: no `</script>` of its own can close it.
  assert.equal(react.split('</script><script>alert').length, 1)
  assert.match(react, /\\u003c\/script>/)
})

test('document tools make versions that later calls of the same reply build on', async () => {
  const tools = documentTools(branch)
  const options = { toolCallId: 't', messages: [] } as never
  const created = (await tools.create_document.execute!(
    { title: 'Ghi chú', kind: 'markdown', content: 'xin chào bạn' },
    options
  )) as AiDocumentVersion
  assert.equal(created.version, 1)
  assert.match(created.documentId, /^doc/)
  const updated = (await tools.update_document.execute!(
    { documentId: created.documentId, edits: [{ find: 'bạn', replace: 'cả nhà' }] },
    options
  )) as AiDocumentVersion
  assert.deepEqual([updated.version, updated.content, updated.title], [2, 'xin chào cả nhà', 'Ghi chú'])
  const onBranch = (await tools.update_document.execute!(
    { documentId: 'a', content: 'three' },
    options
  )) as AiDocumentVersion
  assert.equal(onBranch.version, 3)
  const failed = (await tools.update_document.execute!(
    { documentId: 'a', edits: [{ find: 'nope', replace: '' }] },
    options
  )) as { error: string }
  assert.match(failed.error, /Nothing was changed/)
  assert.match(
    ((await tools.update_document.execute!({ documentId: 'q', content: '' }, options)) as { error: string }).error,
    /No document/
  )
  // The model gets the id and version back, not the text.
  const output = await tools.create_document.toModelOutput!({ toolCallId: 't', input: {}, output: created } as never)
  assert.deepEqual(output, {
    type: 'json',
    value: { documentId: created.documentId, version: 1, title: 'Ghi chú', saved: true }
  })
})

test('the history leaves out document text; the system prompt has the current versions', () => {
  const stripped = withoutDocumentText(branch[3]).parts as { input: { content?: string; edits?: unknown } }[]
  assert.equal(stripped[0].input.content, 'The current version is in the system prompt.')
  assert.deepEqual(stripped[2].input.edits, [{ find: '…', replace: 'The current version is in the system prompt.' }])
  assert.equal(withoutDocumentText(branch[0]), branch[0])
  const prompt = documentsPrompt(branch)
  assert.ok(prompt.indexOf('<document id="a"') < prompt.indexOf('<document id="b"'))
  assert.match(prompt, /<document id="a" title="Doc a" kind="markdown" version="2">\ntwo\n<\/document>/)
  assert.equal(documentsPrompt([user('u', 'hi')]), '')
})
