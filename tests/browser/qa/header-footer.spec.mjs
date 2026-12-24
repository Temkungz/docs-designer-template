// QA: header and footer of the pages (0.29.0, read only). The text of a page starts below the header and ends above the footer (like Word: the margin is
// a least distance), the footer stands at least 24 mm above the bottom edge, an empty header or footer takes no room, a document without one breaks its
// pages exactly as before, a different first page shows its own header, the page number field follows the page, and the layer of the screen is hidden in print (the printing itself: header-footer-print.spec.mjs).
// Run: node tests/browser/qa/header-footer.spec.mjs
import assert from 'node:assert/strict'
import { createQa } from './_qa.mjs'

const q = await createQa('header-footer')
const { page, check } = q

const T = (t, ...marks) => ({ type: 'text', text: t, ...(marks.length ? { marks } : {}) })
const P = (content, attrs) => ({ type: 'paragraph', ...(attrs ? { attrs } : {}), ...(content.length ? { content } : {}) })
const D = (...paras) => ({ type: 'doc', content: paras })
const words = (n, tag) => Array.from({ length: n }, (_, i) => `${tag}${i} lorem ipsum dolor sit amet`).join(' ')
const body = (n = 14) => ({ type: 'doc', content: Array.from({ length: n }, (_, i) => P([T(words(18, `P${i}-`))])) })
const layoutOf = (extra = {}) => ({ size: 'A4', marginsMm: { top: 20, right: 20, bottom: 20, left: 20 }, lineHeight: 1.3, ...extra })
const doc = (headerFooter, layout = {}, content = body()) => ({ version: 'doc@1', layout: layoutOf(layout), content, ...(headerFooter ? { headerFooter } : {}) })
const HEADER = { header: { default: D(P([T('Company report', { type: 'bold' })], { textAlign: 'right' })), first: D(P([T('Cover page')], { textAlign: 'center' })) } }
const FOOTER = { footer: { default: D(P([T('Page '), { type: 'pageNumber' }, T(' of '), { type: 'pageCount' }], { textAlign: 'center' })) } }

