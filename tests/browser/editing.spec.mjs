// Editing behaviour with real keyboard input, tables, lists, headings. Run: node tests/browser/editing.spec.mjs
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { launch, newPage, makeDoc, thaiParagraph, root, pageInvariant } from './_shared/harness.mjs'

const screens = join(root, 'tests/browser/__screens__')
mkdirSync(screens, { recursive: true })
const browser = await launch()
const { page, errors } = await newPage(browser)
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
const settle = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 30)))))
const mount = (doc, opts = {}) =>
  page.evaluate(
    ({ doc, opts }) => {
      window.ed?.destroy()
      window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc, ...opts })
      window.ed.layoutNow()
    },
    { doc, opts },
  )
const invariant = () => page.evaluate(pageInvariant)

await check('typing Thai at the end of a long document keeps the page invariant', async () => {
  await mount(makeDoc(Array.from({ length: 8 }, (_, i) => thaiParagraph(i, 80))))
  await page.evaluate(() => window.ed.focus())
  await page.keyboard.press('Control+End')
  await page.keyboard.type('\u0e40\u0e1e\u0e34\u0e48\u0e21\u0e02\u0e49\u0e2d\u0e04\u0e27\u0e32\u0e21\u0e43\u0e2b\u0e21\u0e48\u0e17\u0e49\u0e32\u0e22\u0e40\u0e2d\u0e01\u0e2a\u0e32\u0e23\u0e40\u0e1e\u0e37\u0e48\u0e2d\u0e17\u0e14\u0e2a\u0e2d\u0e1a\u0e01\u0e32\u0e23\u0e1e\u0e34\u0e21\u0e1e\u0e4c\u0e20\u0e32\u0e29\u0e32\u0e44\u0e17\u0e22 ', { delay: 5 })
  await page.keyboard.press('Enter')
  for (let i = 0; i < 6; i++) await page.keyboard.type(thaiParagraph(50 + i, 40), { delay: 0 })
  await settle()
  const r = await invariant()
  assert.deepEqual(r.bad, [])
  assert.equal(r.overflow, 0, 'text overflowed into a bottom margin')
  assert.equal(r.spacers, r.pages - 1)
})

await check('typing in the middle of a paragraph that straddles a page break', async () => {
  await mount(makeDoc(Array.from({ length: 6 }, (_, i) => thaiParagraph(i, 80))))
  // Put the caret in the first paragraph and type enough text to push every break down
  await page.evaluate(() => {
    window.ed.tiptap.commands.focus('start')
  })
  const pagesBefore = await page.evaluate(() => window.ed.getPageCount())
  for (let k = 0; k < 4; k++) {
    await page.keyboard.type('\u0e1e\u0e34\u0e21\u0e1e\u0e4c\u0e41\u0e17\u0e23\u0e01\u0e01\u0e25\u0e32\u0e07\u0e22\u0e48\u0e2d\u0e2b\u0e19\u0e49\u0e32 ' + '\u0e17\u0e14\u0e2a\u0e2d\u0e1a '.repeat(30), { delay: 0 })
    await settle()
    const r = await invariant()
    assert.deepEqual(r.bad, [], `iteration ${k}`)
    assert.equal(r.overflow, 0, `iteration ${k} overflow`)
  }
  const pagesAfter = await page.evaluate(() => window.ed.getPageCount())
  assert.ok(pagesAfter >= pagesBefore)
})

await check('undo/redo work across pagination and restore the exact document', async () => {
  const doc = makeDoc(Array.from({ length: 5 }, (_, i) => thaiParagraph(i, 60)))
  await mount(doc)
  const before = JSON.stringify(await page.evaluate(() => window.ed.getValue().content))
  await page.evaluate(() => window.ed.focus())
  await page.keyboard.press('Control+End')
  await page.keyboard.type('\u0e02\u0e49\u0e2d\u0e04\u0e27\u0e32\u0e21\u0e17\u0e35\u0e48\u0e08\u0e30\u0e16\u0e39\u0e01\u0e22\u0e01\u0e40\u0e25\u0e34\u0e01', { delay: 0 })
  await settle()
  const during = JSON.stringify(await page.evaluate(() => window.ed.getValue().content))
  assert.notEqual(during, before)
  await page.keyboard.press('Control+z')
  await settle()
  const after = JSON.stringify(await page.evaluate(() => window.ed.getValue().content))
  assert.equal(after, before)
  await page.keyboard.press('Control+Shift+z')
  await settle()
  assert.equal(JSON.stringify(await page.evaluate(() => window.ed.getValue().content)), during)
})

