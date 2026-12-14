import type { AiDocumentKind } from '@/types/ai/schema'

// HTML pages and React components of a chat run in an `<iframe sandbox="allow-scripts" srcdoc>`: without
// `allow-same-origin` the frame has an opaque origin, so it cannot read Lancity's cookies, storage or API, nor reach
// the page around it. Its Content Security Policy also blocks every network request except scripts, styles and fonts
// from a few public CDNs, so what the model wrote cannot send chat data anywhere.

/** CDNs a document may load scripts, styles and fonts from. */
export const SANDBOX_CDNS = [
  'https://esm.sh',
  'https://cdn.jsdelivr.net',
  'https://unpkg.com',
  'https://cdnjs.cloudflare.com'
]

const REACT_VERSION = '19.3.1'
const SUCRASE_URL = 'https://esm.sh/sucrase@3.35.1?bundle'
const TAILWIND_URL = 'https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4.3.5/dist/index.global.js'

/**
 * What the frame posts to the page: `{ source: SANDBOX_MESSAGE, error }` when the document fails, and
 * `{ source: SANDBOX_MESSAGE, open }` when a link to a site is clicked.
 */
export const SANDBOX_MESSAGE = 'lancity-document'

const cdns = SANDBOX_CDNS.join(' ')
export const SANDBOX_CSP = [
  "default-src 'none'",
  `script-src 'unsafe-inline' 'unsafe-eval' blob: ${cdns}`,
  `style-src 'unsafe-inline' ${cdns} https://fonts.googleapis.com`,
  `font-src data: ${cdns} https://fonts.gstatic.com`,
  'img-src data: blob:',
  'media-src data: blob:',
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'"
].join('; ')

/** JSON safe inside a `<script>` element: no `</script>` or `<!--` can end it early. */
const scriptJson = (value: unknown) =>
  JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')

/**
 * The frame's own script, before the document: it reports uncaught errors to the page and shows them, and handles
 * links. A srcdoc frame resolves links against the Lancity page around it, so `#section` would load Lancity in the
 * frame: in-page links jump within the document instead, links to sites ask the page to open them in a new tab
 * (`{ source, open }`), and other relative links do nothing. A document that handles a click itself is left alone.
 */
const FRAME_SCRIPT = `<script>
(() => {
  const post = message => parent.postMessage({ source: ${scriptJson(SANDBOX_MESSAGE)}, ...message }, '*')
  const report = message => {
    post({ error: String(message).slice(0, 2000) })
    const box = document.createElement('pre')
    box.style.cssText = 'margin:0;padding:12px;color:#b91c1c;background:#fef2f2;font:12px/1.5 ui-monospace,monospace;white-space:pre-wrap'
    box.textContent = String(message)
    ;(document.body || document.documentElement).prepend(box)
  }
  window.__lancityReport = report
  addEventListener('error', event => report(event.error?.stack || event.message))
  addEventListener('unhandledrejection', event => report(event.reason?.stack || event.reason))
  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0) return
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null
    if (!link) return
    const href = link.getAttribute('href').trim()
    if (/^javascript:/i.test(href)) return
    event.preventDefault()
    if (href.startsWith('#')) {
      const id = decodeURIComponent(href.slice(1))
      const target = id ? document.getElementById(id) || document.getElementsByName(id)[0] : null
      // The hash changes as in a page of its own (for :target and hash routers); the same hash scrolls again.
      if (location.hash === href || !id) (target || document.documentElement).scrollIntoView({ behavior: 'smooth' })
      if (id && location.hash !== href) location.hash = href
      if (!id) scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    if (/^(https?|mailto|tel):/i.test(href)) post({ open: href })
  })
})()
</script>`

const head = (extra = '') =>
  `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${SANDBOX_CSP}"><meta name="viewport" content="width=device-width, initial-scale=1">${FRAME_SCRIPT}${extra}`

/** Bare imports go to esm.sh, with React left to the frame's import map so every library shares one copy. */
const REWRITE_IMPORTS = String.raw`code.replace(/(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(["'])([^"'./][^"']*)\2/g, (match, before, quote, name) =>
    /^[a-z][a-z0-9+.-]*:/i.test(name) || /^react(-dom)?(\/|$)/.test(name)
      ? match
      : before + quote + 'https://esm.sh/' + name + (name.includes('?') ? '&' : '?') + 'external=react,react-dom' + quote)`

/** The `srcdoc` that runs a document of kind html or react. */
export function sandboxDocument(kind: Extract<AiDocumentKind, 'html' | 'react'>, content: string) {
  // The CSP comes first, so nothing in the document runs before it; a doctype of the document's own is dropped
  // (the frame has one already).
  if (kind === 'html') return head() + content.replace(/^\s*<!doctype[^>]*>/i, '')
  const react = `https://esm.sh/react@${REACT_VERSION}`
  const importMap = {
    imports: {
      react,
      'react/': `${react}/`,
      'react-dom': `https://esm.sh/react-dom@${REACT_VERSION}?external=react`,
      'react-dom/client': `https://esm.sh/react-dom@${REACT_VERSION}/client?external=react`,
      'react-dom/': `https://esm.sh/react-dom@${REACT_VERSION}/`
    }
  }
  return `${head(`<script src="${TAILWIND_URL}"></script><script type="importmap">${scriptJson(importMap)}</script>`)}</head><body><div id="root"></div>
<script type="application/json" id="document-source">${scriptJson(content)}</script>
<script type="module">
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { transform } from '${SUCRASE_URL}'
try {
  const source = JSON.parse(document.getElementById('document-source').textContent)
  let { code } = transform(source, {
    transforms: ['jsx', 'typescript'],
    jsxRuntime: 'automatic',
    production: true,
    filePath: 'document.tsx'
  })
  code = ${REWRITE_IMPORTS}
  const module = await import(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })))
  const Component = module.default ?? Object.values(module).find(value => typeof value === 'function')
  if (typeof Component !== 'function') throw new Error('The document has no component to show: export one as default.')
  createRoot(document.getElementById('root'), {
    onUncaughtError: error => window.__lancityReport(error?.stack || error)
  }).render(createElement(Component))
} catch (error) {
  window.__lancityReport(error?.stack || error)
}
</script></body></html>`
}
