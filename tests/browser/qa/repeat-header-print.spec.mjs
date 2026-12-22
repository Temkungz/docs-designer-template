// QA: the header rows drawn again over the top of a sheet where a split row goes on stand inside the printable area and on the lines of their table
// (a Safari 27 print had the copy 1.5px too far left and 2px too high: its top and left lines fell outside the printable area and were cut off).
// Chromium only (page.pdf, pdftoppm). Run: node tests/browser/qa/repeat-header-print.spec.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createQa, makeDoc } from './_qa.mjs'
import { browserName } from '../_shared/harness.mjs'

const q = await createQa('repeat-header-print')
const { page, check } = q

const text = (t) => ({
  type: 'paragraph',
  content: [{ type: 'text', text: t }],
})
const cell = (content, header = false) => ({
  type: header ? 'tableHeader' : 'tableCell',
  content,
})
const row = (...cells) => ({ type: 'tableRow', content: cells })
const sentence = (i) => `${i}. The supplier reports progress in writing every week and corrects any defect within seven days.`
const filler = (tag, n) => Array.from({ length: n }, (_, i) => text(`${tag} ${i} ` + 'lorem ipsum dolor sit amet '.repeat(9)))
/** Paragraphs, a table that repeats its header with one row taller than a page (the second column; the first stays empty), some rows after it. */
const docWith = (before, extra = {}) => {
  const doc = makeDoc([])
  doc.content.content = [
    ...filler('Intro', before),
    {
      type: 'table',
      attrs: { repeatHeader: true },
      content: [
        row(cell([text('Clause')], true), cell([text('Terms')], true)),
        row(cell([text('Scope')]), cell(Array.from({ length: 56 }, (_, i) => text(sentence(i + 1))))),
        ...Array.from({ length: 6 }, (_, i) => row(cell([text('Row ' + i)]), cell([text('Open')]))),
      ],
      ...extra,
    },
    ...filler('After', 3),
  ]
  return doc
}

const PT = 72 / 25.4
const DPI = 288
const K = DPI / 72

