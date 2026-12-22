// The PDF checks are Chromium only (page.pdf, which Firefox and WebKit do not have); in Firefox and WebKit, which have no margin boxes themselves,
// only the marking before printing is checked.
// QA: printed page numbers in a browser without page margin boxes (Firefox, Safari). Chromium has margin boxes, so this run hides them:
// `CSSMarginRule` is removed before the editor is made (what Firefox and Safari look like to the library) and the margin box rule is
// emptied, so any number in the PDF is the one the library drew into the document. Every sheet must carry its own "n / N", at the right foot of
// the sheet (15 mm above the bottom edge, as on screen), and the sheets must be the pages of the screen (a number must not push a sheet).
// Run: node tests/browser/qa/print-numbers.spec.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createQa, makeDoc } from './_qa.mjs'
import { browserName } from '../_shared/harness.mjs'

const q = await createQa('print-numbers')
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
const TEXT_DOC = makeDoc(Array.from({ length: 12 }, (_, i) => words(`P${i}`, 60)))
// a long table in the middle: a page break between rows, and the paragraphs around it
const TABLE_DOC = makeDoc([words('BEFORE', 40), table(70), words('AFTER', 40)])
const LANDSCAPE = makeDoc(Array.from({ length: 10 }, (_, i) => words(`L${i}`, 60)), { size: 'Letter', orientation: 'landscape', marginsMm: { top: 25, right: 30, bottom: 25, left: 30 } })

/** Opens the page again with `CSSMarginRule` hidden (or not), makes the editor, prints and returns the screen count and the PDF sheets. */
async function printed(doc, options = {}, { margin = false, css = '' } = {}) {
  const sheets = []
  await page.evaluate(
    ({ doc, options, margin, css }) => {
      document.getElementById('print-extra')?.remove()
      if (css) {
        const extra = document.createElement('style')
        extra.id = 'print-extra'
        extra.textContent = `@media print{${css}}`
        document.head.appendChild(extra)
      }
      window.__marginRule ??= window.CSSMarginRule
      document.getElementById('no-margin-box')?.remove()
      if (margin) window.CSSMarginRule = window.__marginRule
      else {
        delete window.CSSMarginRule
        const style = document.createElement('style')
        style.id = 'no-margin-box'
        style.textContent = '@media print{@page{@bottom-right{content:none!important}}}'
        document.head.appendChild(style)
      }
      // a function does not cross over to the page: it comes as the text of an expression in p and n
      if (typeof options.pageNumberFormat === 'string') options.pageNumberFormat = new Function('p', 'n', `return ${options.pageNumberFormat}`)
      window.ed?.destroy()
      window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc, ...options })
      window.ed.layoutNow()
    },
    { doc, options, margin, css },
  )
  const info = await page.evaluate(() => {
    const m = window.ed.getLayout()
    return { pages: window.ed.getPageCount(), margins: m.marginsMm }
  })
  const pdf = await page.pdf({ preferCSSPageSize: true })
  const dir = mkdtempSync(join(tmpdir(), 'ddt-pn-'))
  try {
    writeFileSync(join(dir, 'o.pdf'), pdf)
    const bbox = execFileSync('pdftotext', ['-bbox', join(dir, 'o.pdf'), '-'], { encoding: 'utf8' })
    const texts = execFileSync('pdftotext', ['-layout', join(dir, 'o.pdf'), '-'], { encoding: 'utf8' }).split('\f')
    for (const [index, sheet] of bbox.split('<page ').slice(1).entries()) {
      const [, w, h] = sheet.match(/width="([\d.]+)" height="([\d.]+)"/).map(Number)
      const words = [...sheet.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)].map((m) => ({ x0: +m[1], y0: +m[2], x1: +m[3], y1: +m[4], t: m[5] }))
      // "k / N": a number, a slash and a number, on one line
      const numbers = []
      words.forEach((a, i) => {
        const s = words[i + 1]
        const n = words[i + 2]
        if (/^\d+$/.test(a.t) && s?.t === '/' && n && /^\d+$/.test(n.t) && Math.abs(s.y0 - a.y0) < 2 && Math.abs(n.y0 - a.y0) < 2) numbers.push({ text: `${a.t} / ${n.t}`, x1: n.x1, y0: a.y0, y1: a.y1 })
      })
      sheets.push({ w, h, numbers, text: texts[index] ?? '' })
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  return { ...info, sheets }
}
const PT = 72 / 25.4

