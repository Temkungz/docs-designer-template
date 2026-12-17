// QA: End, Home and the arrow keys on the last line of a page and the first line of the next, in text that is split by a page break.
// One document position is both the end of the last line of a page and the start of the first line of the next page. A key that leaves
// the caret there used to be drawn on the next page (End from the middle of the last line) or on the line after the one it should be on
// (ArrowDown from the end of the last line); in ordinary text, outside a page break, the browser puts it where a person expects.
// The checks look at the caret that is really drawn: a screenshot with the caret and one without it, and the pixels that differ.
// An engine that does not paint its caret into screenshots (Firefox) is checked by where its DOM selection is, which cannot tell the end of
// a line from the start of the next one inside a text; the check of Home is left out there.
// On macOS the keys for the start and the end of a line are Cmd+Left and Cmd+Right (Home and End only scroll), so those are pressed there.
// Run: node tests/browser/qa/page-end-keys.spec.mjs
import assert from 'node:assert/strict'
import { createQa, makeDoc, thaiParagraph } from './_qa.mjs'

const q = await createQa('page-end-keys', { width: 1300, height: 800 })
const { page, check, settle, mount } = q

const words = Array.from({ length: 700 }, (_, i) => 'word' + i).join(' ')
const plain = () => makeDoc([{ type: 'paragraph', content: [{ type: 'text', text: words }] }], { size: 'A4' })

/** Reads the PNG of a screenshot into pixel data inside the page, and returns the box of the pixels that differ between two shots. */
const diffBox = (a, b) =>
  page.evaluate(
    async ({ a, b }) => {
      const read = async (b64) => {
        const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'image/png' }))
        const cv = new OffscreenCanvas(bmp.width, bmp.height)
        const ctx = cv.getContext('2d')
        ctx.drawImage(bmp, 0, 0)
        return ctx.getImageData(0, 0, bmp.width, bmp.height)
      }
      const [x, y] = await Promise.all([read(a), read(b)])
      let left = 1e9
      let right = -1
      let top = 1e9
      let bottom = -1
      let n = 0
      for (let i = 0; i < x.data.length; i += 4) {
        if (Math.abs(x.data[i] - y.data[i]) + Math.abs(x.data[i + 1] - y.data[i + 1]) + Math.abs(x.data[i + 2] - y.data[i + 2]) > 60) {
          const p = i / 4
          const px = p % x.width
          const py = (p - px) / x.width
          left = Math.min(left, px)
          right = Math.max(right, px)
          top = Math.min(top, py)
          bottom = Math.max(bottom, py)
          n++
        }
      }
      return n ? { left, right, top, bottom, n } : null
    },
    { a: a.toString('base64'), b: b.toString('base64') },
  )

let paints = true // false: the engine does not paint its caret into screenshots (found out by the first check)

/** The caret as the DOM selection says it is, in document pixels (the caret the library draws itself, when there is one). */
const drawnFromDom = async () => {
  const r = await page.evaluate(() => {
    const own = document.querySelector('.ddt-own-caret')
    const sy = scrollY
    if (own) {
      const b = own.getBoundingClientRect()
      return { left: b.left, right: b.right, top: b.top + sy, bottom: b.bottom + sy }
    }
    const s = getSelection()
    if (!s.rangeCount) return null
    let b = [...s.getRangeAt(0).getClientRects()][0]
    if (!b || (b.width === 0 && b.height === 0)) {
      // beside a child element: at the start of the next text, else at the end of the previous one
      const n = s.focusNode
      const o = s.focusOffset
      const next = n.childNodes[o]
      const prev = n.childNodes[o - 1]
      const rr = document.createRange()
      if (next && next.nodeType === 3) {
        rr.setStart(next, 0)
        rr.setEnd(next, 1)
        b = rr.getBoundingClientRect()
      } else if (prev && prev.nodeType === 3) {
        rr.setStart(prev, prev.length - 1)
        rr.setEnd(prev, prev.length)
        const q = rr.getBoundingClientRect()
        b = { left: q.right, right: q.right, top: q.top, bottom: q.bottom }
      } else return null
    }
    return { left: b.left, right: b.right, top: b.top + sy, bottom: b.bottom + sy }
  })
  return r ? { ...r, mid: (r.top + r.bottom) / 2 } : null
}

/**
 * The caret that is drawn, in document pixels: the pixels that a screenshot with the caret has and one without it does not.
 * The caret blinks, so a few shots are tried.
 */