/** Pixels of the ink of every sheet: [{ w, h, ink(x, y) }], from a PDF of the page as the browser prints it. */
function sheetsOf(pdf) {
  const dir = mkdtempSync(join(tmpdir(), 'ddt-rhp-'))
  try {
    writeFileSync(join(dir, 'o.pdf'), pdf)
    execFileSync('pdftoppm', ['-r', String(DPI), '-gray', join(dir, 'o.pdf'), join(dir, 'p')])
    const bbox = execFileSync('pdftotext', ['-bbox', join(dir, 'o.pdf'), '-'], {
      encoding: 'utf8',
    })
    const words = bbox
      .split('<page ')
      .slice(1)
      .map((s) =>
        [...s.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)].map((m) => ({ y0: +m[2], t: m[5] })),
      )
    return readdirSync(dir)
      .filter((f) => f.endsWith('.pgm'))
      .sort()
      .map((f, i) => {
        const buf = readFileSync(join(dir, f))
        // P5 <w> <h> 255 \n then the bytes
        const head = buf
          .subarray(0, 40)
          .toString('latin1')
          .match(/^P5\s+(\d+)\s+(\d+)\s+255\s/)
        const w = +head[1]
        const h = +head[2]
        const data = buf.subarray(head[0].length)
        return {
          w,
          h,
          words: words[i] ?? [],
          ink: (x, y) => data[y * w + x] < 160,
        }
      })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** The leftmost and rightmost ink column (pt) in a band of rows (pt from the sheet top), among columns that are inked on at least `share` of the band. */
function vlines(sheet, y0, y1, share = 0.7) {
  const a = Math.round(y0 * K)
  const b = Math.round(y1 * K)
  const cols = []
  for (let x = 0; x < sheet.w; x++) {
    let n = 0
    for (let y = a; y < b; y++) if (sheet.ink(x, y)) n++
    if (n / (b - a) >= share) cols.push(x / K)
  }
  return cols.length ? { left: cols[0], right: cols[cols.length - 1] + 1 / K } : null
}
/** The first inked row in a band (pt) that is a line across the table (a long run of ink): its left and right end (pt). */
function hline(sheet, y0, y1) {
  for (let y = Math.round(y0 * K); y < Math.round(y1 * K); y++) {
    let first = -1
    let last = -1
    let n = 0
    for (let x = 0; x < sheet.w; x++) {
      if (!sheet.ink(x, y)) continue
      if (first < 0) first = x
      last = x
      n++
    }
    if (n > 200 && n / (last - first + 1) > 0.9) return { left: first / K, right: (last + 1) / K }
  }
  return null
}
/** The topmost row of the sheet (pt) that is inked over at least `share` of the width between two columns (pt). */
function topLine(sheet, x0, x1, share = 0.5) {
  const a = Math.round(x0 * K)
  const b = Math.round(x1 * K)
  for (let y = 0; y < sheet.h; y++) {
    let n = 0
    for (let x = a; x < b; x++) if (sheet.ink(x, y)) n++
    if (n / (b - a) >= share) return y / K
  }
  return null
}
/** Where ink lies outside the printable area on the top, the left and the right (the page number stands in the bottom margin; nothing else may). */
function outside(sheet, m) {
  const tol = 0.6
  const out = []
  const w = sheet.w / K
  const area = { x0: m.left * PT, x1: w - m.right * PT, y0: m.top * PT }
  const probe = (name, xa, xb, ya, yb) => {
    for (let y = Math.round(ya * K); y < Math.round(yb * K); y++)
      for (let x = Math.round(xa * K); x < Math.round(xb * K); x++)
        if (sheet.ink(x, y)) return out.push(name + ` at ${(x / K).toFixed(2)},${(y / K).toFixed(2)}pt`)
  }
  probe('above the top margin', 0, w, 0, area.y0 - tol)
  probe('left of the left margin', 0, area.x0 - tol, 0, sheet.h / K - 60)
  probe('right of the right margin', area.x1 + tol, w, 0, sheet.h / K - 60)
  return out
}

async function print(doc, layout) {
  await page.evaluate(
    ({ doc, layout }) => {
      window.ed?.destroy()
      window.ed = DDT.createDocumentEditor({
        element: document.getElementById('app'),
        value: doc,
        layout,
      })
      window.ed.layoutNow()
    },
    { doc, layout },
  )
  const pages = await page.evaluate(() => window.ed.getPageCount())
  return {
    pages,
    sheets: sheetsOf(await page.pdf({ preferCSSPageSize: true })),
  }
}

if (browserName === 'chromium') {
  const cases = [
    {
      name: 'A4, 25.4 mm margins (the demo)',
      layout: {
        marginsMm: { top: 25.4, right: 25.4, bottom: 25.4, left: 25.4 },
      },
      m: { top: 25.4, right: 25.4, bottom: 25.4, left: 25.4 },
      before: 4,
    },
    {
      name: 'A4, 15 mm margins',
      layout: { marginsMm: { top: 15, right: 15, bottom: 15, left: 15 } },
      m: { top: 15, right: 15, bottom: 15, left: 15 },
      before: 4,
    },
    {
      name: 'A4, 30 / 18 / 22 / 12 mm margins',
      layout: { marginsMm: { top: 30, right: 18, bottom: 22, left: 12 } },
      m: { top: 30, right: 18, bottom: 22, left: 12 },
      before: 5,
    },
    {
      name: 'Letter landscape, 20 mm margins',
      layout: {
        size: 'Letter',
        orientation: 'landscape',
        marginsMm: { top: 20, right: 20, bottom: 20, left: 20 },
      },
      m: { top: 20, right: 20, bottom: 20, left: 20 },
      before: 3,
    },
  ]
  for (const c of cases) {
    await check(`${c.name}: the repeated header over a split row has its lines inside the printable area and on the lines of its table`, async () => {
      const { pages, sheets } = await print(docWith(c.before), c.layout)
      assert.equal(sheets.length, pages, `screen ${pages} pages, pdf ${sheets.length} sheets`)
      let seen = 0
      sheets.forEach((s, i) => {
        assert.deepEqual(outside(s, c.m), [], `sheet ${i + 1}`)
        // a sheet that opens with the header words: the copy over a split row (or over the next rows)
        const first = s.words.filter((w) => w.y0 < c.m.top * PT + 30)
        if (!first.some((w) => w.t === 'Clause') || !first.some((w) => w.t === 'Terms')) return
        seen++
        const x0 = c.m.left * PT
        const x1 = s.w / K - c.m.right * PT
        const top = topLine(s, x0 + 5, x1 - 5)
        assert.ok(
          top !== null && Math.abs(top - c.m.top * PT) <= 0.4,
          `sheet ${i + 1}: the top line of the header is at ${top}pt, the printable area starts at ${(c.m.top * PT).toFixed(2)}pt`,
        )
        const head = vlines(s, c.m.top * PT + 3, c.m.top * PT + 16)
        // the line under the header copy runs from the left edge of the table to its right edge
        const body = hline(s, c.m.top * PT + 14, c.m.top * PT + 40)
        assert.ok(head && body, `sheet ${i + 1}: vertical lines found in the header and in the rows under it`)
        assert.ok(
          head.left >= x0 - 0.4 && Math.abs(head.left - body.left) <= 0.3,
          `sheet ${i + 1}: left line of the header ${head.left.toFixed(2)}pt, of the rows ${body.left.toFixed(2)}pt, area from ${x0.toFixed(2)}pt`,
        )
        assert.ok(
          Math.abs(head.right - body.right) <= 0.3,
          `sheet ${i + 1}: right line of the header ${head.right.toFixed(2)}pt, of the rows ${body.right.toFixed(2)}pt`,
        )
      })
      assert.ok(seen >= 1, 'at least one sheet starts with the repeated header')
    })
  }
}

await q.finish()
