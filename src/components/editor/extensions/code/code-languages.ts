/**
 * Languages offered by the code block. `value` is the highlight.js grammar name stored in the node's `language`
 * attribute and must be one that `lowlight-languages.ts` registers. `plaintext` means no highlighting.
 */
export const PLAIN_TEXT_LANGUAGE = 'plaintext'

export const CODE_LANGUAGES: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'typescript', label: 'TypeScript' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'json', label: 'JSON' },
  { value: 'yaml', label: 'YAML' },
  { value: 'markdown', label: 'Markdown' },
  { value: 'xml', label: 'HTML / XML' },
  { value: 'css', label: 'CSS' },
  { value: 'scss', label: 'SCSS' },
  { value: 'less', label: 'Less' },
  { value: 'bash', label: 'Bash' },
  { value: 'shell', label: 'Shell' },
  { value: 'sql', label: 'SQL' },
  { value: 'python', label: 'Python' },
  { value: 'java', label: 'Java' },
  { value: 'kotlin', label: 'Kotlin' },
  { value: 'swift', label: 'Swift' },
  { value: 'objectivec', label: 'Objective-C' },
  { value: 'c', label: 'C' },
  { value: 'cpp', label: 'C++' },
  { value: 'csharp', label: 'C#' },
  { value: 'vbnet', label: 'VB.NET' },
  { value: 'go', label: 'Go' },
  { value: 'rust', label: 'Rust' },
  { value: 'php', label: 'PHP' },
  { value: 'ruby', label: 'Ruby' },
  { value: 'perl', label: 'Perl' },
  { value: 'lua', label: 'Lua' },
  { value: 'r', label: 'R' },
  { value: 'graphql', label: 'GraphQL' },
  { value: 'diff', label: 'Diff' },
  { value: 'ini', label: 'INI / TOML' },
  { value: 'makefile', label: 'Makefile' },
  { value: 'arduino', label: 'Arduino' },
  { value: 'wasm', label: 'WebAssembly' }
]

/** Names that markdown fences (```ts) and pasted HTML put in `language`, mapped to the grammar they mean. */
const ALIASES: Record<string, string> = {
  ts: 'typescript',
  tsx: 'typescript',
  js: 'javascript',
  jsx: 'javascript',
  py: 'python',
  sh: 'bash',
  zsh: 'bash',
  yml: 'yaml',
  html: 'xml',
  md: 'markdown',
  cs: 'csharp',
  rs: 'rust',
  rb: 'ruby',
  golang: 'go',
  'c++': 'cpp',
  toml: 'ini'
}

/** Grammar name for a stored `language`; null and unknown values count as plain text. */
export function resolveCodeLanguage(language: string | null | undefined): string {
  if (!language) return PLAIN_TEXT_LANGUAGE
  const name = language.toLowerCase()
  const resolved = ALIASES[name] ?? name
  return CODE_LANGUAGES.some(item => item.value === resolved) ? resolved : PLAIN_TEXT_LANGUAGE
}
