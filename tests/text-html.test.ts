import { describe, expect, test } from 'vitest'
import { htmlToText, textToHtml } from '@/lib/text/html'

describe('text and HTML', () => {
  test('escapes text and keeps paragraphs and line breaks', () => {
    expect(textToHtml('a <b>\nc\n\nd & e')).toBe('<p>a &lt;b&gt;<br>c</p><p>d &amp; e</p>')
    expect(textToHtml('  ')).toBe('<p></p>')
  })
  test('reads paragraphs back as text', () => {
    expect(htmlToText('<p>a &lt;b&gt;<br>c</p><p>d &amp; <strong>e</strong></p>')).toBe('a <b>\nc\n\nd & e')
    expect(htmlToText(textToHtml('one\n\ntwo\nthree'))).toBe('one\n\ntwo\nthree')
  })
})
