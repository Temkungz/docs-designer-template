// QA: every line of a table survives the print, on every sheet the table passes: the lines above and below the part of the table on the sheet, its left and
// right lines and the lines between its columns each run unbroken from the first line to the last (read from a PDF of the page; the cases are a table with a
// repeated header or without one, a row cut once, a row cut over many sheets, merged cells, a table in a cell, A4 with two margins).
// Two cases are the defects of a browser that cuts the rows itself (Chrome): a cut row over eight sheets whose first cell is one line lost its lines on the last sheet, and a tall merged cell
// cut at a page end had the next row printed over its last lines. The print copy (src/core/print-copy.ts) cuts the rows, so both are checks that must pass.
// Chromium only (page.pdf, pdftoppm). Run: node tests/browser/qa/table-lines-print.spec.mjs
import assert from 'node:assert/strict'
import { createQa, makeDoc } from './_qa.mjs'
import { K, PT, sheetsOf } from './_pdf.mjs'
import { browserName } from '../_shared/harness.mjs'

const q = await createQa('table-lines-print')
const { page, check } = q

const text = (t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })
const cell = (content, header = false, attrs) => ({ type: header ? 'tableHeader' : 'tableCell', content, ...(attrs ? { attrs } : {}) })
const row = (...cells) => ({ type: 'tableRow', content: cells })
const sentence = (i) => `${i}. The supplier reports progress in writing every week and corrects any defect within seven days.`
const sentences = (n, from = 1) => Array.from({ length: n }, (_, i) => text(sentence(from + i)))
const filler = (tag, n) => Array.from({ length: n }, (_, i) => text(`${tag} ${i} ` + 'lorem ipsum dolor sit amet '.repeat(9)))
const head = () => row(cell([text('Clause')], true), cell([text('Terms')], true))
const shortRows = (n) => Array.from({ length: n }, (_, i) => row(cell([text('Row ' + i)]), cell([text('Open')])))
const docOf = (before, table, after = 3) => {
  const doc = makeDoc([])
  doc.content.content = [...filler('Intro', before), table, ...filler('After', after)]
  return doc
}
const table = (rows, repeatHeader) => ({ type: 'table', ...(repeatHeader ? { attrs: { repeatHeader: true } } : {}), content: rows })

/** Where the lines of the first table on the page should stand: the offsets of its columns and its width in screen px. */
const columnsOf = () =>
  page.evaluate(() => {
    const t = document.querySelector('.ProseMirror > table')
    const tr = t.getBoundingClientRect()
    const first = [...t.querySelector('tr:not(.ddt-pagebreak)').children]
    return { width: tr.width, left: first.map((c) => c.getBoundingClientRect().left - tr.left) }
  })

/** The share (0..1) of the rows from y0 to y1 (pt) that are inked anywhere within 1.2pt of x (pt): the copy of a header can stand a pixel off the rows under it. */
function coverage(sheet, x, y0, y1) {
  const a = Math.round(y0 * K)
  const b = Math.round(y1 * K)
  const from = Math.round((x - 1.2) * K)
  const to = Math.round((x + 1.2) * K)
  let n = 0
  for (let y = a; y < b; y++) {
    for (let c = from; c <= to; c++) {
      if (sheet.ink(c, y)) {
        n++
        break
      }
    }
  }
  return n / (b - a)
}
/** The rows (pt) of a sheet that are a line across the table: inked on 90% of the width between two columns (pt). */
function hlines(sheet, x0, x1) {
  const a = Math.round((x0 + 3) * K)
  const b = Math.round((x1 - 3) * K)
  const rows = []
  for (let y = 0; y < sheet.h; y++) {
    let n = 0
    for (let x = a; x < b; x++) if (sheet.ink(x, y)) n++
    if (n / (b - a) >= 0.9) rows.push(y / K)
  }
  return rows
}

/**
 * Prints `doc` and checks the lines of its first table on every sheet: from the first line across the table on the sheet to the last one, the left line,
 * the right line and (`dividers`) each line between columns are inked on the whole way. Returns the problems found.
 */
async function lineProblems(doc, layout, { dividers = true } = {}) {
  await page.evaluate(
    ({ doc, layout }) => {
      window.ed?.destroy()
      window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc, layout })
      window.ed.layoutNow()
    },
    { doc, layout },
  )
  const pages = await page.evaluate(() => window.ed.getPageCount())
  const cols = await columnsOf()
  const sheets = sheetsOf(await page.pdf({ preferCSSPageSize: true }))
  const problems = []
  if (sheets.length !== pages) problems.push(`screen ${pages} pages, pdf ${sheets.length} sheets`)
  const m = layout.marginsMm
  const x0 = m.left * PT
  const px = 0.75
  const xs = [
    { name: 'left line', x: x0 },
    ...(dividers ? cols.left.slice(1).map((l, i) => ({ name: `line between columns ${i + 1} and ${i + 2}`, x: x0 + l * px })) : []),
    { name: 'right line', x: x0 + cols.width * px - 0.75 },
  ]
  let seen = 0
  sheets.forEach((s, i) => {
    const lines = hlines(s, x0, x0 + cols.width * px)
    if (lines.length < 1) return
    // a thick line is several rows: take the first row of the first line and the last row of the last one
    const top = lines[0]
    const bottom = lines[lines.length - 1]
    if (bottom - top < 8) return
    seen++
    for (const { name, x } of xs) {
      const c = coverage(s, x, top, bottom)
      if (c < 0.97)
        problems.push(
          `sheet ${i + 1}: the ${name} (x ${x.toFixed(1)}pt) is inked on ${(c * 100).toFixed(0)}% of the table from ${top.toFixed(1)}pt to ${bottom.toFixed(1)}pt`,
        )
    }
  })
  if (seen < 1) problems.push('no sheet with a table found')
  return problems
}

