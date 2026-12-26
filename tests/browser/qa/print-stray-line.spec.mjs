// QA: with a header or footer, a sheet that starts between two rows of a table has nothing above its header. Chrome drew the line that the row above shares
// with the spacer row a second time there, a stray line at the top of the sheet. Read from a PDF of the page; the row above must still be closed on its own
// sheet. Chromium only (page.pdf, pdftoppm). Run: node tests/browser/qa/print-stray-line.spec.mjs
import assert from 'node:assert/strict'
import { createQa, makeDoc } from './_qa.mjs'
import { K, PT, sheetsOf } from './_pdf.mjs'

const q = await createQa('print-stray-line')
const { page, chromiumCheck, mount } = q

const p = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })
const row = (i, type = 'tableCell') => ({ type: 'tableRow', content: [0, 1, 2].map((c) => ({ type, content: [p(`r${i}c${c}`)] })) })
const table = (n, repeatHeader) => ({
  type: 'table',
  ...(repeatHeader ? { attrs: { repeatHeader: true } } : {}),
  content: Array.from({ length: n }, (_, i) => row(i, repeatHeader && i === 0 ? 'tableHeader' : 'tableCell')),
})
const docOf = (content) => {
  const doc = makeDoc([])
  doc.content.content = content
  const one = (text) => ({ default: { type: 'doc', content: [p(text)] } })
  doc.headerFooter = { header: one('Head'), footer: one('Foot') }
  return doc
}

/** The sheets of the PDF, each with: ink above the header, the words, and whether the lowest row on it is closed by a line. */
const printed = async () => {
  const count = await page.evaluate(() => window.ed.getPageCount())
  const sheets = sheetsOf(await page.pdf({ preferCSSPageSize: true, printBackground: true }))
  assert.equal(sheets.length, count, 'sheets')
  return sheets.map((s) => {
    let above = 0
    for (let y = 0; y < Math.round(8 * PT * K); y++) for (let x = 0; x < s.w; x += 2) if (s.ink(x, y)) above++
    const cells = s.words.filter((w) => /^r\d+c0$/.test(w.t))
    const lowest = Math.max(...cells.map((w) => w.y1))
    // a line under the lowest row: a row of pixels within 8pt below its text that is inked across the first column
    const x0 = Math.round(cells[0].x0 * K)
    const closed = cells.length > 0 && Array.from({ length: Math.round(8 * K) }, (_, i) => Math.round(lowest * K) + i).some((y) => Array.from({ length: 200 }, (_, i) => x0 + i).every((x) => s.ink(x, y)))
    return { above, cells: cells.map((w) => w.t), closed }
  })
}

const cases = [
  ['a table on the page', [p('Before'), table(90), p('After')], 90],
  ['a table with a repeated header row', [p('Before'), table(90, true), p('After')], 90],
  ['a table in a quote', [p('Before'), { type: 'blockquote', content: [table(90)] }, p('After')], 90],
]

for (const [name, content, rows] of cases) {
  await chromiumCheck(`${name}: no line above the header, and the row above a break is closed on its sheet`, async () => {
    await mount(docOf(content))
    const sheets = await printed()
    assert.ok(sheets.length >= 3, `sheets: ${sheets.length}`)
    assert.deepEqual(sheets.map((s) => s.above), sheets.map(() => 0), 'ink in the top 8 mm')
    assert.deepEqual(sheets.map((s) => s.closed), sheets.map(() => true), 'the last row of each sheet is closed')
    assert.equal(new Set(sheets.flatMap((s) => s.cells)).size, rows, 'rows printed')
  })
}

await q.finish()
