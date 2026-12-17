// QA: a click at the end of the line before a page break puts the caret next to what was clicked.
// One document position is both the end of the last line of a page and the start of the first line of the next page. The caret used to be
// drawn at the start of the next page whatever was clicked; now the side of the click is remembered until the caret moves.
// Run: node tests/browser/qa/click-side.spec.mjs
import assert from 'node:assert/strict'
import { createQa, makeDoc, thaiParagraph } from './_qa.mjs'

const q = await createQa('click-side', { width: 1300, height: 1000 })
const { page, check, settle, mount } = q

const words = Array.from({ length: 700 }, (_, i) => 'word' + i).join(' ')
const big = (text, pt) => ({ type: 'paragraph', content: [{ type: 'text', text, marks: [{ type: 'textStyle', attrs: { fontSize: pt } }] }] })

/** Scrolls so that the document y is `at` px below the top of the window, and returns the window y of that spot. */
const scrollTo = async (docY, at = 300) => {
  await page.evaluate(([y, a]) => window.scrollTo(0, y - a), [docY, at])
  await page.waitForTimeout(80)
  return page.evaluate(() => window.scrollY)
}

/** The state of the caret: the text it is in, the plugin's remembered side, and where the caret is drawn (document y of its top). */
const caret = () =>
  page.evaluate(() => {
    const s = getSelection()
    const n = s.anchorNode
    const r = s.getRangeAt(0)
    let rect = [...r.getClientRects()][0]
    if (!rect && n.nodeType === 1) {
      // the caret sits between children of a paragraph: it is drawn where the next one starts (the end of the last one at the end)
      const next = n.childNodes[s.anchorOffset]
      if (next) {
        const rr = document.createRange()
        const tn = next.nodeType === 3 ? next : document.createTreeWalker(next, NodeFilter.SHOW_TEXT).nextNode()
        if (tn) {
          rr.setStart(tn, 0)
          rr.setEnd(tn, 1)
          rect = rr.getBoundingClientRect()
        }
      }
    }
    const view = window.ed.tiptap.view
    const pl = view.state.plugins.find((p) => String(p.key).startsWith('ddtPagination'))
    return {
      text: n.nodeType === 3 ? n.data : null,
      offset: s.anchorOffset,
      length: n.nodeType === 3 ? n.length : null,
      node: n.nodeName + (n.nodeType === 1 ? ':' + [...n.childNodes].map((c) => (c.nodeType === 3 ? 't' : c.className.split(' ')[0])).join(',') : ''),
      top: rect ? rect.top + window.scrollY : null,
      head: view.state.selection.head,
      upstream: pl.getState(view.state).upstream,
    }
  })

/** The first page-break spacer inside a line, where it is in the document and its top. */
const widget = () =>
  page.evaluate(() => {
    const view = window.ed.tiptap.view
    const w = view.dom.querySelector('.ddt-pb-line')
    const parent = w.parentNode
    const pos = view.posAtDOM(parent, Array.prototype.indexOf.call(parent.childNodes, w))
    return { pos, top: w.getBoundingClientRect().top + window.scrollY, bottom: w.getBoundingClientRect().bottom + window.scrollY }
  })

/** Document rectangle of the character that ends right before the spacer. */
const lastCharBeforeWidget = () =>
  page.evaluate(() => {
    const w = document.querySelector('.ProseMirror .ddt-pb-line')
    let n = w.previousSibling
    while (n && !n.textContent) n = n.previousSibling
    const tn = n.nodeType === 3 ? n : document.createTreeWalker(n, NodeFilter.SHOW_TEXT).lastChild()
    const r = document.createRange()
    r.setStart(tn, tn.data.length - 1)
    r.setEnd(tn, tn.data.length)
    const b = r.getBoundingClientRect()
    return { left: b.left, right: b.right, top: b.top + window.scrollY, bottom: b.bottom + window.scrollY }
  })

/** Document rectangle of the first character after the spacer (the first character of the next page). */
const firstCharAfterWidget = () =>
  page.evaluate(() => {
    const w = document.querySelector('.ProseMirror .ddt-pb-line')
    let n = w.nextSibling
    while (n && !n.textContent) n = n.nextSibling
    const tn = n.nodeType === 3 ? n : document.createTreeWalker(n, NodeFilter.SHOW_TEXT).nextNode()
    const r = document.createRange()
    r.setStart(tn, 0)
    r.setEnd(tn, 1)
    const b = r.getBoundingClientRect()
    return { left: b.left, right: b.right, top: b.top + window.scrollY, bottom: b.bottom + window.scrollY }
  })

await check('a click to the right of the last line of a page keeps the caret on that line', async () => {
  await mount(makeDoc([{ type: 'paragraph', content: [{ type: 'text', text: words }] }], { size: 'A4' }))
  await settle()
  const ch = await lastCharBeforeWidget()
  const w = await widget()
  const sy = await scrollTo(ch.top + 8)
  for (const dx of [5, 60]) {
    await page.mouse.click(ch.right + dx, ch.top + 8 - sy)
    await settle()
    const c = await caret()
    assert.equal(c.head, w.pos, `dx ${dx}: the caret is at the page break position`)
    assert.equal(c.upstream, w.pos, `dx ${dx}: the side is remembered`)
    assert.ok(c.top !== null && c.top < w.top, `dx ${dx}: the caret is drawn above the spacer (top ${c.top}, spacer ${w.top}) in ${c.node}:${c.offset}`)
  }
})

