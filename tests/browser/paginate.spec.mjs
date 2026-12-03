// Browser test for pagination (M2). Run: node tests/browser/paginate.spec.mjs
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { launch, newPage, makeDoc, thaiParagraph, root } from './_shared/harness.mjs'

const screens = join(root, 'tests/browser/__screens__')
mkdirSync(screens, { recursive: true })
const browser = await launch()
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

const { page, errors } = await newPage(browser)

async function mount(doc, opts = {}) {
  await page.evaluate(
    ({ doc, opts }) => {
      window.ed?.destroy()
      window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc, ...opts })
      window.ed.layoutNow()
    },
    { doc, opts },
  )
}

/** For every spacer, the first thing after it must start exactly at the top of a page's content area. */
async function geometry() {
  return page.evaluate(() => {
    const ed = window.ed
    const pm = document.querySelector('.ProseMirror')
    const m = ed.getLayout().marginsMm
    const px = (mm) => (mm * 96) / 25.4
    const pitch = px(297) + 24
    const originTop = pm.getBoundingClientRect().top + px(m.top)
    const spacers = [...pm.querySelectorAll('.ddt-pagebreak')]
    const tops = spacers.map((s) => {
      const r = s.getBoundingClientRect()
      return { spacerBottom: r.bottom - originTop, height: r.height }
    })
    return { pitch, tops, pages: ed.getPageCount(), contentH: px(297 - m.top - m.bottom), paperH: document.querySelector('.ddt-paper').getBoundingClientRect().height }
  })
}

await check('short document is one page, no spacers', async () => {
  await mount(makeDoc([thaiParagraph(0, 20)]))
  const g = await geometry()
  assert.equal(g.pages, 1)
  assert.equal(g.tops.length, 0)
})

await check('long document paginates; every page starts exactly at a page top', async () => {
  await mount(makeDoc(Array.from({ length: 30 }, (_, i) => thaiParagraph(i, 80))))
  const g = await geometry()
  assert.ok(g.pages >= 4, `expected >=4 pages, got ${g.pages}`)
  assert.equal(g.tops.length, g.pages - 1)
  g.tops.forEach((t, i) => {
    const expected = (i + 1) * g.pitch
    assert.ok(Math.abs(t.spacerBottom - expected) < 1.5, `break ${i}: spacer ends at ${t.spacerBottom.toFixed(1)} expected ${expected.toFixed(1)}`)
  })
  assert.ok(Math.abs(g.paperH - (g.pages * g.pitch - 24)) < 1.5)
  await page.screenshot({ path: join(screens, 'paginate-long.png'), fullPage: false })
})

await check('editing re-paginates (type many lines, page count grows then shrinks)', async () => {
  await mount(makeDoc([thaiParagraph(0, 20)]))
  const before = await page.evaluate(() => window.ed.getPageCount())
  await page.evaluate(() => {
    const ed = window.ed
    const para = (t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })
    ed.tiptap.commands.insertContentAt(ed.tiptap.state.doc.content.size, Array.from({ length: 60 }, (_, i) => para('\u0e1a\u0e23\u0e23\u0e17\u0e31\u0e14\u0e17\u0e35\u0e48 ' + i + ' ' + '\u0e17\u0e14\u0e2a\u0e2d\u0e1a\u0e01\u0e32\u0e23\u0e41\u0e1a\u0e48\u0e07\u0e2b\u0e19\u0e49\u0e32\u0e2d\u0e31\u0e15\u0e42\u0e19\u0e21\u0e31\u0e15\u0e34 '.repeat(8))))
    ed.layoutNow()
  })
  const grown = await page.evaluate(() => window.ed.getPageCount())
  assert.ok(grown > before, `grown=${grown} before=${before}`)
  await page.evaluate(() => {
    window.ed.tiptap.commands.setContent({ type: 'doc', content: [{ type: 'paragraph' }] }, false)
    window.ed.layoutNow()
  })
  assert.equal(await page.evaluate(() => window.ed.getPageCount()), 1)
})

await check('getValue() never contains layout spacers', async () => {
  await mount(makeDoc(Array.from({ length: 12 }, (_, i) => thaiParagraph(i, 80))))
  const json = JSON.stringify(await page.evaluate(() => window.ed.getValue()))
  assert.ok(!json.includes('ddt-pagebreak'))
  assert.ok(!json.includes('pagebreak'))
})

await check('justified paragraphs: the line before an in-paragraph page break is still justified', async () => {
  // Latin text with spaces: browsers only stretch spaces when justifying, Thai without spaces is not stretched
  const words = 'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua '
  await mount(makeDoc(Array.from({ length: 12 }, (_, i) => `Item ${i} ` + words.repeat(40))))
  const res = await page.evaluate(() => {
    const st = document.createElement('style')
    st.textContent = '.ProseMirror p{text-align:justify}'
    document.head.appendChild(st)
    window.ed.layoutNow()
    const pm = document.querySelector('.ProseMirror')
    const contentRight = pm.getBoundingClientRect().right - parseFloat(getComputedStyle(pm).paddingRight)
    const out = []
    for (const w of pm.querySelectorAll('.ddt-pb-line')) {
      let n = w.previousSibling
      while (n && !(n.nodeType === 3 && n.textContent.trim())) n = n.previousSibling
      if (!n) continue
      const r = document.createRange()
      r.selectNodeContents(n)
      const rects = [...r.getClientRects()]
      const last = rects[rects.length - 1]
      out.push(contentRight - last.right)
    }
    st.remove()
    return out
  })
  assert.ok(res.length >= 2, 'expected in-paragraph breaks')
  res.forEach((gap, i) => assert.ok(gap < 3, `break ${i}: line before break stops ${gap.toFixed(1)}px short of the right margin`))
})

await check('no page errors', async () => {
  assert.deepEqual(errors, [])
})

await browser.close()
if (failures) {
  console.log(`\n${failures} failing`)
  process.exit(1)
}
console.log('\nall pagination browser checks passed')