const layouts = [
  { name: 'A4, 25.4 mm margins', layout: { marginsMm: { top: 25.4, right: 25.4, bottom: 25.4, left: 25.4 } } },
  { name: 'A4, 15 mm margins', layout: { marginsMm: { top: 15, right: 15, bottom: 15, left: 15 } } },
]

if (browserName === 'chromium') {
  for (const { name, layout } of layouts) {
    const cases = [
      ['a table that fits a sheet', docOf(1, table([head(), ...shortRows(4)], true), 1), true],
      ['a long table of short rows, header repeated', docOf(2, table([head(), ...shortRows(70)], true)), true],
      ['a long table of short rows, header not repeated', docOf(2, table([head(), ...shortRows(70)], false)), true],
      [
        'a row cut once, short first cell, header repeated',
        docOf(4, table([head(), row(cell([text('Scope')]), cell(sentences(14))), ...shortRows(3)], true)),
        true,
      ],
      [
        'a row cut once, short first cell, header not repeated',
        docOf(4, table([head(), row(cell([text('Scope')]), cell(sentences(14))), ...shortRows(3)], false)),
        true,
      ],
      [
        'a row cut over three sheets, both cells long, header repeated',
        docOf(3, table([head(), row(cell(sentences(34)), cell(sentences(34, 40))), ...shortRows(3)], true)),
        true,
      ],
      [
        'a row cut over three sheets, both cells long, header not repeated',
        docOf(3, table([head(), row(cell(sentences(34)), cell(sentences(34, 40))), ...shortRows(3)], false)),
        true,
      ],
      [
        'merged cells (a cell over two columns, a cell over two rows)',
        docOf(
          3,
          table(
            [
              head(),
              row(cell([text('Both columns')], false, { colspan: 2 })),
              row(cell(sentences(30), false, { rowspan: 2 }), cell(sentences(12))),
              row(cell(sentences(16, 20))),
              ...shortRows(3),
            ],
            true,
          ),
        ),
        false,
      ],
      [
        'a table in a cell of a long row',
        docOf(
          3,
          table(
            [
              head(),
              row(
                cell([text('Before'), table([row(cell([text('a')], true), cell([text('b')], true)), ...shortRows(10)], false), text('After')]),
                cell(sentences(26)),
              ),
              ...shortRows(2),
            ],
            true,
          ),
        ),
        false,
      ],
    ]
    for (const [label, doc, dividers] of cases) {
      await check(`${name}: ${label}: every line of the table runs unbroken on every sheet`, async () => {
        assert.deepEqual(await lineProblems(doc, layout, { dividers }), [])
      })
    }
  }

  await check(
    'merged cells (a cell over two rows) cut at a page end: no text is printed over other text (the next row stays under the last lines of the tall cell)',
    async () => {
      const rows = [
        head(),
        row(cell([text('Both columns')], false, { colspan: 2 })),
        row(cell(sentences(30), false, { rowspan: 2 }), cell(sentences(12))),
        row(cell(sentences(16, 20))),
        ...shortRows(3),
      ]
      await page.evaluate(
        ({ doc, layout }) => {
          window.ed?.destroy()
          window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc, layout })
          window.ed.layoutNow()
        },
        { doc: docOf(3, table(rows, false)), layout: layouts[1].layout },
      )
      const overlaps = []
      sheetsOf(await page.pdf({ preferCSSPageSize: true })).forEach((s, i) => {
        const w = s.words
        for (let a = 0; a < w.length; a++) {
          for (let b = a + 1; b < w.length; b++) {
            const x = Math.min(w[a].x1, w[b].x1) - Math.max(w[a].x0, w[b].x0)
            const y = Math.min(w[a].y1, w[b].y1) - Math.max(w[a].y0, w[b].y0)
            if (x > 1 && y > 3) overlaps.push(`sheet ${i + 1}: "${w[a].t}" over "${w[b].t}"`)
          }
        }
      })
      assert.deepEqual(overlaps, [])
    },
  )

  await check(
    'a row cut over eight sheets whose first cell is one line: its lines are still there on the last sheet (the cell ends before the other cell)',
    async () => {
      const doc = docOf(4, table([head(), row(cell([text('Scope')]), cell(sentences(56))), ...shortRows(6)], true))
      assert.deepEqual(await lineProblems(doc, layouts[0].layout), [])
    },
  )
}

await q.finish()