await check('a click on the first line of the next page keeps the caret there', async () => {
  const w = await widget()
  const next = await firstCharAfterWidget()
  const sy = await scrollTo(next.top + 8)
  await page.mouse.click(next.left + 1, next.top + 8 - sy)
  await settle()
  const c = await caret()
  assert.ok(c.top !== null && c.top >= w.bottom - 2, `caret drawn on the next page (top ${c.top}, spacer bottom ${w.bottom})`)
  assert.equal(c.upstream, null)
})

await check('the remembered side is dropped when the caret moves, and arrow keys still cross the break', async () => {
  const ch = await lastCharBeforeWidget()
  const w = await widget()
  const sy = await scrollTo(ch.top + 8)
  await page.mouse.click(ch.right + 5, ch.top + 8 - sy)
  await settle()
  assert.equal((await caret()).upstream, w.pos)
  await page.keyboard.press('ArrowRight')
  await settle()
  const after = await caret()
  assert.equal(after.upstream, null, 'forgotten once the caret moved')
  assert.ok(after.head > w.pos, 'the caret moved on')
  await page.keyboard.press('ArrowLeft')
  await settle()
  const back = await caret()
  assert.equal(back.head, w.pos)
  assert.equal(back.upstream, null)
})

await check('typing after the click goes to the end of the clicked line', async () => {
  await mount(makeDoc([{ type: 'paragraph', content: [{ type: 'text', text: words }] }], { size: 'A4' }))
  await settle()
  const ch = await lastCharBeforeWidget()
  const w = await widget()
  const sy = await scrollTo(ch.top + 8)
  await page.mouse.click(ch.right + 5, ch.top + 8 - sy)
  await settle()
  await page.keyboard.type('Q')
  await settle()
  const c = await caret()
  assert.equal(c.head, w.pos + 1)
  // wherever the layout puts the typed letter (the line may be full), the caret is drawn right behind it
  const q = await page.evaluate(() => {
    const walker = document.createTreeWalker(document.querySelector('.ProseMirror'), NodeFilter.SHOW_TEXT)
    let n
    while ((n = walker.nextNode())) {
      const i = n.data.indexOf('Q')
      if (i < 0) continue
      const r = document.createRange()
      r.setStart(n, i)
      r.setEnd(n, i + 1)
      return r.getBoundingClientRect().top + window.scrollY
    }
    return null
  })
  assert.ok(q !== null && c.top !== null && Math.abs(c.top - q) < 3, `caret top ${c.top} is on the line of the typed letter (${q})`)
})

await check('a click between an edit and the next layout puts the caret where it was clicked (the spacers follow the edit)', async () => {
  await mount(makeDoc([{ type: 'paragraph', content: [{ type: 'text', text: words }] }], { size: 'A4' }))
  await settle()
  const positions = () =>
    page.evaluate(() => {
      const v = window.ed.tiptap.view
      return [...v.dom.querySelectorAll('.ddt-pb-line')].map((w) => v.posAtDOM(w.parentNode, [...w.parentNode.childNodes].indexOf(w)))
    })
  const before = await positions()
  // hold the layout back, as an IME composition or a print preview does, then edit above the first page break
  await page.evaluate(() => {
    window.__held = []
    window.__raf = window.requestAnimationFrame
    window.requestAnimationFrame = (f) => window.__held.push(f)
  })
  await page.evaluate(() => window.ed.tiptap.commands.insertContentAt(10, 'ab'))
  const edited = await positions()
  assert.deepEqual(edited, before.map((p) => p + 2), 'the spacers moved with the text')
  const ch = await lastCharBeforeWidget()
  const sy = await scrollTo(ch.top + 8)
  await page.mouse.click(ch.right + 5, ch.top + 8 - sy)
  await page.waitForTimeout(60)
  const during = await positions()
  const state = await caret()
  await page.evaluate(() => {
    window.requestAnimationFrame = window.__raf
    const held = window.__held
    window.__held = []
    held.forEach((f) => f(performance.now()))
  })
  await settle()
  assert.deepEqual(during, edited, 'a mouse press did not put the spacers back where they were before the edit')
  assert.equal(state.head, edited[0], 'the caret is at the end of the clicked line')
})

await check('a very tall line: a click on the right half of a letter puts the caret next to that letter', async () => {
  // A page whose text width (111 mm, 420 px) holds an H of 400 pt in any font (at most 0.75 em, about 400 px) but not the H and the y beside it
  // (at least 1.1 em), so the y is on the next page whatever font the system has: the H is the last letter of its line. (On an A5 landscape
  // page the two letters fit side by side in the narrower fonts, e.g. Tahoma on a Mac, and the click then is not at a page end.)
  await mount(makeDoc([thaiParagraph(0, 20), big('Hy', 450)], { size: 'custom', widthMm: 151, heightMm: 148, marginsMm: { top: 20, right: 20, bottom: 20, left: 20 } }))
  await settle()
  const geo = await page.evaluate(() => {
    const p = [...document.querySelector('.ProseMirror').children].filter((e) => !e.classList.contains('ddt-pagebreak')).pop()
    const n = document.createTreeWalker(p, NodeFilter.SHOW_TEXT).nextNode()
    const r = document.createRange()
    r.setStart(n, 0)
    r.setEnd(n, 1)
    const b = r.getBoundingClientRect()
    return { left: b.left, right: b.right, top: b.top + window.scrollY, bottom: b.bottom + window.scrollY }
  })
  const sy = await scrollTo(geo.top, 200)
  const y = 500
  void sy
  for (const [name, fx, offset] of [['left', 0.25, 0], ['right', 0.8, 1]]) {
    await page.mouse.click(geo.left + (geo.right - geo.left) * fx, y)
    await settle()
    const c = await caret()
    assert.equal(c.text, 'H', `${name} half: the caret is in the letter H`)
    assert.equal(c.offset, offset, `${name} half: offset in H`)
  }
})

await q.finish()
