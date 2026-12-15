// Regressions found by the M5 review that need a real browser. Run: node tests/browser/regressions.spec.mjs
import assert from 'node:assert/strict'
import { launch, makeDoc, thaiParagraph, pageInvariant, waitForFocus } from './_shared/harness.mjs'
import { bundleStandalone, openBlankPage } from './_shared/bundles.mjs'

const browser = await launch()
const { page, errors } = await openBlankPage(browser)
await page.addScriptTag({ content: await bundleStandalone() })
await page.evaluate(() => {
  window.DDT = window.DocsDesignerTemplate
})
let failures = 0
const check = async (name, fn) => {
  try {
    await fn()
    console.log('  ok  -', name)
  } catch (e) {
    failures++
    console.log('  FAIL-', name, '\n      ', e.message)
  }
}
const settle = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))))

await check('an editor created while display:none paginates by itself once it becomes visible', async () => {
  const doc = makeDoc(Array.from({ length: 80 }, (_, i) => thaiParagraph(i, 40)))
  await page.evaluate((doc) => {
    const app = document.getElementById('app')
    app.style.display = 'none'
    window.ed = DDT.createDocumentEditor({ element: app, value: doc })
  }, doc)
  await settle()
  assert.equal(await page.evaluate(() => window.ed.getPageCount()), 1, 'hidden: nothing to measure yet')
  await page.evaluate(() => {
    document.getElementById('app').style.display = ''
  })
  await settle()
  const pages = await page.evaluate(() => window.ed.getPageCount())
  assert.ok(pages > 3, `expected several pages after showing, got ${pages}`)
  const inv = await page.evaluate(pageInvariant)
  assert.deepEqual([inv.bad, inv.overflow], [[], 0], JSON.stringify(inv).slice(0, 300))
  await page.evaluate(() => window.ed.destroy())
})

await check('setValue is not undoable in the real browser either (Ctrl+Z keeps the loaded text)', async () => {
  await page.evaluate(() => {
    window.ed = DDT.createDocumentEditor({ element: document.getElementById('app') })
    window.ed.setValue({
      version: 'doc@1',
      layout: { size: 'A4', marginsMm: { top: 20, right: 20, bottom: 20, left: 20 }, lineHeight: 1.3 },
      content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'loaded text' }] }] },
    })
    window.ed.focus()
  })
  await waitForFocus(page)
  await page.keyboard.press('Control+z')
  await settle()
  assert.match(JSON.stringify(await page.evaluate(() => window.ed.getValue())), /loaded text/)
  await page.evaluate(() => window.ed.destroy())
})

await check('<docs-designer-template ruler> written BEFORE the script still shows the ruler (standalone)', async () => {
  const shown = await page.evaluate(async () => {
    const el = document.createElement('docs-designer-template')
    el.setAttribute('ruler', '')
    document.body.append(el)
    // registerRuler runs "late": simulate by clearing and registering again
    DDT.registerRuler(null)
    el.ruler = false
    el.ruler = true
    await new Promise((r) => setTimeout(r, 50))
    const before = el.querySelector('.ddt-ruler') !== null
    DDT.registerRuler(DDT.createRuler)
    await new Promise((r) => setTimeout(r, 50))
    const after = el.querySelector('.ddt-ruler') !== null
    el.remove()
    return { before, after }
  })
  assert.deepEqual(shown, { before: false, after: true })
})

await check('a page break never becomes a table row inside a merged cell: the rows it covers stay in their columns (B15)', async () => {
  // A table (header row, one row whose first cell spans two rows, one more row) placed after `lines` short paragraphs. Sweeping `lines`
  // moves the page edge through the table, so some value puts the edge between the two rows the merged cell covers.
  const cell = (text, attrs = {}) => ({ type: 'tableCell', attrs, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
  const table = {
    type: 'table',
    content: [
      { type: 'tableRow', content: ['A', 'B', 'C'].map((t) => ({ ...cell(t), type: 'tableHeader' })) },
      { type: 'tableRow', content: [cell('merged', { rowspan: 2 }), cell('b1'), cell('c1')] },
      { type: 'tableRow', content: [cell('b2'), cell('c2')] },
    ],
  }
  let cutInside = 0
  let tablesSplitByAPageBreak = 0
  for (let lines = 28; lines <= 40; lines++) {
    const doc = makeDoc([...Array.from({ length: lines }, (_, i) => `line ${i + 1}`), table, 'after'])
    await page.evaluate((doc) => {
      window.ed?.destroy()
      window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc })
    }, doc)
    await settle()
    const seen = await page.evaluate(() => {
      // Since 0.17.5 the merged cell itself can be cut where a page ends (the break is inside the cell, not a row of the table);
      // a spacer ROW between the rows it covers would shift the rows below it one column to the left.
      const spacers = [...document.querySelectorAll('.ProseMirror table tr.ddt-pagebreak')]
      const spans = [...document.querySelectorAll('.ProseMirror table td[rowspan], .ProseMirror table th[rowspan]')]
      const cut = spacers.filter((sp) => {
        const s = sp.getBoundingClientRect()
        return spans.some((c) => {
          const r = c.getBoundingClientRect()
          return s.top > r.top + 1 && s.top < r.bottom - 1
        })
      }).length
      // Every real row must start at the left edge of the table or right after the merged cell, never shifted into its column.
      const rows = [...document.querySelectorAll('.ProseMirror table tr:not(.ddt-pagebreak)')]
      const lefts = rows.map((r) => [...r.children].map((c) => Math.round(c.getBoundingClientRect().left)))
      const third = lefts[2]
      return { cut, spacers: spacers.length, lefts: third, secondRowLeft: lefts[1] }
    })
    cutInside += seen.cut
    tablesSplitByAPageBreak += await page.evaluate(() => (document.querySelector('.ProseMirror table .ddt-pagebreak') ? 1 : 0))
    // Row 3 has two cells: they sit in the 2nd and 3rd column, i.e. where row 2's 2nd and 3rd cells sit.
    assert.deepEqual(seen.lefts, seen.secondRowLeft.slice(1), `lines=${lines}: the last row is shifted`)
  }
  assert.equal(cutInside, 0, 'a page break row was drawn inside the merged cell')
  assert.ok(tablesSplitByAPageBreak > 0, 'the sweep never put a page break in the table, so it proved nothing')
  await page.evaluate(() => window.ed.destroy())
})

await check('no page errors', async () => {
  assert.deepEqual(errors, [])
})

await browser.close()
if (failures) {
  console.log(`\n${failures} failing`)
  process.exit(1)
}
console.log('\nregressions browser checks passed')
