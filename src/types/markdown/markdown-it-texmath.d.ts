/** `markdown-it-texmath` ships no types; Lancity passes it KaTeX as `engine` (see `components/ai/markdown.tsx`). */
declare module 'markdown-it-texmath' {
  import type { PluginWithOptions } from 'markdown-it'
  const texmath: PluginWithOptions<{
    engine: unknown
    delimiters?: string | string[]
    outerSpace?: boolean
    katexOptions?: Record<string, unknown>
  }>
  export default texmath
}
