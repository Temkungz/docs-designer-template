// QA: a page break that falls between two rows of a table, as the print job gets it. Firefox takes no break after such a spacer row
// when it is drawn as a block (the rows then run over the footer and the next sheet, and a blank sheet is left), so there the row stays a row;
// the other engines keep the block. In every engine the header and the footer of a sheet must stand in that row at the width of the text area.
// Only what print media shows is checked here: Playwright cannot write a PDF with Firefox, so the sheets themselves were checked by hand.
// Run: node tests/browser/qa/print-row-break.spec.mjs   (DDT_BROWSER=firefox is the case the check is for)
import assert from 'node:assert/strict'
import { createQa, makeDoc } from './_qa.mjs'
import { browserName } from '../_shared/harness.mjs'

const q = await createQa('print-row-break')
const { page, check, mount } = q

const text = (t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })
const row = (i) => ({ type: 'tableRow', content: [0, 1, 2].map((c) => ({ type: 'tableCell', content: [text(`r${i} c${c}`)] })) })
const table = { type: 'table', content: Array.from({ length: 90 }, (_, i) => row(i)) }
const hfDoc = (content) => {
  const doc = makeDoc([])
  doc.content.content = content
  const one = (t) => ({ default: { type: 'doc', content: [text(t)] } })
  doc.headerFooter = { header: one('Head'), footer: one('Foot') }
  return doc
}

/** Fires `beforeprint`, switches to print media and reads every spacer row of what would be printed. */
const printedRows = async () => {
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')))
  await page.emulateMedia({ media: 'print' })
  const found = await page.evaluate(() => {
    const pm = document.querySelector('.ddt-pcdoc .ProseMirror')
    const area = pm.getBoundingClientRect()
    return [...pm.querySelectorAll('tr.ddt-pagebreak:not([data-ddt-end])')].map((tr) => {
      const cell = tr.querySelector(':scope>td')
      const rowRect = tr.getBoundingClientRect()
      return {
        display: getComputedStyle(tr).display,
        ended: !!tr.previousElementSibling?.hasAttribute('data-ddt-end'),
        cellPosition: getComputedStyle(cell).position,
        cellOffset: cell.getBoundingClientRect().left - rowRect.left,
        boxes: [...cell.querySelectorAll(':scope>.ddt-hf-printed')].map((box) => {
          const r = box.getBoundingClientRect()
          return { left: r.left - area.left, width: r.width - area.width, top: r.top - rowRect.top }
        }),
      }
    })
  })
  await page.emulateMedia({ media: 'screen' })
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')))
  return found
}

const verify = (rows) => {
  assert.ok(rows.length >= 2, `spacer rows: ${rows.length}`)
  for (const [i, r] of rows.entries()) {
    assert.equal(r.display, browserName === 'firefox' ? 'table-row' : 'block', `row ${i}: display`)
    assert.equal(r.ended, browserName === 'chromium', `row ${i}: an empty row ends the sheet before it (Chrome only)`)
    assert.equal(r.boxes.length, 2, `row ${i}: header and footer`)
    for (const [b, box] of r.boxes.entries()) {
      assert.ok(Math.abs(box.left) < 2 && Math.abs(box.width) < 2, `row ${i} box ${b}: off the text area by ${box.left}px, ${box.width}px`)
    }
    assert.ok(r.boxes[0].top >= -1 && r.boxes[0].top < 100, `row ${i}: header ${r.boxes[0].top}px below the row`)
    if (browserName === 'firefox') {
      assert.equal(r.cellPosition, 'relative', `row ${i}: the cell does not hold its boxes`)
      assert.ok(Math.abs(r.cellOffset) < 2, `row ${i}: the cell starts ${r.cellOffset}px into the row`)
    }
  }
}

await check('a table on the page: the break between rows stays usable in print, with the header and footer in it', async () => {
  await mount(hfDoc([text('Before'), table, text('After')]))
  verify(await printedRows())
})

await check('a table in a quote: the line of the quote does not push the spacer cell aside', async () => {
  await mount(hfDoc([text('Before'), { type: 'blockquote', content: [table] }, text('After')]))
  verify(await printedRows())
})

await q.finish()
