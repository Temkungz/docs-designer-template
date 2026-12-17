// QA: the caret of a very tall line stays on the paper of its own page.
// The browser draws a caret as tall as the font box (about 1.2 times the font size), which for a 400pt font is taller than a small
// page, so it ran over the gap and onto the next sheet. The library hides it for such a line and draws its own, cut at the paper edge.
// The checks look at the caret that is really drawn: the screenshot keeps the caret (Playwright hides it by default) and the pixels in the
// gap between two sheets are read back. A range rectangle only says where a character is, not where the caret is drawn.
// Run: node tests/browser/qa/own-caret.spec.mjs
import assert from 'node:assert/strict'
import { createQa, makeDoc, thaiParagraph } from './_qa.mjs'

const q = await createQa('own-caret', { width: 1300, height: 1250 })
const { page, check, settle, mount } = q

const run = (text, pt) => ({ type: 'text', text, marks: [{ type: 'textStyle', attrs: { fontSize: pt } }] })
// a paper of 210 x 110 mm: its content area (70 mm) is lower than the font box of 400pt text in any font
const PAPER = { size: 'custom', widthMm: 210, heightMm: 110, orientation: 'portrait' }
const tall = () => makeDoc([{ type: 'paragraph', content: [run('hkly', 400)] }], PAPER)

/** Geometry of the sheets, in document pixels, and of the caret: the own one, when it is drawn. */
const geometry = () =>
  page.evaluate(() => {
    const view = window.ed.tiptap.view
    const L = window.ed.getLayout()
    const px = (mm) => (mm * 96) / 25.4
    const sheet = px(DDT.pageSizeMm(L).height)
    const pitch = sheet + 38
    const first = view.dom.getBoundingClientRect().top + scrollY + (parseFloat(getComputedStyle(view.dom).paddingTop) || 0) - px(L.marginsMm.top)
    const own = document.querySelector('.ddt-own-caret')
    const r = own?.getBoundingClientRect()
    const native = getComputedStyle(view.dom).caretColor
    return {
      sheets: Array.from({ length: window.ed.getPageCount() }, (_, i) => [first + i * pitch, first + i * pitch + sheet]),
      own: r ? { left: r.left + scrollX, top: r.top + scrollY, bottom: r.bottom + scrollY, width: r.width } : null,
      nativeHidden: native === 'rgba(0, 0, 0, 0)' || native === 'transparent',
      head: view.state.selection.head,
      marginLeft: px(L.marginsMm.left),
    }
  })

/** Left edge of the character at this document position (the one after it), and right edge of the one before. */
const edges = (pos) =>
  page.evaluate((pos) => {
    const view = window.ed.tiptap.view
    const at = (p) => {
      const c = view.coordsAtPos(p, 1)
      return c.left + scrollX
    }
    const before = view.coordsAtPos(pos, -1)
    return { after: at(pos), before: before.left + scrollX }
  }, pos)

/** Number of dark pixels in a column of the page screenshot between two document y values. */
const darkInColumn = async (x, y0, y1) => {
  const shot = await page.screenshot({ fullPage: true, caret: 'initial' })
  return page.evaluate(
    async ({ b64, x, y0, y1 }) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
      const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      const cv = new OffscreenCanvas(bmp.width, bmp.height)
      const ctx = cv.getContext('2d')
      ctx.drawImage(bmp, 0, 0)
      const w = 5
      const data = ctx.getImageData(Math.max(0, Math.round(x) - 2), Math.round(y0), w, Math.max(1, Math.round(y1 - y0))).data
      let dark = 0
      for (let i = 0; i < data.length; i += 4) if (data[i] + data[i + 1] + data[i + 2] < 300) dark++
      return dark
    },
    { b64: shot.toString('base64'), x, y0, y1 },
  )
}

const click = async (x, y) => {
  await page.mouse.click(x, y)
  await settle()
}

await mount(tall())
await page.addStyleTag({ content: '.ddt-own-caret{animation:none!important}' })
await settle()

/** The sheets of the editor: the line must be on at least two of them. */
const setup = async () => {
  const g = await geometry()
  assert.ok(g.sheets.length >= 2, `the line is on ${g.sheets.length} pages`)
  return g
}