/** Where the library puts the number (all engines): its box ends as far above the bottom edge of the sheet as the screen draws it. */
async function numberTop(doc, options = {}) {
  await page.evaluate(
    ({ doc, options }) => {
      window.__marginRule ??= window.CSSMarginRule
      delete window.CSSMarginRule
      window.ed?.destroy()
      window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc, showPageNumbers: true, ...options })
      window.ed.layoutNow()
    },
    { doc, options },
  )
  await page.waitForTimeout(300)
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')))
  const r = await page.evaluate(() => {
    const px = 96 / 25.4
    const layout = window.ed.getLayout()
    const m = layout.marginsMm
    const pageHeight = document.querySelector('.ddt-pagecard').getBoundingClientRect().height
    const tops = [...document.querySelectorAll('[data-ddt-pn]')].map((el) => parseFloat(el.style.getPropertyValue('--ddt-pn-top')))
    // distance from the bottom edge of the sheet to the bottom of the number's box; the screen draws it 15 mm above the edge
    return { below: tops.map((t) => pageHeight - (m.top * px + t + 16)), mm: tops.map((t) => (pageHeight - (m.top * px + t + 16)) / px), screenMm: 15 }
  })
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')))
  return r
}
const checkTop = (name, doc, options) =>
  check(name, async () => {
    const r = await numberTop(doc, options)
    assert.ok(r.mm.length >= 2, 'more than one page')
    r.mm.forEach((mm, i) => assert.ok(Math.abs(mm - r.screenMm) < 0.6, `page ${i + 1}: the number box ends ${mm.toFixed(2)} mm above the sheet edge, the screen draws it at ${r.screenMm} mm`))
  })

if (browserName !== 'chromium') {
  await checkTop('the printed number stands as high above the bottom edge of the sheet as on screen, whatever the margins', TABLE_DOC)
  await checkTop('the same with other margins and a landscape Letter sheet', LANDSCAPE)
  await check(`${browserName} has no margin boxes: beforeprint marks every page once, and afterprint takes the marks away`, async () => {
    await page.evaluate((doc) => {
      window.ed?.destroy()
      window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc, showPageNumbers: true })
      window.ed.layoutNow()
    }, TABLE_DOC)
    const pages = await page.evaluate(() => window.ed.getPageCount())
    assert.ok(pages >= 2)
    assert.equal(await page.evaluate(() => 'CSSMarginRule' in window), false, 'this engine has margin boxes: the check does not apply')
    await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')))
    const marks = await page.evaluate(() => [...document.querySelectorAll('[data-ddt-pn]')].map((el) => el.getAttribute('data-ddt-pn')))
    assert.deepEqual([...marks].sort(), Array.from({ length: pages }, (_, i) => `${i + 1} / ${pages}`).sort())
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')))
    assert.equal(await page.evaluate(() => document.querySelectorAll('[data-ddt-pn]').length), 0)
  })
  await q.finish()
}

await checkTop('the printed number stands as high above the bottom edge of the sheet as on screen, whatever the margins', TABLE_DOC)
await checkTop('the same with other margins and a landscape Letter sheet', LANDSCAPE)

const run = await printed(TEXT_DOC, { showPageNumbers: true })

await check('no margin boxes: the sheets are the pages of the screen and every sheet carries its own "n / N"', () => {
  assert.ok(run.pages >= 4, `only ${run.pages} pages`)
  assert.equal(run.sheets.length, run.pages, `screen ${run.pages} pages, pdf ${run.sheets.length} sheets`)
  run.sheets.forEach((s, i) => assert.deepEqual(s.numbers.map((n) => n.text), [`${i + 1} / ${run.pages}`], `sheet ${i + 1}`))
})