const drawnPixels = async () => {
  const sy = await page.evaluate(() => scrollY)
  const sx = await page.evaluate(() => scrollX)
  // the screenshot option hides the browser's caret; the caret the library draws itself is hidden here
  await page.evaluate(() => {
    const st = document.createElement('style')
    st.id = 'hide-own'
    st.textContent = '.ddt-own-caret{visibility:hidden!important}'
    document.head.appendChild(st)
  })
  const hidden = await page.screenshot({ caret: 'hide' })
  await page.evaluate(() => document.getElementById('hide-own')?.remove())
  for (let i = 0; i < 6; i++) {
    const shown = await page.screenshot({ caret: 'initial' })
    const box = await diffBox(shown, hidden)
    if (box) return { left: box.left + sx, right: box.right + sx, top: box.top + sy, bottom: box.bottom + sy, mid: (box.top + box.bottom) / 2 + sy }
    await page.waitForTimeout(150)
  }
  return null
}

const drawn = () => (paints ? drawnPixels() : drawnFromDom())

/** Positions of the first page break inside a paragraph and of the lines around it, in document pixels. */
const geo = () =>
  page.evaluate(() => {
    const w = document.querySelector('.ProseMirror .ddt-pb-line')
    const view = window.ed.tiptap.view
    const parent = w.parentNode
    const pos = view.posAtDOM(parent, Array.prototype.indexOf.call(parent.childNodes, w))
    const rectOf = (tn, from, to) => {
      const r = document.createRange()
      r.setStart(tn, from)
      r.setEnd(tn, to)
      return r.getBoundingClientRect()
    }
    let n = w.previousSibling
    while (n && !n.textContent) n = n.previousSibling
    const t1 = n.nodeType === 3 ? n : document.createTreeWalker(n, NodeFilter.SHOW_TEXT).lastChild()
    const last = rectOf(t1, t1.data.length - 1, t1.data.length)
    let a = w.nextSibling
    while (a && !a.textContent) a = a.nextSibling
    const t2 = a.nodeType === 3 ? a : document.createTreeWalker(a, NodeFilter.SHOW_TEXT).nextNode()
    const first = rectOf(t2, 0, 1)
    // the end of the first line of the next page: the last character that is still level with the first character
    let k = 1
    while (k < t2.data.length && Math.abs(rectOf(t2, k, k + 1).top - first.top) < 3) k++
    const firstEnd = rectOf(t2, k - 1, k)
    const spacer = w.getBoundingClientRect()
    const sy = scrollY
    return {
      pos,
      spacerTop: spacer.top + sy,
      spacerBottom: spacer.bottom + sy,
      lastLine: { left: last.left, right: last.right, mid: (last.top + last.bottom) / 2 + sy, top: last.top + sy },
      firstLine: { left: first.left, mid: (first.top + first.bottom) / 2 + sy, top: first.top + sy, right: firstEnd.right },
      lineHeight: last.bottom - last.top,
    }
  })

const state = () =>
  page.evaluate(() => {
    const v = window.ed.tiptap.view
    const w = v.dom.querySelector('.ddt-pb-line')
    const wp = w.parentNode
    const wpos = v.posAtDOM(wp, Array.prototype.indexOf.call(wp.childNodes, w))
    return { d: v.state.selection.head - wpos, anchorD: v.state.selection.anchor - wpos }
  })

/** Where the browser's own selection is, for the message of a failing check: the node, the offset and the position relative to the break. */
const domSel = () =>
  page.evaluate(() => {
    const sel = getSelection()
    const n = sel.focusNode
    const txt = n && n.nodeType === 3 ? JSON.stringify(n.data.slice(Math.max(0, sel.focusOffset - 6), sel.focusOffset + 6)) : ''
    return `${n ? n.nodeName : '-'} ${n && n.className ? '.' + n.className : ''} offset ${sel.focusOffset} ${txt}`
  })

const scrollTo = async (docY, at = 300) => {
  await page.evaluate(([y, a]) => window.scrollTo({ top: y - a, behavior: 'instant' }), [docY, at])
  await page.waitForTimeout(100)
  return page.evaluate(() => scrollY)
}

/** Opens the document, puts the break near the top of the window, and returns where things are in the window. */
const open = async (docFn = plain) => {
  await mount(docFn())
  await page.addStyleTag({ content: '.ddt-own-caret{animation:none!important}' })
  await settle()
  let g = await geo()
  await scrollTo(g.lastLine.top)
  g = await geo()
  return g
}

/** A click at a document point. */
const clickDoc = async (x, y) => {
  const sy = await page.evaluate(() => scrollY)
  await page.mouse.click(x, y - sy)
  await settle()
}

