import assert from 'node:assert/strict'
import { strToU8, zipSync } from 'fflate'
import { test } from 'vitest'
import { docxText, xlsxText } from '../src/server/ai/office'

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'

test('a Word document gives its paragraphs and table rows as text', () => {
  const document = `<?xml version="1.0"?><w:document ${W}><w:body>
    <w:p><w:pPr><w:tabs><w:tab w:val="left" w:pos="720"/></w:tabs></w:pPr><w:r><w:t>Báo cáo</w:t></w:r><w:r><w:t xml:space="preserve"> tuần &amp; tháng</w:t></w:r></w:p>
    <w:p><w:r><w:t>Mục</w:t><w:tab/><w:t>A</w:t><w:br/><w:t>dòng 2</w:t></w:r></w:p>
    <w:tbl><w:tr><w:tc><w:p><w:r><w:t>Ngày</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Giá</w:t></w:r></w:p></w:tc></w:tr>
    <w:tr><w:tc><w:p><w:r><w:t>5/12</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>138</w:t></w:r></w:p><w:p><w:r><w:t>triệu</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
  </w:body></w:document>`
  const bytes = zipSync({ 'word/document.xml': strToU8(document), '[Content_Types].xml': strToU8('<Types/>') })
  assert.equal(docxText(bytes), 'Báo cáo tuần & tháng\nMục\tA\ndòng 2\nNgày | Giá\n5/12 | 138 triệu')
  assert.throws(() => docxText(strToU8('not a zip')))
})

test('an Excel workbook gives each sheet as CSV with shared strings and values', () => {
  const workbook = `<workbook xmlns:r="r"><sheets><sheet name="Giá &amp; ngày" sheetId="1" r:id="rId1"/><sheet name="Trống" sheetId="2" r:id="rId2"/></sheets></workbook>`
  const rels = `<Relationships><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="worksheet" Target="/xl/worksheets/sheet2.xml"/></Relationships>`
  const shared = `<sst><si><t>Ngày</t></si><si><r><t>Giá</t></r><r><t xml:space="preserve"> bán</t></r></si><si><t>a, "b"</t></si></sst>`
  const sheet1 = `<worksheet><sheetData>
    <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>
    <row r="2"><c r="A2" t="inlineStr"><is><t>5/12</t></is></c><c r="C2"><f>1+1</f><v>138.5</v></c></row>
    <row r="3"><c r="A3" t="b"><v>1</v></c><c r="B3" t="s"><v>2</v></c></row>
  </sheetData></worksheet>`
  const bytes = zipSync({
    'xl/workbook.xml': strToU8(workbook),
    'xl/_rels/workbook.xml.rels': strToU8(rels),
    'xl/sharedStrings.xml': strToU8(shared),
    'xl/worksheets/sheet1.xml': strToU8(sheet1),
    'xl/worksheets/sheet2.xml': strToU8('<worksheet><sheetData/></worksheet>')
  })
  assert.equal(xlsxText(bytes), 'Sheet Giá & ngày:\nNgày,Giá bán\n5/12,,138.5\nTRUE,"a, ""b"""\n\nSheet Trống:\n')
})