await check('the number stands at the right foot of the sheet, as high above the bottom edge as the screen draws it (15 mm)', () => {
  run.sheets.forEach((s, i) => {
    const [n] = s.numbers
    const rightEdge = s.w - run.margins.right * PT
    const box = s.h - 15 * PT // the box ends 15 mm above the bottom edge; the text's box (pdftotext) ends a little below or above it, by the font
    assert.ok(Math.abs(n.x1 - rightEdge) < 3, `sheet ${i + 1}: right edge ${n.x1.toFixed(1)}pt, text area ends at ${rightEdge.toFixed(1)}pt`)
    assert.ok(n.y1 <= box + 6 && n.y1 >= box - 8, `sheet ${i + 1}: number ends at ${n.y1.toFixed(1)}pt, the box ends at ${box.toFixed(1)}pt`)
  })
})

await check('the bottom margin of @page is lowered for this browser (the box must stand inside the text area), and kept for one with margin boxes', async () => {
  const css = await page.evaluate(() => [...document.querySelectorAll('style[data-ddt-print-fallback]')].map((e) => e.textContent).join(''))
  assert.match(css, /margin:[\d.]+mm [\d.]+mm 5mm [\d.]+mm/, css)
})

await check('landscape Letter with its own margins: the same, no extra sheet', async () => {
  const r = await printed(LANDSCAPE, { showPageNumbers: true })
  assert.equal(r.sheets.length, r.pages)
  r.sheets.forEach((s, i) => {
    assert.deepEqual(s.numbers.map((n) => n.text), [`${i + 1} / ${r.pages}`], `sheet ${i + 1}`)
    assert.ok(s.w > s.h, 'landscape')
    assert.ok(Math.abs(s.numbers[0].x1 - (s.w - r.margins.right * PT)) < 3, `sheet ${i + 1}: right edge ${s.numbers[0].x1.toFixed(1)}`)
  })
})

await check('a table cut between rows and paragraphs around it: one number per sheet, at the right', async () => {
  const r = await printed(TABLE_DOC, { showPageNumbers: true })
  assert.ok(r.pages >= 2)
  assert.equal(r.sheets.length, r.pages, `screen ${r.pages} pages, pdf ${r.sheets.length} sheets`)
  r.sheets.forEach((s, i) => {
    assert.deepEqual(s.numbers.map((n) => n.text), [`${i + 1} / ${r.pages}`], `sheet ${i + 1}`)
    assert.ok(Math.abs(s.numbers[0].x1 - (s.w - r.margins.right * PT)) < 3, `sheet ${i + 1}: right edge ${s.numbers[0].x1.toFixed(1)}`)
  })
})

await check('pageNumberFormat gives the printed text too', async () => {
  const r = await printed(TEXT_DOC, { showPageNumbers: true, pageNumberFormat: '`Page ${p} of ${n}`' })
  assert.equal(r.sheets.length, r.pages)
  r.sheets.forEach((s, i) => assert.ok(s.text.includes(`Page ${i + 1} of ${r.pages}`), `sheet ${i + 1}: ${s.text.slice(-80)}`))
})

await check('sheets that hold more than the screen pages (the browser fits fewer lines): every page still has one number, at the foot of its first sheet, and a spare sheet has none', async () => {
  // what Safari does: its lines are a little taller than the screen's, so a page spills onto a sheet of its own
  const r = await printed(TABLE_DOC, { showPageNumbers: true }, { css: '.ProseMirror p{padding-bottom:9px!important}' })
  assert.ok(r.sheets.length > r.pages, `sheets ${r.sheets.length}, pages ${r.pages}: the sheets did not grow`)
  const all = r.sheets.flatMap((s, i) => s.numbers.map((n) => ({ ...n, sheet: i + 1, h: s.h })))
  assert.deepEqual(all.map((n) => n.text), Array.from({ length: r.pages }, (_, i) => `${i + 1} / ${r.pages}`), 'every page once, in order')
  for (const n of all) assert.ok(n.y1 > n.h - 15 * PT - 8 && n.y1 <= n.h - 15 * PT + 6, `sheet ${n.sheet}: number at ${n.y1.toFixed(1)}pt of ${n.h}`)
})

