// QA: the room the text leaves for the page number (`pageNumberReserve`, default on, since 0.27.0). With a bottom margin so small that the number
// (15 mm above the bottom edge, 16 px tall) would lie over the last lines, the pages break earlier, on screen and in print; the margins as set and the
// saved layout stay; a margin that is large enough does not change a single page break; `pageNumberReserve: false` and numbers off give the old breaks.
// The PDF checks are Chromium only (page.pdf).
// Run: node tests/browser/qa/page-number-reserve.spec.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createQa, makeDoc } from './_qa.mjs'
import { browserName } from '../_shared/harness.mjs'

const q = await createQa('page-number-reserve')
const { page, check } = q

const words = (tag, n) => `${tag} ` + Array.from({ length: n }, (_, i) => `lorem${i} ipsum${i} dolor sit amet`).join(' ')
const text = (t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })
const cell = (t, header = false) => ({ type: header ? 'tableHeader' : 'tableCell', content: [text(t)] })
const table = (rows) => ({
  type: 'table',
  content: [
    { type: 'tableRow', content: [cell('No.', true), cell('Item', true), cell('Status', true)] },
    ...Array.from({ length: rows }, (_, i) => ({ type: 'tableRow', content: [cell(String(i + 1)), cell(`Work item ${i + 1}`), cell('Open')] })),
  ],
})
const PARAS = Array.from({ length: 14 }, (_, i) => words(`P${i}`, 22))
// One paragraph of 200 short lines at line spacing 1 (5.6 mm a line) fills a page to within one line of its lowest point, which is 3 mm above
// the bottom margin, so without the reserve the text surely reaches into the number. With lines of 7.3 mm (spacing 1.3, PARAS) it depends on a
// fraction of a pixel where a page ends: in Firefox no page reached it.
const LINES = [{ type: 'paragraph', content: Array.from({ length: 200 }, (_, i) => [...(i ? [{ type: 'hardBreak' }] : []), { type: 'text', text: `line ${i + 1}` }]).flat() }]
const layoutOf = (bottom, extra = {}) => ({ marginsMm: { top: 20, right: 20, bottom, left: 20 }, ...extra })
const MM = 96 / 25.4
const LINE_MM = 16 / MM

/** Makes the editor and gives, per page, how far above the bottom edge of the sheet the lowest text ends (mm), and where the pages break. */
async function screen(doc, options = {}) {
  return page.evaluate(
    ({ doc, options }) => {
      window.ed?.destroy()
      window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc, ...options })
      window.ed.layoutNow()
      const m = window.ed.getLayout()
      const px = 96 / 25.4
      const pm = document.querySelector('.ProseMirror')
      const originY = pm.getBoundingClientRect().top
      const card = document.querySelector('.ddt-pagecard').getBoundingClientRect()
      const pageH = card.height
      const pitch = pageH + 38
      const lowest = new Map()
      const walker = document.createTreeWalker(pm, NodeFilter.SHOW_TEXT)
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.textContent.trim() || n.parentElement.closest('.ddt-pagebreak,.ddt-pagenum')) continue
        const r = document.createRange()
        r.selectNodeContents(n)
        for (const rc of r.getClientRects()) {
          const top = rc.top - originY
          const p = Math.floor((top + 2) / pitch)
          lowest.set(p, Math.max(lowest.get(p) ?? 0, rc.bottom - originY - p * pitch))
        }
      }
      const breaks = [...document.querySelectorAll('.ddt-pagebreak[data-ddt-page]')].map((el) => Math.round(el.getBoundingClientRect().top - originY))
      return { pages: window.ed.getPageCount(), fromFootMm: [...lowest.entries()].sort((a, b) => a[0] - b[0]).map(([, b]) => (pageH - b) / px), breaks, layout: m, saved: window.ed.getValue().layout }
    },
    { doc, options },
  )
}

await check('a bottom margin that is large enough: the page breaks are the same with the numbers on, off, and without the reserve', async () => {
  const doc = makeDoc(PARAS, layoutOf(20))
  const off = await screen(doc, { showPageNumbers: false })
  const on = await screen(doc, { showPageNumbers: true })
  const none = await screen(doc, { showPageNumbers: true, pageNumberReserve: false })
  assert.ok(off.pages >= 2)
  assert.deepEqual(on.breaks, off.breaks)
  assert.deepEqual(none.breaks, off.breaks)
  assert.equal(on.pages, off.pages)
})