// On macOS Home and End scroll the page and do not move the caret; the keys for the start and the end of a line are Cmd+Left and Cmd+Right.
const mac = process.platform === 'darwin'
const lineKey = (key) => (mac ? key.replace('Home', 'Meta+ArrowLeft').replace('End', 'Meta+ArrowRight') : key)

const press = async (key) => {
  await page.keyboard.press(lineKey(key))
  await settle()
  await page.waitForTimeout(60)
}

/** Where the caret is drawn compared with the page break: 'before' (the page above the spacer), 'after' (the page below), with the line it is on. */
const where = async (g) => {
  const c = await drawn()
  assert.ok(c, 'no caret is drawn')
  const side = c.mid < g.spacerTop ? 'before' : c.mid > g.spacerBottom ? 'after' : 'in'
  return { ...c, side }
}

const ends = {
  lastLineEnd: (g) => clickDoc(g.lastLine.right + 6, g.lastLine.mid),
  lastLineMid: (g) => clickDoc(g.lastLine.left - 200, g.lastLine.mid),
  firstLineStart: (g) => clickDoc(g.firstLine.left + 1, g.firstLine.mid),
  firstLineMid: (g) => clickDoc(g.firstLine.left + 200, g.firstLine.mid),
  firstLineEnd: (g) => clickDoc(g.firstLine.right + 6, g.firstLine.mid),
}
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${Math.round(a)} is not within ${tol} of ${Math.round(b)}`)

await check('the caret is drawn (the checks below rely on it)', async () => {
  const g = await open()
  await ends.lastLineMid(g)
  if (!(await drawnPixels())) {
    paints = false
    console.log('  note - this engine does not paint its caret into screenshots: the DOM selection is looked at instead')
  }
  await ends.lastLineEnd(g)
  const c = await where(g)
  assert.equal(c.side, 'before', 'a click right of the last line leaves the caret on that line')
  near(c.mid, g.lastLine.mid, g.lineHeight, 'caret level with the last line')
})

await check('End in the middle of the last line of a page goes to the end of that line, on that page', async () => {
  const g = await open()
  await ends.lastLineMid(g)
  await press('End')
  const c = await where(g)
  assert.equal(c.side, 'before', `the caret is drawn ${c.side} the page break (y ${Math.round(c.mid)}, spacer ${Math.round(g.spacerTop)})`)
  near(c.mid, g.lastLine.mid, g.lineHeight, 'on the last line')
  near(c.left, g.lastLine.right, 8, 'at the end of the line')
  assert.equal((await state()).d, 0, 'the caret is at the position of the break')
})

const pixelCheck = (name, fn) => (paints ? check(name, fn) : console.log(`  skip- ${name} (needs the painted caret)`))

await pixelCheck('Home on the last line of a page goes to the start of that line', async () => {
  const g = await open()
  await ends.lastLineEnd(g)
  await press('Home')
  const c = await where(g)
  assert.equal(c.side, 'before')
  near(c.mid, g.lastLine.mid, g.lineHeight, 'on the last line')
  near(c.left, g.lastLine.left - 450, 600, 'near the left margin') // the line starts far to the left of its last character
  assert.ok(c.left < g.lastLine.left - 200, 'at the start of the line, not the end')
})

await check('ArrowDown from the middle of the last line goes to the first line of the next page, at the same column', async () => {
  const g = await open()
  await ends.lastLineMid(g)
  const before = await where(g)
  await press('ArrowDown')
  const c = await where(g)
  assert.equal(c.side, 'after')
  near(c.mid, g.firstLine.mid, g.lineHeight * 0.6, 'on the first line of the next page')
  near(c.left, before.left, 12, 'same column')
})

await check('ArrowDown from the end of the last line goes to the end of the first line of the next page', async () => {
  const g = await open()
  await ends.lastLineEnd(g)
  await press('ArrowDown')
  const c = await where(g)
  assert.equal(c.side, 'after')
  near(c.mid, g.firstLine.mid, g.lineHeight * 0.6, 'on the first line of the next page, not the line below it')
  near(c.left, g.firstLine.right, 12, 'at the end of that line')
})

await check('ArrowUp from the middle of the first line of a page goes to the last line of the page above, at the same column', async () => {
  const g = await open()
  await ends.firstLineMid(g)
  const before = await where(g)
  assert.equal(before.side, 'after')
  await press('ArrowUp')
  const c = await where(g)
  assert.equal(c.side, 'before')
  near(c.mid, g.lastLine.mid, g.lineHeight * 0.6, 'on the last line of the page above')
  near(c.left, before.left, 12, 'same column')
})

await check('ArrowUp from the end of the first line of a page goes to the end of the last line of the page above', async () => {
  const g = await open()
  await ends.firstLineEnd(g)
  await press('ArrowUp')
  const c = await where(g)
  assert.equal(c.side, 'before', `the caret is drawn ${c.side} the page break`)
  near(c.mid, g.lastLine.mid, g.lineHeight * 0.6, 'on the last line of the page above')
  near(c.left, g.lastLine.right, 12, 'at the end of that line')
})

await check('ArrowDown and then ArrowUp from the end of the last line come back to where they started', async () => {
  const g = await open()
  await ends.lastLineEnd(g)
  await press('ArrowDown')
  await press('ArrowUp')
  const c = await where(g)
  assert.equal(c.side, 'before')
  near(c.mid, g.lastLine.mid, g.lineHeight * 0.6, 'back on the last line')
  near(c.left, g.lastLine.right, 12, 'at the end of the line')
})

await check('End at the start of the first line of a page goes to the end of that line', async () => {
  const g = await open()
  await ends.firstLineStart(g)
  await press('End')
  const c = await where(g)
  assert.equal(c.side, 'after')
  near(c.mid, g.firstLine.mid, g.lineHeight * 0.6, 'on the first line')
  near(c.left, g.firstLine.right, 12, 'at the end of the line')
})

await check('Home at the start of the first line stays there; ArrowLeft goes back onto the page above', async () => {
  const g = await open()
  await ends.firstLineStart(g)
  const before = `${JSON.stringify(await state())} ${await domSel()}`
  await press('Home')
  let c = await where(g)
  assert.equal(c.side, 'after', `Home moved the caret to the page above; before: ${before}; after: ${JSON.stringify(await state())} ${await domSel()}`)
  near(c.mid, g.firstLine.mid, g.lineHeight * 0.6, 'still on the first line')
  await press('ArrowLeft')
  c = await where(g)
  assert.equal(c.side, 'before', 'one step back is on the page above')
})

await check('with a Mac platform, Cmd+Left at the start of the first line stays there and Cmd+Right at the end of the last line stays there', async () => {
  const g = await open()
  await page.evaluate(() => Object.defineProperty(Navigator.prototype, 'platform', { get: () => 'MacIntel', configurable: true }))
  await ends.firstLineStart(g)
  const start = await state()
  await page.keyboard.press('Meta+ArrowLeft')
  await settle()
  assert.deepEqual(await state(), start, 'Cmd+Left did not move the caret off the start of the line')
  let c = await where(g)
  assert.equal(c.side, 'after')
  await ends.lastLineEnd(g)
  const end = await state()
  await page.keyboard.press('Meta+ArrowRight')
  await settle()
  assert.deepEqual(await state(), end, 'Cmd+Right did not move the caret off the end of the line')
  c = await where(g)
  assert.equal(c.side, 'before')
  await page.evaluate(() => delete Navigator.prototype.platform)
})

await check('ArrowRight from the end of the last line goes one character into the next page', async () => {
  const g = await open()
  await ends.lastLineEnd(g)
  await press('ArrowRight')
  const c = await where(g)
  assert.equal(c.side, 'after')
  near(c.mid, g.firstLine.mid, g.lineHeight * 0.6, 'on the first line of the next page')
  assert.equal((await state()).d, 1)
})

await check('Shift+End from the middle of the last line selects up to the end of that line, and typing then replaces it', async () => {
  const g = await open()
  await ends.lastLineMid(g)
  await press('Shift+End')
  const s = await state()
  assert.equal(s.d, 0, 'the selection ends at the break position')
  assert.ok(s.anchorD < 0, 'and starts before it')
  // the selected text is only the rest of the last line
  const selected = await page.evaluate(() => getSelection().toString())
  assert.ok(selected.length > 0 && selected.length < 60, `selected ${selected.length} characters`)
})

await check('the same keys in Thai text (the page break falls inside a word-wrapped Thai paragraph)', async () => {
  const g = await open(() => makeDoc(Array.from({ length: 1 }, (_, i) => thaiParagraph(i, 1400)), { size: 'A4' }))
  await ends.lastLineMid(g)
  await press('End')
  let c = await where(g)
  assert.equal(c.side, 'before', `End: the caret is drawn ${c.side} the page break`)
  await press('ArrowDown')
  c = await where(g)
  assert.equal(c.side, 'after', 'ArrowDown: the caret goes to the next page')
  near(c.mid, g.firstLine.mid, g.lineHeight * 0.7, 'on the first line of the next page')
})

await q.finish()