const sheetRect = () =>
  page.evaluate(() => {
    const paper = document.querySelector('.ddt-paper').getBoundingClientRect()
    return { left: paper.left + scrollX, right: paper.right + scrollX }
  })

const inSheet = (g, c, k, what) => {
  const [a, b] = g.sheets[k]
  assert.ok(c, `${what}: the library draws its own caret`)
  assert.ok(g.nativeHidden, `${what}: the browser's caret is hidden`)
  assert.ok(c.top >= a - 0.6 && c.bottom <= b + 0.6, `${what}: the caret (${c.top.toFixed(1)}..${c.bottom.toFixed(1)}) is within sheet ${k} (${a.toFixed(1)}..${b.toFixed(1)})`)
}

/** Clicks and checks the caret: where it is drawn, and that nothing of it shows in the gaps or in the other sheet's margins. */
const clickCase = async (name, pageIndex, side) => {
  await check(name, async () => {
    const g0 = await setup()
    const sh = await sheetRect()
    const midY = (g0.sheets[pageIndex][0] + g0.sheets[pageIndex][1]) / 2
    const x = side === 'right' ? sh.right - 150 : side === 'left' ? sh.left + 20 : sh.left + 330
    await page.evaluate((y) => window.scrollTo(0, Math.max(0, y - 200)), midY)
    const scroll = await page.evaluate(() => scrollY)
    await click(x, midY - scroll)
    const g = await geometry()
    const c = g.own
    // the caret is on the sheet it was clicked on
    inSheet(g, c, pageIndex, name)
    // and it is really painted there (the screenshot keeps the caret)
    const painted = await darkInColumn(c.left, c.top + 4, c.bottom - 4)
    assert.ok(painted >= (c.bottom - c.top - 8) * 0.7, `${name}: the caret is painted (${painted} dark pixels for ${(c.bottom - c.top).toFixed(0)}px)`)
    // Nothing of a caret shows on the other sheets, at the start of the text lines (no letter has ink there). That is where the browser
    // draws its caret for a click at the end of a page (the start of the next line), and where its tall box runs over the next sheet.
    const paper = await sheetRect()
    const start = paper.left + g.marginLeft
    for (let j = 0; j < g.sheets.length; j++) {
      if (j === pageIndex) continue
      const dark = await darkInColumn(start, g.sheets[j][0] + 1, g.sheets[j][1] - 1)
      assert.equal(dark, 0, `${name}: ${dark} dark pixels of a caret on sheet ${j}`)
    }
  })
}

await clickCase('a click to the right of the last letter of a page puts the caret there, on that page', 0, 'right')
await clickCase('a click to the left of the first letter of the next page puts the caret on that page', 1, 'left')

await check('between two letters of one page, and the caret at the end of the page and the start of the next', async () => {
  await mount(tall())
  await page.addStyleTag({ content: '.ddt-own-caret{animation:none!important}' })
  await settle()
  const view = (fn, ...a) => page.evaluate(fn, ...a)
  // positions: 1 h 2 k 3 | l 4 y 5
  for (const [pos, pageIndex] of [[1, 0], [2, 0], [4, 1], [5, 1]]) {
    await view((p) => {
      window.ed.tiptap.view.focus()
      window.ed.tiptap.commands.setTextSelection(p)
    }, pos)
    await settle()
    const g = await geometry()
    inSheet(g, g.own, pageIndex, `position ${pos}`)
    const e = await edges(pos)
    assert.ok(Math.abs(g.own.left - (pageIndex === 0 && pos === 2 ? e.before : e.after)) < 3, `position ${pos}: the caret is at the letter (${g.own.left} vs ${e.after})`)
  }
})

await check('arrow keys move the caret across the page break, always drawn on a page', async () => {
  await mount(tall())
  await page.addStyleTag({ content: '.ddt-own-caret{animation:none!important}' })
  await settle()
  await page.evaluate(() => {
    window.ed.tiptap.view.focus()
    window.ed.tiptap.commands.setTextSelection(1)
  })
  const seen = []
  for (let i = 0; i < 5; i++) {
    await settle()
    const g = await geometry()
    const k = g.sheets.findIndex(([a, b]) => g.own && g.own.top >= a - 0.6 && g.own.bottom <= b + 0.6)
    assert.ok(g.own && k >= 0, `step ${i}: the caret is drawn within one sheet (${g.own && g.own.top}..${g.own && g.own.bottom}, sheets ${JSON.stringify(g.sheets)})`)
    seen.push(k)
    await page.keyboard.press('ArrowRight')
  }
  assert.ok(seen.includes(0) && seen.includes(1), `the caret was on both pages (${seen})`)
})

