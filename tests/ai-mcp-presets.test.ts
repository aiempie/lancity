import assert from 'node:assert/strict'
import { createTranslator } from 'next-intl'
import { test } from 'vitest'
import en from '../src/data/i18n/en.json'
import ja from '../src/data/i18n/ja.json'
import vi from '../src/data/i18n/vi.json'
import { mcpPresets } from '../src/data/mcp-presets'
import { fillTemplate } from '../src/server/ai/mcp'
import { AI_MCP_PRESET_IDS, aiMcpServerFormSchema } from '../src/types/ai/schema'

test('every MCP preset, filled in each language, passes the server form schema', () => {
  for (const messages of [vi, en, ja]) {
    const texts = messages.ai.mcp.presets
    for (const preset of mcpPresets) {
      const parsed = aiMcpServerFormSchema.safeParse({
        name: preset.name,
        description: texts[preset.id],
        transport: preset.transport,
        url: preset.url,
        headers: preset.headers,
        fields: preset.fields.map(({ text, ...field }) => ({
          ...field,
          label: texts.fields[text].label,
          description: texts.fields[text].description
        })),
        isActive: true
      })
      assert.ok(parsed.success, `${preset.id}: ${JSON.stringify(parsed.error?.issues)}`)
    }
  }
})

test('the GitHub preset sends optional headers only when their field has a value', () => {
  const github = mcpPresets.find(preset => preset.id === 'github')!
  const sent = (values: Record<string, string>) =>
    github.headers.map(header => [header.name, fillTemplate(header.value, values)]).filter(([, value]) => value)
  assert.deepEqual(sent({ github_token: 'ghp_x' }), [['Authorization', 'Bearer ghp_x']])
  assert.deepEqual(sent({ github_token: 'ghp_x', toolsets: 'repos,issues', readonly: 'true' }), [
    ['Authorization', 'Bearer ghp_x'],
    ['X-MCP-Toolsets', 'repos,issues'],
    ['X-MCP-Readonly', 'true']
  ])
})

test('every preset id has data, and its messages format in each language', () => {
  assert.deepEqual(
    mcpPresets.map(preset => preset.id),
    [...AI_MCP_PRESET_IDS]
  )
  for (const [locale, messages] of [
    ['vi', vi],
    ['en', en],
    ['ja', ja]
  ] as const) {
    const t = createTranslator({ locale, messages, namespace: 'ai.mcp' })
    for (const preset of mcpPresets) {
      assert.ok(t(`presets.${preset.id}`))
      assert.ok(t('presets.docs', { name: preset.name }).includes(preset.name))
      for (const field of preset.fields) {
        assert.ok(t(`presets.fields.${field.text}.label`))
        assert.ok(t(`presets.fields.${field.text}.description`))
      }
    }
  }
})

test('every header placeholder is a declared field, and optional keys are a whole header value', () => {
  for (const preset of mcpPresets) {
    const keys = preset.fields.map(field => field.key)
    for (const header of preset.headers) {
      for (const [, key] of header.value.matchAll(/\{\{\s*([a-z][a-z0-9_]*)\s*\}\}/g)) {
        assert.ok(keys.includes(key), `${preset.id}: ${key}`)
        const field = preset.fields.find(item => item.key === key)!
        if (!field.required) assert.equal(header.value, `{{${key}}}`, `${preset.id}: ${header.name}`)
      }
    }
  }
})
