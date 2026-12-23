'use client'

import type { HLJSApi } from 'highlight.js'
import MarkdownIt, { type PluginWithOptions } from 'markdown-it'
import { useTranslations } from 'next-intl'
import { memo, useEffect, useMemo, useState, type MouseEvent } from 'react'
import { cn } from '@/lib/utils'

// Code highlighting (highlight.js, about 400 kB of grammars, shared with the editor) and math (KaTeX) load in their
// own chunks the first time an answer needs them; until then code shows plain and formulas as their source. KaTeX's
// stylesheet is in `globals.css` (CSS cannot be imported from a client component here); its fonts load only when a
// formula shows.
let hljs: HLJSApi | null = null
let hljsLoading: Promise<void> | undefined
type MathPlugin = { plugin: PluginWithOptions<unknown>; katex: unknown }
let math: MathPlugin | null = null
let mathLoading: Promise<void> | undefined

const loadHighlighting = () =>
  (hljsLoading ??= import('highlight.js/lib/common').then(module => {
    hljs = module.default
  }))
const loadMath = () =>
  (mathLoading ??= Promise.all([import('katex'), import('markdown-it-texmath')]).then(([katex, texmath]) => {
    math = { plugin: texmath.default as PluginWithOptions<unknown>, katex: katex.default }
  }))

/** Code fences, and `$…$`, `$$…$$`, `\(…\)` or `\[…\]` math, in an answer. */
const hasCode = (text: string) => text.includes('```') || text.includes('~~~')
const hasMath = (text: string) => /\$[^\s$][^$]*\$|\\\(|\\\[/.test(text)

const COPY_ICON =
  '<svg aria-hidden="true" viewBox="0 0 256 256" width="14" height="14" fill="currentColor"><path d="M216,32H88a8,8,0,0,0-8,8V80H40a8,8,0,0,0-8,8V216a8,8,0,0,0,8,8H168a8,8,0,0,0,8-8V176h40a8,8,0,0,0,8-8V40A8,8,0,0,0,216,32ZM160,208H48V96H160Zm48-48H176V88a8,8,0,0,0-8-8H96V48H208Z"/></svg>'

type RenderEnv = { copyLabel: string }

/** A markdown-it renderer: raw HTML off (model output cannot add tags), links in a new tab, code with a copy button. */
function createMarkdown(withMath: MathPlugin | null) {
  const markdown = new MarkdownIt({ html: false, linkify: true, breaks: true })
  const renderLink = markdown.renderer.rules.link_open
  markdown.renderer.rules.link_open = (tokens, index, options, env, self) => {
    tokens[index].attrSet('target', '_blank')
    tokens[index].attrSet('rel', 'noopener noreferrer nofollow')
    return renderLink ? renderLink(tokens, index, options, env, self) : self.renderToken(tokens, index, options)
  }
  markdown.renderer.rules.fence = (tokens, index, _options, env: RenderEnv) => {
    const token = tokens[index]
    const language = token.info.trim().split(/\s+/)[0].toLowerCase()
    const known = Boolean(hljs && language && hljs.getLanguage(language))
    const code = known
      ? hljs!.highlight(token.content, { language, ignoreIllegals: true }).value
      : markdown.utils.escapeHtml(token.content)
    const label = markdown.utils.escapeHtml(env.copyLabel)
    return `<div class="ai-code"><div class="ai-code-header"><span>${markdown.utils.escapeHtml(language || 'text')}</span><button type="button" data-copy-code aria-label="${label}" title="${label}">${COPY_ICON}</button></div><pre class="scrollbar-sm"><code class="hljs${known ? ` language-${language}` : ''}">${code}</code></pre></div>`
  }
  if (withMath)
    markdown.use(withMath.plugin, {
      engine: withMath.katex,
      delimiters: ['dollars', 'brackets'],
      // `$` needs a space before it and after the closing one, so prices such as "$10 and $25" stay text.
      outerSpace: true,
      katexOptions: { throwOnError: false, trust: false, output: 'htmlAndMathml' }
    })
  return markdown
}

/**
 * Display math opens a block only at the start of one, but models often write `\[` (or `$$`) on the line right after
 * a paragraph: give such delimiters their own block. Code fences are left as they are.
 */
const separateDisplayMath = (text: string) =>
  text
    .split(/(```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$))/)
    .map((piece, index) =>
      index % 2
        ? piece
        : piece.replace(/([^\n])\n(?=[ \t]*(?:\\\[|\$\$))/g, '$1\n\n').replace(/(\\\][ \t]*)\n(?=[^\n])/g, '$1\n\n')
    )
    .join('')

const plain = createMarkdown(null)
let full: MarkdownIt | null = null
const rendererFor = () => (math ? (full ??= createMarkdown(math)) : plain)

/** An AI answer written in Markdown. Re-rendered as the text streams in. */
export const AiMarkdown = memo(function AiMarkdown({ text, className }: { text: string; className?: string }) {
  const t = useTranslations('ai.markdown')
  // Bumped once a lazy part has loaded, to render again with it.
  const [loaded, setLoaded] = useState(0)
  const needsCode = hasCode(text) && !hljs
  const needsMath = hasMath(text) && !math
  useEffect(() => {
    if (!needsCode && !needsMath) return
    let active = true
    // The code renderer reads `hljs` as it renders, so rendering again is enough.
    void Promise.all([needsCode && loadHighlighting(), needsMath && loadMath()]).then(
      () => active && setLoaded(value => value + 1)
    )
    return () => {
      active = false
    }
  }, [needsCode, needsMath])
  const html = useMemo(
    () =>
      rendererFor().render(math ? separateDisplayMath(text) : text, { copyLabel: t('copyCode') } satisfies RenderEnv),
    // `loaded` re-renders with a part that just loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [text, t, loaded]
  )
  // One listener for every copy button in the answer.
  const copy = (event: MouseEvent<HTMLDivElement>) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-copy-code]')
    const code = button?.closest('.ai-code')?.querySelector('code')
    if (!button || !code) return
    void navigator.clipboard.writeText(code.textContent ?? '').then(() => {
      button.dataset.copied = ''
      button.title = t('copied')
      setTimeout(() => {
        delete button.dataset.copied
        button.title = t('copyCode')
      }, 2000)
    })
  }
  return (
    // The answer is HTML from markdown-it; the click only acts on its copy buttons, which are real buttons.
    <div className={cn('ai-markdown text-sm', className)} onClick={copy} dangerouslySetInnerHTML={{ __html: html }} />
  )
})