/** Mounts a document and measures it: where the text of every page starts and ends, the boxes of the header and footer, in mm from the top of their sheet. */
async function measure(value, options = {}) {
  return page.evaluate(
    ({ value, options }) => {
      window.ed?.destroy()
      window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value, ...options })
      window.ed.layoutNow()
      return window.__measure()
    },
    { value, options },
  )
}
await page.evaluate(() => {
  window.__measure = () => {
    const mm = 96 / 25.4
    const pm = document.querySelector('.ProseMirror')
    const cards = [...document.querySelectorAll('.ddt-pagecard')].map((c) => c.getBoundingClientRect())
    const pitch = cards.length > 1 ? cards[1].top - cards[0].top : 1122.5 + 38
    const top0 = cards[0].top
    const sheetOf = (y) => Math.max(0, Math.min(cards.length - 1, Math.floor((y - top0 + 2) / pitch)))
    const first = new Map()
    const last = new Map()
    const walker = document.createTreeWalker(pm, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent.trim() || n.parentElement.closest('.ddt-pagebreak')) continue
      const r = document.createRange()
      r.selectNodeContents(n)
      for (const rc of r.getClientRects()) {
        const p = sheetOf(rc.top)
        const from = (rc.top - top0 - p * pitch) / mm
        const to = (rc.bottom - top0 - p * pitch) / mm
        first.set(p, Math.min(first.get(p) ?? 1e9, from))
        last.set(p, Math.max(last.get(p) ?? -1e9, to))
      }
    }
    const boxes = [...document.querySelectorAll('.ddt-hf-layer > .ddt-hf-box')].map((b) => {
      const r = b.getBoundingClientRect()
      const p = sheetOf(r.top)
      return { kind: b.dataset.ddtHf, page: p + 1, text: b.textContent, top: (r.top - top0 - p * pitch) / mm, bottom: (r.bottom - top0 - p * pitch) / mm, left: (r.left - cards[0].left) / mm }
    })
    const breaks = [...document.querySelectorAll('.ddt-pagebreak[data-ddt-page]')].map((el) => Math.round(el.getBoundingClientRect().top - pm.getBoundingClientRect().top))
    return {
      pages: window.ed.getPageCount(),
      sheetMm: cards[0].height / mm,
      first: [...first.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v),
      last: [...last.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v),
      boxes,
      breaks,
      pad: getComputedStyle(pm).paddingTop,
    }
  }
})
const header = (m, p) => m.boxes.find((b) => b.kind === 'header' && b.page === p)
const footer = (m, p) => m.boxes.find((b) => b.kind === 'footer' && b.page === p)
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a.toFixed(2)} is not within ${tol} of ${b.toFixed(2)}`)

await check('a document without a header and footer: nothing is drawn, and an empty header and footer (or the feature off) break the pages the same way', async () => {
  const plain = await measure(doc(null))
  assert.equal(plain.boxes.length, 0)
  const empty = await measure(doc({ header: { default: D(P([])) }, footer: { default: D(P([T('')].slice(1))), first: D(P([])) } }))
  assert.equal(empty.boxes.length, 0)
  assert.deepEqual(empty.breaks, plain.breaks)
  assert.equal(empty.pad, plain.pad)
  const off = await measure(doc({ ...HEADER, ...FOOTER }), { headerFooter: false })
  assert.equal(off.boxes.length, 0)
  assert.deepEqual(off.breaks, plain.breaks)
  assert.equal(off.pad, plain.pad)
})

await check('a header stands 12.7 mm from the top; a small one does not move the text (the margin is a least distance); the footer stands at least 24 mm from the bottom', async () => {
  const none = await measure(doc(null))
  const m = await measure(doc({ ...HEADER, ...FOOTER }))
  const h = header(m, 1)
  near(h.top, 12.7, 0.2, 'header top')
  near(footer(m, 1).bottom, m.sheetMm - 24, 0.2, 'footer bottom')
  near(h.left, 20, 0.2, 'header left = left margin')
  // 12.7 + one 10pt line + 3 mm gap is 20.2 mm: the text moves by 0.2 mm, no more
  assert.ok(m.first[0] >= h.bottom + 2.5, `the text (${m.first[0]}) starts at least 3 mm below the header (${h.bottom})`)
  near(m.first[0], none.first[0], 1.5, 'a small header does not push the text down')
  assert.equal(m.pages, none.pages)
})

await check('a tall header pushes the text down, a tall footer pulls its end up, the text never touches either, on every page', async () => {
  const big = { type: 'textStyle', attrs: { fontSize: 24, color: '#1a56db' } }
  const tall = {
    header: { default: D(P([T('Company report', big, { type: 'bold' })]), P([T('Department of testing')]), P([T('Second line')])) },
    footer: { default: D(P([T('Confidential')]), P([T('Page '), { type: 'pageNumber' }, T(' / '), { type: 'pageCount' }], { textAlign: 'right' })) },
  }
  const none = await measure(doc(null))
  const m = await measure(doc(tall))
  assert.ok(m.pages >= none.pages, 'a header and a footer never make the document shorter')
  // Whether a page more is needed depends on how much room the last page had, and that depends on the engine's fonts (Firefox wraps the same text in more lines);
  // what must hold everywhere is checked for every page below.
  for (let p = 1; p <= m.pages; p++) {
    const h = header(m, p)
    const f = footer(m, p)
    assert.ok(h && f, `page ${p} has both`)
    assert.ok(m.first[p - 1] >= h.bottom + 2.9, `page ${p}: text starts at ${m.first[p - 1].toFixed(2)}, header ends at ${h.bottom.toFixed(2)}`)
    assert.ok(m.last[p - 1] <= f.top - 2.9, `page ${p}: text ends at ${m.last[p - 1].toFixed(2)}, footer starts at ${f.top.toFixed(2)}`)
    near(h.top, 12.7, 0.2, `page ${p} header top`)
    near(f.bottom, m.sheetMm - 24, 0.2, `page ${p} footer bottom`)
  }
})

await check('the distances are the layout\'s: headerDistanceMm / footerDistanceMm (the footer not closer than the least distance)', async () => {
  const m = await measure(doc({ ...HEADER, ...FOOTER }, { headerDistanceMm: 6, footerDistanceMm: 40 }))
  near(header(m, 1).top, 6, 0.2, 'header top')
  near(footer(m, 1).bottom, m.sheetMm - 40, 0.2, 'footer bottom at 40 mm')
  const low = await measure(doc({ ...HEADER, ...FOOTER }, { footerDistanceMm: 5 }))
  near(footer(low, 1).bottom, low.sheetMm - 24, 0.2, 'a footer asked for at 5 mm stands at 24')
  const own = await measure(doc({ ...HEADER, ...FOOTER }, { footerDistanceMm: 5 }), { headerFooterOptions: { footerMinDistanceMm: 0 } })
  near(footer(own, 1).bottom, own.sheetMm - 5, 0.2, 'the developer lowered the least distance')
})

await check('a different first page shows its own header on page 1 only; the first footer is empty here, so page 1 has none', async () => {
  const m = await measure(doc({ ...HEADER, ...FOOTER }, { differentFirstPage: true }))
  assert.equal(header(m, 1).text, 'Cover page')
  assert.equal(header(m, 2).text, 'Company report')
  assert.equal(footer(m, 1), undefined)
  assert.equal(footer(m, 2).text, 'Page 2 of ' + m.pages)
  // the room is the same on every page (one geometry), the text of page 1 starts where it would with the header of the other pages
  const same = await measure(doc({ ...HEADER, ...FOOTER }))
  assert.equal(m.pages, same.pages)
  const on = await page.evaluate(() => {
    window.ed.setLayout({ differentFirstPage: false })
    window.ed.layoutNow()
    return window.__measure()
  })
  assert.equal(header(on, 1).text, 'Company report')
  assert.equal(footer(on, 1).text, 'Page 1 of ' + on.pages)
})

await check('the page number and page count fields follow the page and the page count, also while typing makes a page', async () => {
  const m = await measure(doc({ ...FOOTER }, {}, body(6)))
  for (let p = 1; p <= m.pages; p++) assert.equal(footer(m, p).text, `Page ${p} of ${m.pages}`)
  const grown = await page.evaluate(() => {
    const { tiptap } = window.ed
    const para = { type: 'paragraph', content: [{ type: 'text', text: Array.from({ length: 400 }, (_, i) => `more${i} words here`).join(' ') }] }
    tiptap.chain().focus('end').insertContent(para).run()
    window.ed.layoutNow()
    return window.__measure()
  })
  assert.ok(grown.pages > m.pages)
  for (let p = 1; p <= grown.pages; p++) assert.equal(footer(grown, p).text, `Page ${p} of ${grown.pages}`)
})

await check('setHeaderFooter lays the pages out again: the text moves at once, and removing it brings the old breaks back', async () => {
  const before = await measure(doc(null))
  const tall = { header: { default: D(P([T('A', { type: 'textStyle', attrs: { fontSize: 40 } })]), P([T('B')]), P([T('C')])) } }
  const during = await page.evaluate((tall) => {
    window.ed.setHeaderFooter(tall)
    window.ed.layoutNow()
    return window.__measure()
  }, tall)
  assert.ok(during.first[0] > before.first[0] + 10, `the text moved down (${before.first[0].toFixed(1)} -> ${during.first[0].toFixed(1)})`)
  const after = await page.evaluate(() => {
    window.ed.setHeaderFooter(null)
    window.ed.layoutNow()
    return window.__measure()
  })
  assert.deepEqual(after.breaks, before.breaks)
  assert.equal(after.boxes.length, 0)
  assert.equal(after.pad, before.pad)
})

await check('a header that wraps on a narrow text area is as tall as it is there: a wider margin makes it grow and moves the text', async () => {
  const long = { header: { default: D(P([T('A rather long running header that needs the whole width of the text area to stay on one line, and wraps when it is narrower. '.repeat(2))])) } }
  const wide = await measure(doc(long, { marginsMm: { top: 20, right: 20, bottom: 20, left: 20 } }))
  const narrow = await page.evaluate(() => {
    window.ed.setLayout({ marginsMm: { top: 20, right: 70, bottom: 20, left: 70 } })
    window.ed.layoutNow()
    return window.__measure()
  })
  const hw = header(wide, 1)
  const hn = header(narrow, 1)
  assert.ok(hn.bottom - hn.top > hw.bottom - hw.top + 3, `taller when narrow (${(hw.bottom - hw.top).toFixed(1)} -> ${(hn.bottom - hn.top).toFixed(1)})`)
  assert.ok(narrow.first[0] >= hn.bottom + 2.9, 'the text is below the taller header')
})

await check('a size that changes later (a font that arrives) is measured again', async () => {
  const m = await measure(doc({ header: { default: D(P([T('Header')])) } }))
  const before = m.first[0]
  const after = await page.evaluate(async () => {
    document.querySelector('.ddt-root').style.setProperty('--ddt-hf-font-size', '40pt')
    await new Promise((r) => setTimeout(r, 300))
    window.ed.layoutNow()
    return window.__measure()
  })
  assert.ok(after.first[0] > before + 8, `the text moved down when the header grew (${before.toFixed(1)} -> ${after.first[0].toFixed(1)})`)
})

await check('nothing of it is printed yet: the layer is hidden in print, and the text is where the print rules put it', async () => {
  await measure(doc({ ...HEADER, ...FOOTER }))
  await page.emulateMedia({ media: 'print' })
  const shown = await page.evaluate(() => getComputedStyle(document.querySelector('.ddt-hf-layer')).display)
  await page.emulateMedia({ media: 'screen' })
  assert.equal(shown, 'none')
})

await check('the saved value has the header and footer, the layout settings, and nothing else new', async () => {
  const value = await page.evaluate(() => {
    window.ed?.destroy()
    window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: { version: 'doc@1', layout: { size: 'A4', marginsMm: { top: 20, right: 20, bottom: 20, left: 20 }, lineHeight: 1.3, differentFirstPage: true, footerDistanceMm: 30 }, content: { type: 'doc', content: [{ type: 'paragraph' }] }, headerFooter: { footer: { default: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'pageNumber' }] }] } } } } })
    return window.ed.getValue()
  })
  assert.deepEqual(Object.keys(value), ['version', 'layout', 'content', 'headerFooter'])
  assert.equal(value.layout.differentFirstPage, true)
  assert.equal(value.layout.footerDistanceMm, 30)
  assert.deepEqual(value.headerFooter.footer.default.content[0].content, [{ type: 'pageNumber' }])
})

await q.finish()