await check('typing a letter keeps the caret on the page', async () => {
  await mount(tall())
  await page.addStyleTag({ content: '.ddt-own-caret{animation:none!important}' })
  await settle()
  await page.evaluate(() => {
    window.ed.tiptap.view.focus()
    window.ed.tiptap.commands.setTextSelection(3)
  })
  await settle()
  await page.keyboard.type('z')
  await settle()
  const g = await geometry()
  const k = g.sheets.findIndex(([a, b]) => g.own && g.own.top >= a - 0.6 && g.own.bottom <= b + 0.6)
  assert.ok(g.own && k >= 0, 'the caret after the typed letter is drawn within one sheet')
})

await check('the caret goes when the editor loses focus, and comes back with it', async () => {
  await mount(tall())
  await page.addStyleTag({ content: '.ddt-own-caret{animation:none!important}' })
  await settle()
  await page.evaluate(() => {
    window.ed.tiptap.view.focus()
    window.ed.tiptap.commands.setTextSelection(2)
  })
  await settle()
  assert.ok((await geometry()).own, 'drawn while focused')
  await page.evaluate(() => document.activeElement.blur())
  await settle()
  const g = await geometry()
  assert.equal(g.own, null, 'not drawn without focus')
  assert.equal(g.nativeHidden, false, 'the browser caret is not hidden any more')
})

await check('a selected range has no own caret', async () => {
  await mount(tall())
  await settle()
  await page.evaluate(() => {
    window.ed.tiptap.view.focus()
    window.ed.tiptap.commands.setTextSelection({ from: 1, to: 3 })
  })
  await settle()
  assert.equal((await geometry()).own, null)
})

await check('ordinary text keeps the browser caret, also next to a page break', async () => {
  await mount(makeDoc(Array.from({ length: 30 }, (_, i) => thaiParagraph(i, 40))))
  await settle()
  await page.evaluate(() => {
    window.ed.tiptap.view.focus()
    window.ed.tiptap.commands.setTextSelection(40)
  })
  await settle()
  const g = await geometry()
  assert.equal(g.own, null, 'no own caret in the middle of ordinary text')
  assert.equal(g.nativeHidden, false)
})

await check('ordinary text: a click at the end of the last line of a page draws the caret there, on that page', async () => {
  await mount(makeDoc([{ type: 'paragraph', content: [{ type: 'text', text: Array.from({ length: 700 }, (_, i) => 'word' + i).join(' ') }] }]))
  await settle()
  const w = await page.evaluate(() => {
    const e = document.querySelector('.ProseMirror .ddt-pb-line')
    const r = e.getBoundingClientRect()
    return { top: r.top + scrollY }
  })
  const sh = await sheetRect()
  await page.evaluate((y) => window.scrollTo(0, y - 400), w.top)
  const scroll = await page.evaluate(() => scrollY)
  await click(sh.right - 40, w.top - 12 - scroll)
  const g = await geometry()
  assert.ok(g.own, 'drawn by the library')
  assert.ok(g.own.bottom <= w.top + 1, `the caret (${g.own.bottom}) is above the spacer (${w.top}): it stayed on the line that was clicked`)
  const dark = await darkInColumn(g.own.left, w.top + 2, w.top + 20)
  assert.equal(dark, 0, 'nothing of the caret in the spacer')
})

await check("with tallLineOverflow 'visible' the browser's caret is used", async () => {
  await mount(tall(), { tallLineOverflow: 'visible' })
  await settle()
  await page.evaluate(() => {
    window.ed.tiptap.view.focus()
    window.ed.tiptap.commands.setTextSelection(3)
  })
  await settle()
  const g = await geometry()
  assert.equal(g.own, null)
  assert.equal(g.nativeHidden, false)
})

await q.finish()