// Safari Technology Preview with "Print headers and footers" on keeps about 13.2 mm at the foot of the text area for its own footer (measured in a PDF
// of the demo: a stretched row ended 13.2 mm above the bottom edge). A bottom margin that large stands in for it here: the number, 15 mm above the edge,
// must stay inside, on every sheet; a number 10 mm above the edge does not (that was the 7 sheets of 0.26.3).
await check('a browser that keeps 13.2 mm at the foot for its own footer (STP): the number still stays on its own sheet', async () => {
  const r = await printed(TEXT_DOC, { showPageNumbers: true }, { css: '@page{margin-bottom:13.2mm!important}' })
  assert.equal(r.sheets.length, r.pages, `screen ${r.pages} pages, pdf ${r.sheets.length} sheets`)
  r.sheets.forEach((s, i) => assert.deepEqual(s.numbers.map((n) => n.text), [`${i + 1} / ${r.pages}`], `sheet ${i + 1}`))
})

await check('--ddt-page-number-bottom moves the number on screen, in the PDF and in the @page rule together; one lower than the foot of a browser like STP is printed at 14 mm there', async () => {
  await page.evaluate(() => document.getElementById('app').style.setProperty('--ddt-page-number-bottom', '20mm'))
  const r = await printed(TEXT_DOC, { showPageNumbers: true }, { css: '@page{margin-bottom:13.2mm!important}' })
  assert.equal(r.sheets.length, r.pages)
  r.sheets.forEach((s, i) => {
    const [n] = s.numbers
    assert.ok(Math.abs(n.y1 - (s.h - 20 * PT)) < 8, `sheet ${i + 1}: number ends at ${n.y1.toFixed(1)}pt, the box at ${(s.h - 20 * PT).toFixed(1)}pt`)
  })
  const screenMm = await page.evaluate(() => {
    const pm = document.querySelector('.ProseMirror').getBoundingClientRect()
    const n = document.querySelector('.ddt-pagenum').getBoundingClientRect()
    return (pm.top + (window.ed.getLayout().size === 'Letter' ? 279.4 : 297) * (96 / 25.4) - n.bottom) / (96 / 25.4)
  })
  assert.ok(Math.abs(screenMm - 20) < 0.6, `screen number ends ${screenMm.toFixed(2)} mm above the edge`)
  // 10 mm is lower than the foot a browser like STP keeps: this browser path prints it at 14 mm instead (and warns once), so it is not pushed
  await page.evaluate(() => document.getElementById('app').style.setProperty('--ddt-page-number-bottom', '10mm'))
  const low = await printed(TEXT_DOC, { showPageNumbers: true }, { css: '@page{margin-bottom:13.2mm!important}' })
  assert.equal(low.sheets.length, low.pages, 'raised to 14 mm: still one sheet per page')
  low.sheets.forEach((s, i) => assert.ok(Math.abs(s.numbers[0].y1 - (s.h - 14 * PT)) < 8, `sheet ${i + 1}: number ends at ${s.numbers[0].y1.toFixed(1)}pt, 14 mm box at ${(s.h - 14 * PT).toFixed(1)}pt`))
  // while the screen keeps the 10 mm that was asked for
  const screen10 = await page.evaluate(() => {
    const pm = document.querySelector('.ProseMirror').getBoundingClientRect()
    const n = document.querySelector('.ddt-pagenum').getBoundingClientRect()
    return (pm.top + 297 * (96 / 25.4) - n.bottom) / (96 / 25.4)
  })
  assert.ok(Math.abs(screen10 - 10) < 0.6, `screen number ${screen10.toFixed(2)} mm above the edge`)
  await page.evaluate(() => document.getElementById('app').style.removeProperty('--ddt-page-number-bottom'))
})