await check('a heading is never stranded alone at the bottom of a page', async () => {
  // fill most of page 1, then a heading, then paragraphs: heading must travel with the next paragraph
  for (const filler of [38, 39, 40, 41, 42, 43, 44]) {
    const blocks = [
      ...Array.from({ length: filler }, (_, i) => `\u0e1a\u0e23\u0e23\u0e17\u0e31\u0e14\u0e17\u0e35\u0e48 ${i + 1} \u0e02\u0e2d\u0e07\u0e02\u0e49\u0e2d\u0e04\u0e27\u0e32\u0e21\u0e40\u0e15\u0e34\u0e21\u0e2b\u0e19\u0e49\u0e32`),
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '\u0e2b\u0e31\u0e27\u0e02\u0e49\u0e2d\u0e17\u0e35\u0e48\u0e15\u0e49\u0e2d\u0e07\u0e2d\u0e22\u0e39\u0e48\u0e01\u0e31\u0e1a\u0e22\u0e48\u0e2d\u0e2b\u0e19\u0e49\u0e32\u0e16\u0e31\u0e14\u0e44\u0e1b' }] },
      thaiParagraph(0, 40),
    ]
    await mount(makeDoc(blocks))
    const info = await page.evaluate(() => {
      const pm = document.querySelector('.ProseMirror')
      const h = pm.querySelector('h2')
      const sp = [...pm.querySelectorAll('.ddt-pagebreak')]
      const hb = h.getBoundingClientRect()
      const next = h.nextElementSibling.getBoundingClientRect()
      // the heading and the first line of the next paragraph must be on the same page => no spacer between their tops
      const between = sp.filter((s) => {
        const r = s.getBoundingClientRect()
        return r.top >= hb.bottom - 1 && r.top <= next.top + 1
      })
      return { between: between.length }
    })
    assert.equal(info.between, 0, `filler=${filler}: spacer between heading and its paragraph`)
  }
})

await check('lists and tables paginate; table rows break between rows, page invariant holds', async () => {
  const row = (n) => ({
    type: 'tableRow',
    content: [0, 1].map((c) => ({ type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: `\u0e41\u0e16\u0e27 ${n} \u0e0a\u0e48\u0e2d\u0e07 ${c} ` + '\u0e02\u0e49\u0e2d\u0e21\u0e39\u0e25\u0e17\u0e14\u0e2a\u0e2d\u0e1a '.repeat(6) }] }] })),
  })
  const li = (n) => ({ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: `\u0e23\u0e32\u0e22\u0e01\u0e32\u0e23\u0e17\u0e35\u0e48 ${n} ` + '\u0e02\u0e49\u0e2d\u0e04\u0e27\u0e32\u0e21 '.repeat(10) }] }] })
  const doc = makeDoc([
    thaiParagraph(0, 30),
    { type: 'bulletList', content: Array.from({ length: 25 }, (_, i) => li(i + 1)) },
    { type: 'table', content: Array.from({ length: 40 }, (_, i) => row(i + 1)) },
    { type: 'orderedList', content: Array.from({ length: 25 }, (_, i) => li(i + 1)) },
    thaiParagraph(1, 30),
  ])
  await mount(doc)
  await settle()
  const r = await invariant()
  assert.ok(r.pages >= 4, `pages=${r.pages}`)
  assert.deepEqual(r.bad, [])
  assert.equal(r.overflow, 0)
  await page.screenshot({ path: join(screens, 'editing-table-lists.png') })
})

await check('value round-trips: text preserved and getValue -> setValue -> getValue is stable (ids included)', async () => {
  const doc = makeDoc(Array.from({ length: 4 }, (_, i) => thaiParagraph(i, 40)))
  await mount(doc)
  const out = await page.evaluate((doc) => {
    window.ed.setValue(doc)
    const first = window.ed.getValue()
    window.ed.setValue(first)
    return { first, second: window.ed.getValue() }
  }, doc)
  const texts = (c) => c.content.map((p) => p.content.map((t) => t.text).join(''))
  assert.deepEqual(texts(out.first.content), texts(doc.content))
  assert.deepEqual(out.first, out.second)
  assert.deepEqual(out.first.layout, doc.layout)
})

await check('setLayout re-paginates (narrower margins -> fewer pages) and fires onLayoutChange', async () => {
  await mount(makeDoc(Array.from({ length: 12 }, (_, i) => thaiParagraph(i, 90))))
  const res = await page.evaluate(() => {
    let fired = 0
    window.ed.destroy()
    window.ed = DDT.createDocumentEditor({
      element: document.getElementById('app'),
      value: { version: 'doc@1', layout: { size: 'A4', marginsMm: { top: 25.4, right: 50.8, bottom: 25.4, left: 50.8 }, lineHeight: 1.5 }, content: { type: 'doc', content: Array.from({ length: 12 }, (_, i) => ({ type: 'paragraph', content: [{ type: 'text', text: '\u0e22\u0e48\u0e2d\u0e2b\u0e19\u0e49\u0e32 ' + '\u0e02\u0e49\u0e2d\u0e04\u0e27\u0e32\u0e21\u0e17\u0e14\u0e2a\u0e2d\u0e1a\u0e01\u0e32\u0e23\u0e41\u0e1a\u0e48\u0e07\u0e2b\u0e19\u0e49\u0e32 '.repeat(80) + i }] })) } },
      onLayoutChange: () => fired++,
    })
    window.ed.layoutNow()
    const wide = window.ed.getPageCount()
    window.ed.setLayout({ marginsMm: { left: 12.7, right: 12.7 }, lineHeight: 1.15 })
    window.ed.layoutNow()
    return { wide, narrow: window.ed.getPageCount(), fired, layout: window.ed.getLayout() }
  })
  assert.ok(res.narrow < res.wide, `wide=${res.wide} narrow=${res.narrow}`)
  assert.equal(res.fired, 1)
  assert.equal(res.layout.marginsMm.left, 12.7)
  assert.equal(res.layout.marginsMm.top, 25.4)
  const r = await invariant()
  assert.deepEqual(r.bad, [])
})

await check('no page errors', async () => {
  assert.deepEqual(errors, [])
})

await browser.close()
if (failures) {
  console.log(`\n${failures} failing`)
  process.exit(1)
}
console.log('\nediting browser checks passed')
