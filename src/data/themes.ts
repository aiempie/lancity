/**
 * Color themes. Each name is a class on <html> with a matching block in `globals.css`.
 * `tone` says whether the theme is light or dark, for libraries that only know those two.
 */
export const THEMES = [
  { name: 'light', tone: 'light' },
  { name: 'dark', tone: 'dark' },
  { name: 'dracula', tone: 'dark' },
  { name: 'one-dark-pro', tone: 'dark' },
  { name: 'atom-one-light', tone: 'light' },
  { name: 'notebook', tone: 'light' },
  { name: 'notebook-dark', tone: 'dark' }
] as const

export type ThemeName = (typeof THEMES)[number]['name']

export const THEME_NAMES: string[] = THEMES.map(theme => theme.name)

/** `light`, `dark` or `system` for a stored theme name. */
export function themeTone(theme: string | undefined): 'light' | 'dark' | 'system' {
  return THEMES.find(item => item.name === theme)?.tone ?? 'system'
}