for (const [name, opts] of [
  ['A5', { size: 'A5', orientation: 'portrait', marginsMm: { top: 20, right: 20, bottom: 20, left: 20 } }],
  ['Letter portrait', { size: 'Letter', orientation: 'portrait', marginsMm: { top: 25, right: 25, bottom: 25, left: 25 } }],
  ['A4 landscape', { size: 'A4', orientation: 'landscape', marginsMm: { top: 25, right: 25, bottom: 25, left: 25 } }],
]) {
  await check(`${name}: one number per sheet, 15 mm above the bottom edge, also where the browser keeps 13.2 mm for its footer`, async () => {
    const doc = makeDoc(Array.from({ length: 14 }, (_, i) => words(`${name}${i}`, 60)), opts)
    const r = await printed(doc, { showPageNumbers: true }, { css: '@page{margin-bottom:13.2mm!important}' })
    assert.ok(r.pages >= 2, `only ${r.pages} pages`)
    assert.equal(r.sheets.length, r.pages, `screen ${r.pages} pages, pdf ${r.sheets.length} sheets`)
    r.sheets.forEach((s, i) => {
      assert.deepEqual(s.numbers.map((n) => n.text), [`${i + 1} / ${r.pages}`], `sheet ${i + 1}`)
      const box = s.h - 15 * PT
      assert.ok(s.numbers[0].y1 <= box + 6 && s.numbers[0].y1 >= box - 8, `sheet ${i + 1}: number ends at ${s.numbers[0].y1.toFixed(1)}pt, box ${box.toFixed(1)}pt`)
    })
  })
}

await check('showPageNumbers off: nothing is drawn, and the sheets are the same', async () => {
  const r = await printed(TEXT_DOC, { showPageNumbers: false })
  assert.equal(r.sheets.length, r.pages)
  r.sheets.forEach((s, i) => assert.deepEqual(s.numbers, [], `sheet ${i + 1}`))
})

await check('the numbers are only there while printing: afterprint takes them out of the page', async () => {
  await printed(TEXT_DOC, { showPageNumbers: true })
  assert.equal(await page.evaluate(() => document.querySelectorAll('[data-ddt-pn]').length), 0, 'left behind after the print')
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')))
  assert.ok((await page.evaluate(() => document.querySelectorAll('[data-ddt-pn]').length)) > 1, 'beforeprint marks the pages')
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')))
  assert.equal(await page.evaluate(() => document.querySelectorAll('[data-ddt-pn]').length), 0)
})

await check('with margin boxes (Chromium as it is) the library draws nothing: the browser prints the number in the margin', async () => {
  const r = await printed(TEXT_DOC, { showPageNumbers: true }, { margin: true })
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')))
  assert.equal(await page.evaluate(() => document.querySelectorAll('[data-ddt-pn]').length), 0)
  assert.equal(r.sheets.length, r.pages)
  r.sheets.forEach((s, i) => assert.deepEqual(s.numbers.map((n) => n.text), [`${i + 1} / ${r.pages}`], `sheet ${i + 1}`))
})

await check('with margin boxes the printed number stands where the screen draws it (same distance from the foot of the sheet, same right edge)', async () => {
  const r = await printed(TEXT_DOC, { showPageNumbers: true }, { margin: true })
  // the screen: the number of the first page, from the foot and the right edge of its sheet, in points
  const screen = await page.evaluate(() => {
    const pm = document.querySelector('.ProseMirror').getBoundingClientRect()
    const n = document.querySelector('.ddt-pagenum').getBoundingClientRect()
    const m = window.ed.getLayout()
    const mmPx = 96 / 25.4
    const pageHeightPx = (m.size === 'Letter' ? 279.4 : 297) * mmPx
    return { fromFoot: (pm.top + pageHeightPx - (n.top + n.bottom) / 2) * 0.75, fromRight: (pm.right - n.right) * 0.75 }
  })
  r.sheets.forEach((s, i) => {
    const [n] = s.numbers
    const fromFoot = s.h - (n.y0 + n.y1) / 2
    assert.ok(Math.abs(fromFoot - screen.fromFoot) < 3, `sheet ${i + 1}: printed ${fromFoot.toFixed(1)}pt above the foot of the sheet, screen ${screen.fromFoot.toFixed(1)}pt`)
    assert.ok(Math.abs(s.w - n.x1 - screen.fromRight) < 3, `sheet ${i + 1}: printed ${(s.w - n.x1).toFixed(1)}pt from the right edge of the sheet, screen ${screen.fromRight.toFixed(1)}pt`)
  })
})

await q.finish()