for (const [name, opts, layout] of [
  ['A4 portrait, 10 mm', {}, layoutOf(10)],
  ['A4 portrait, 5 mm (the least)', {}, layoutOf(5)],
  ['A5, 8 mm', {}, layoutOf(8, { size: 'A5' })],
  ['Letter landscape, 6 mm', {}, layoutOf(6, { size: 'Letter', orientation: 'landscape' })],
]) {
  await check(`${name}: the text stops above the number, the margins and the saved layout stay as set`, async () => {
    const doc = makeDoc(PARAS.concat(PARAS), layout)
    const on = await screen(doc, { showPageNumbers: true, ...opts })
    const old = await screen(doc, { showPageNumbers: true, pageNumberReserve: false })
    // the number's box ends 15 mm above the edge and is 4.2 mm tall; no text may reach into it (1 px of rounding)
    on.fromFootMm.slice(0, -1).forEach((mm, i) => assert.ok(mm >= 15 + LINE_MM - 0.3, `page ${i + 1}: text ends ${mm.toFixed(2)} mm above the edge, the number needs ${(15 + LINE_MM).toFixed(2)}`))
    // (only the A4 cases have to show that the text would have reached the number: without that they would prove nothing)
    if (name.startsWith('A4 portrait')) {
      const free = await screen(makeDoc(LINES, { ...layout, lineHeight: 1 }), { showPageNumbers: true, pageNumberReserve: false })
      assert.ok(free.fromFootMm.some((mm) => mm < 15 + LINE_MM - 0.3), 'without the reserve the text does reach into the number (otherwise this case proves nothing)')
      const kept = await screen(makeDoc(LINES, { ...layout, lineHeight: 1 }), { showPageNumbers: true, ...opts })
      kept.fromFootMm.slice(0, -1).forEach((mm, i) => assert.ok(mm >= 15 + LINE_MM - 0.3, `short lines, page ${i + 1}: text ends ${mm.toFixed(2)} mm above the edge`))
    }
    assert.ok(on.pages >= old.pages, 'earlier breaks never make fewer pages')
    assert.deepEqual(on.layout.marginsMm, layout.marginsMm, 'the margins as set')
    assert.deepEqual(on.saved.marginsMm, layout.marginsMm, 'the saved layout')
  })
}

await check('numbers off: no reserve (the breaks are those of pageNumberReserve: false); switching them on moves the breaks, switching off brings them back', async () => {
  const doc = makeDoc(LINES, layoutOf(10, { lineHeight: 1 }))
  const plain = await screen(doc, { showPageNumbers: false })
  const none = await screen(doc, { showPageNumbers: true, pageNumberReserve: false })
  assert.deepEqual(plain.breaks, none.breaks)
  await screen(doc, { showPageNumbers: false })
  const result = await page.evaluate(() => {
    const originY = document.querySelector('.ProseMirror').getBoundingClientRect().top
    const breaks = () => [...document.querySelectorAll('.ddt-pagebreak[data-ddt-page]')].map((el) => Math.round(el.getBoundingClientRect().top - originY))
    const before = breaks()
    window.ed.setShowPageNumbers(true)
    window.ed.layoutNow()
    const on = breaks()
    window.ed.setShowPageNumbers(false)
    window.ed.layoutNow()
    return { before, on, after: breaks() }
  })
  assert.notDeepEqual(result.on, result.before, 'the breaks move when the numbers come')
  assert.deepEqual(result.after, result.before, 'and come back when they go')
})

await check('a table with a repeated header and rows cut between pages, 10 mm margin: the text stops above the number', async () => {
  const doc = makeDoc([words('BEFORE', 30), { ...table(60), content: table(60).content.map((r, i) => (i === 0 ? { ...r } : r)) }, words('AFTER', 20)], layoutOf(10))
  const on = await screen(doc, { showPageNumbers: true })
  assert.ok(on.pages >= 3)
  on.fromFootMm.slice(0, -1).forEach((mm, i) => assert.ok(mm >= 15 + LINE_MM - 0.3, `page ${i + 1}: text ends ${mm.toFixed(2)} mm above the edge`))
})

