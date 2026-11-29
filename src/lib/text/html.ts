const escape = (line: string) =>
  line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Plain text to editor HTML: blank lines split paragraphs, single line breaks become `<br>`. */
export function textToHtml(text: string) {
  const trimmed = text.trim()
  if (!trimmed) return '<p></p>'
  return trimmed
    .split(/\n{2,}/)
    .map(block => `<p>${block.split('\n').map(escape).join('<br>')}</p>`)
    .join('')
}

/** Editor HTML to plain text for a textarea; formatting other than paragraphs and line breaks is dropped. */
export function htmlToText(html: string) {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|h[1-6]|li|blockquote|pre)>/gi, '\n\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
