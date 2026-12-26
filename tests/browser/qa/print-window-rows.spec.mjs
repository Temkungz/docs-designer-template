// QA: the rows of a table that the print copy shows through windows (src/core/print-copy.ts). Firefox prints the line of a cell thinner than it draws it,
// so its rows came out lower on paper than on screen, and after a few sheets the first lines of a window stood above it and were lost. There every row of
// such a table must carry its screen height; the other engines keep their rows as they are. Only what print media shows is checked here: Playwright cannot
// write a PDF with Firefox, so the sheets themselves were checked by hand.
// Run: node tests/browser/qa/print-window-rows.spec.mjs   (DDT_BROWSER=firefox is the case the check is for)
import assert from 'node:assert/strict'
import { createQa, makeDoc } from './_qa.mjs'
import { browserName } from '../_shared/harness.mjs'

const q = await createQa('print-window-rows')
const { page, check, mount } = q

const p = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })
const cell = (content, attrs) => ({ type: 'tableCell', content, ...(attrs ? { attrs } : {}) })
const row = (...cells) => ({ type: 'tableRow', content: cells })
// pairs of rows tied by a merged first cell, over several pages
const table = {
  type: 'table',
  content: Array.from({ length: 45 }, (_, i) => [row(cell([p(`group ${i}`)], { rowspan: 2 }), cell([p(`a ${i}`)])), row(cell([p(`b ${i}`)]))]).flat(),
}
const docOf = (withHf) => {
  const doc = makeDoc([])
  doc.content.content = [p('Before'), table, p('After')]
  if (withHf) {
    const one = (text) => ({ default: { type: 'doc', content: [p(text)] } })
    doc.headerFooter = { header: one('Head'), footer: one('Foot') }
  }
  return doc
}

/** Fires `beforeprint`, switches to print media and compares the rows of every window with the rows of the table on screen. */
const windows = async () => {
  const screen = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.ddt-host .ProseMirror > table[data-ddt-split] tr')]
    // (rows tied by a merged cell already carry a height on screen)
    return rows.map((tr) => ({ spacer: tr.classList.contains('ddt-pagebreak'), set: tr.style.height, height: tr.getBoundingClientRect().height }))
  })
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')))
  await page.emulateMedia({ media: 'print' })
  const printed = await page.evaluate(() =>
    [...document.querySelectorAll('.ddt-pcdoc .ProseMirror > div[style*="overflow"] table')].map((t) =>
      [...t.querySelectorAll('tr')].map((tr) => ({ set: tr.style.height, height: tr.getBoundingClientRect().height })),
    ),
  )
  await page.emulateMedia({ media: 'screen' })
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')))
  return { screen, printed }
}

const verify = ({ screen, printed }) => {
  assert.ok(printed.length >= 2, `windows: ${printed.length}`)
  for (const [w, rows] of printed.entries()) {
    assert.equal(rows.length, screen.length, `window ${w}: rows`)
    for (const [i, r] of rows.entries()) {
      if (screen[i].spacer) continue
      if (browserName === 'firefox') {
        assert.ok(Math.abs(parseFloat(r.set) - screen[i].height) < 0.1, `window ${w} row ${i}: height "${r.set}", on screen ${screen[i].height}px`)
        assert.ok(Math.abs(r.height - screen[i].height) < 0.5, `window ${w} row ${i}: ${r.height}px in print, ${screen[i].height}px on screen`)
      } else assert.equal(r.set, screen[i].set, `window ${w} row ${i}: the height of the row was changed`)
    }
  }
}

await check('a table with merged cells over several pages: its rows in the print windows', async () => {
  await mount(docOf(false))
  verify(await windows())
})

await check('the same with a header and a footer', async () => {
  await mount(docOf(true))
  verify(await windows())
})

await q.finish()