await check('the CSS variable moves the room too: 25 mm number, 10 mm margin', async () => {
  await page.evaluate(() => document.getElementById('app').style.setProperty('--ddt-page-number-bottom', '25mm'))
  const on = await screen(makeDoc(PARAS.concat(PARAS), layoutOf(10)), { showPageNumbers: true })
  on.fromFootMm.slice(0, -1).forEach((mm, i) => assert.ok(mm >= 25 + LINE_MM - 0.3, `page ${i + 1}: text ends ${mm.toFixed(2)} mm above the edge`))
  await page.evaluate(() => document.getElementById('app').style.removeProperty('--ddt-page-number-bottom'))
})

/** Prints the page (`hidden`: as a browser without margin boxes) and gives, per sheet, the number and the lowest text above it. */
async function printed(doc, options, hidden) {
  await page.evaluate(
    ({ doc, options, hidden }) => {
      window.__marginRule ??= window.CSSMarginRule
      document.getElementById('no-margin-box')?.remove()
      if (!hidden) window.CSSMarginRule = window.__marginRule
      else {
        delete window.CSSMarginRule
        const style = document.createElement('style')
        style.id = 'no-margin-box'
        style.textContent = '@media print{@page{@bottom-right{content:none!important}}}'
        document.head.appendChild(style)
      }
      window.ed?.destroy()
      window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc, ...options })
      window.ed.layoutNow()
    },
    { doc, options, hidden },
  )
  const pages = await page.evaluate(() => window.ed.getPageCount())
  const pdf = await page.pdf({ preferCSSPageSize: true })
  const dir = mkdtempSync(join(tmpdir(), 'ddt-pr-'))
  const sheets = []
  try {
    writeFileSync(join(dir, 'o.pdf'), pdf)
    const bbox = execFileSync('pdftotext', ['-bbox', join(dir, 'o.pdf'), '-'], { encoding: 'utf8' })
    for (const sheet of bbox.split('<page ').slice(1)) {
      const [, w, h] = sheet.match(/width="([\d.]+)" height="([\d.]+)"/).map(Number)
      const words = [...sheet.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)].map((m) => ({ y0: +m[2], y1: +m[4], t: m[5] }))
      const at = words.findIndex((a, i) => /^\d+$/.test(a.t) && words[i + 1]?.t === '/' && /^\d+$/.test(words[i + 2]?.t ?? ''))
      const number = at >= 0 ? words[at] : null
      const rest = words.filter((_, i) => i < at || i > at + 2 || at < 0)
      sheets.push({ h, number, lowest: Math.max(0, ...rest.map((x) => x.y1)) })
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  return { pages, sheets }
}
const PT = 72 / 25.4

if (browserName === 'chromium') {
  for (const hidden of [false, true]) {
    const who = hidden ? 'a browser without margin boxes (the number is drawn into the document)' : 'Chrome / Edge (margin box)'
    await check(`${who}, 10 mm bottom margin: one number per sheet, 15 mm above the edge, no text under it`, async () => {
      const r = await printed(makeDoc(PARAS.concat(PARAS), layoutOf(10)), { showPageNumbers: true }, hidden)
      assert.equal(r.sheets.length, r.pages, `screen ${r.pages} pages, pdf ${r.sheets.length} sheets`)
      r.sheets.forEach((s, i) => {
        assert.ok(s.number, `sheet ${i + 1}: no number`)
        const boxEnd = s.h - 15 * PT
        assert.ok(s.number.y1 <= boxEnd + 6 && s.number.y1 >= boxEnd - 8, `sheet ${i + 1}: number ends at ${s.number.y1.toFixed(1)}pt, box at ${boxEnd.toFixed(1)}pt`)
        const boxStart = s.h - (15 + LINE_MM) * PT
        assert.ok(s.lowest <= boxStart + 1, `sheet ${i + 1}: text ends at ${s.lowest.toFixed(1)}pt, the number's box starts at ${boxStart.toFixed(1)}pt`)
      })
    })
  }
}

await q.finish()
