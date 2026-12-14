import { strFromU8, unzipSync } from 'fflate'

// Text out of Word (.docx) and Excel (.xlsx) files for the model, read from their XML parts. Only what a reply needs:
// the text of paragraphs and table cells, and the cell values of each sheet as CSV. Formatting, images and formulas
// (their results are kept) are left out. Old binary .doc and .xls files are not read.

/** Rows read per sheet; a larger sheet is cut with a note. */
const SHEET_ROWS = 2000

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const decode = (text: string) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, code: string) =>
    code[0] === '#'
      ? String.fromCodePoint(code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1)))
      : ENTITIES[code.toLowerCase()]
  )

function unzip(bytes: Uint8Array, wanted: (name: string) => boolean) {
  try {
    return unzipSync(bytes, { filter: file => wanted(file.name) })
  } catch {
    throw new Error('The file is not a valid Office document')
  }
}

/** The text of a .docx: one line per paragraph, the cells of a table row joined with " | ". */
export function docxText(bytes: Uint8Array) {
  const xml = unzip(bytes, name => name === 'word/document.xml')['word/document.xml']
  if (!xml) throw new Error('The file is not a valid Word document')
  const tokens = strFromU8(xml).match(
    /<w:t(?:\s[^>]*)?>[^<]*<\/w:t>|<w:tab\/>|<w:br\b[^>]*\/>|<w:tc\b[^>]*>|<\/w:tc>|<\/w:tr>|<\/w:p>/g
  )
  let text = ''
  let inCell = 0
  for (const token of tokens ?? []) {
    if (token.startsWith('<w:t>') || token.startsWith('<w:t ')) text += decode(token.slice(token.indexOf('>') + 1, -6))
    else if (token === '<w:tab/>') text += '\t'
    else if (token.startsWith('<w:br')) text += '\n'
    else if (token.startsWith('<w:tc')) inCell++
    else if (token === '</w:tc>') {
      inCell = Math.max(0, inCell - 1)
      text = `${text.trimEnd()} | `
    } else if (token === '</w:tr>') text = `${text.replace(/ \| $/, '')}\n`
    // A paragraph inside a table cell stays on the row's line.
    else text += inCell ? ' ' : '\n'
  }
  return text
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** The column index of a cell reference such as "C7" (A = 0). */
const columnOf = (ref: string) =>
  [...(ref.match(/^[A-Z]+/)?.[0] ?? 'A')].reduce((total, char) => total * 26 + char.charCodeAt(0) - 64, 0) - 1

const csvCell = (value: string) => (/[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value)

/** Every sheet of an .xlsx as CSV under its name, shared strings and cached formula results filled in. */
export function xlsxText(bytes: Uint8Array) {
  const files = unzip(bytes, name => (name.startsWith('xl/') && name.endsWith('.xml')) || name.endsWith('.rels'))
  const text = (name: string) => (files[name] ? strFromU8(files[name]) : '')
  const workbook = text('xl/workbook.xml')
  if (!workbook) throw new Error('The file is not a valid Excel workbook')
  const shared = [...text('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(match =>
    decode([...match[1].matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map(part => part[1]).join(''))
  )
  const targets = new Map(
    [...text('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b[^>]*>/g)].map(match => [
      /Id="([^"]+)"/.exec(match[0])?.[1],
      /Target="([^"]+)"/.exec(match[0])?.[1]
    ])
  )
  const sheets = [...workbook.matchAll(/<sheet\b[^>]*>/g)].map(match => ({
    name: decode(/name="([^"]*)"/.exec(match[0])?.[1] ?? 'Sheet'),
    target: targets.get(/r:id="([^"]+)"/.exec(match[0])?.[1])
  }))
  return sheets
    .map(sheet => {
      const path = sheet.target ? `xl/${sheet.target.replace(/^\/?xl\//, '')}` : ''
      const rows = [...text(path).matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)]
      const lines = rows.slice(0, SHEET_ROWS).map(row => {
        const cells: string[] = []
        for (const cell of row[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
          const attributes = cell[1]
          const body = cell[2] ?? ''
          const type = /\bt="([^"]+)"/.exec(attributes)?.[1]
          const raw = /<v>([^<]*)<\/v>/.exec(body)?.[1] ?? ''
          const value =
            type === 's'
              ? (shared[Number(raw)] ?? '')
              : type === 'inlineStr'
                ? decode([...body.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map(part => part[1]).join(''))
                : type === 'b'
                  ? raw === '1'
                    ? 'TRUE'
                    : 'FALSE'
                  : decode(raw)
          const ref = /\br="([A-Z]+)\d+"/.exec(attributes)?.[1]
          cells[ref ? columnOf(ref) : cells.length] = value
        }
        return Array.from(cells, value => csvCell(value ?? '')).join(',')
      })
      const cut = rows.length > SHEET_ROWS ? `\n…[${rows.length - SHEET_ROWS} more rows cut]` : ''
      return `Sheet ${sheet.name}:\n${lines.join('\n')}${cut}`
    })
    .join('\n\n')
}
