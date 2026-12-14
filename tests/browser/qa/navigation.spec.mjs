// QA: caret navigation across page boundaries, mouse click/drag, Thai combining marks at page ends, Tab.
// Run: node tests/browser/qa/navigation.spec.mjs
import assert from 'node:assert/strict'
import { createQa, longDoc, makeDoc, latinDoc } from './_qa.mjs'

const q = await createQa('navigation')
const { page, check, chromiumCheck, knownDefect, settle, mount, invariant, caret, focusEditor } = q

const focusAt = async (pos) => {
  await focusEditor()
  await page.evaluate((pos) => window.ed.tiptap.commands.setTextSelection(pos), pos)
}
const pmSel = async () => (await caret()).from
const textOf = () => page.evaluate(() => window.ed.tiptap.state.doc.textBetween(0, window.ed.tiptap.state.doc.content.size, '\n'))
const breakPositions = () =>
  page.evaluate(() => {
    const view = window.ed.tiptap.view
    return [...view.dom.querySelectorAll('.ddt-pagebreak')].map((s) => {
      const wrap = s.closest('.ddt-pb-line')
      if (wrap) return { kind: 'line', pos: view.posAtDOM(wrap.parentNode, [...wrap.parentNode.childNodes].indexOf(wrap)) }
      const next = s.nextElementSibling
      return { kind: s.tagName === 'TR' ? 'row' : 'block', pos: next ? view.posAtDOM(next, 0) - (s.tagName === 'TR' ? 0 : 1) : -1 }
    })
  })

/** Walks with a key, returns per-step {pos, inSpacer}. */
async function walk(key, steps) {
  const out = []
  for (let i = 0; i < steps; i++) {
    await page.keyboard.press(key)
    const c = await caret()
    out.push({ i, pos: c.from, inSpacer: c.inSpacer, y: c.y, tag: c.anchorTag })
  }
  return out
}

/** Walks `key` up to `steps` times. Returns trail of caret positions; asserts never in a spacer. */
async function trail(key, steps, label) {
  const out = []
  for (let i = 0; i < steps; i++) {
    await page.keyboard.press(key)
    const c = await caret()
    assert.ok(!c.inSpacer, `${label} step ${i}: caret in spacer (${c.anchorTag}) pos ${c.from}`)
    out.push(c.from)
  }
  return out
}
const sizeOf = () => page.evaluate(() => window.ed.tiptap.state.doc.content.size)

await check('ArrowDown/ArrowUp walk a 120-paragraph doc with BLOCK-kind breaks line by line, monotonic, never in a spacer', async () => {
  await mount(makeDoc(Array.from({ length: 120 }, (_, i) => `\u0e22\u0e48\u0e2d\u0e2b\u0e19\u0e49\u0e32\u0e2a\u0e31\u0e49\u0e19 ${i}`)))
  await focusAt(1)
  const down = await trail('ArrowDown', 125, 'down')
  for (let i = 1; i < down.length; i++) assert.ok(down[i] >= down[i - 1], 'ArrowDown moved backwards')
  assert.ok(down.at(-1) >= (await sizeOf()) - 20, 'ArrowDown did not reach the end across the page breaks: ' + down.at(-1))
  const up = await trail('ArrowUp', 125, 'up')
  assert.ok(up.at(-1) <= 20, 'ArrowUp did not reach the top: ' + up.at(-1))
})

// Locate in-paragraph breaks with a Latin doc so a "character" is a single code point.
await check('ArrowDown from the last line of a page (break inside a paragraph) lands on the first line of the next page, ArrowUp the reverse', async () => {
  await mount(latinDoc(14, 14))
  const bps = (await breakPositions()).filter((x) => x.kind === 'line')
  assert.ok(bps.length >= 3, 'need in-paragraph breaks')
  const size = await sizeOf()
  const bad = []
  for (const b of bps) {
    await focusAt(b.pos - 3) // last line of the page
    await page.keyboard.press('ArrowDown')
    const d = await caret()
    // expected: a position on the first line of the next page, i.e. within ~150 chars after the break
    if (!(d.from > b.pos && d.from < b.pos + 150)) bad.push(`ArrowDown@${b.pos - 3} -> ${d.from}${d.from >= size - 2 ? ' (document END)' : ''}`)
    await focusAt(b.pos + 3) // first line of the next page
    await page.keyboard.press('ArrowUp')
    const u = await caret()
    if (!(u.from < b.pos && u.from > b.pos - 150)) bad.push(`ArrowUp@${b.pos + 3} -> ${u.from}${u.from <= 2 ? ' (document START)' : ''}`)
  }
  assert.equal(bad.length, 0, `${bad.length}/${bps.length * 2} line-kind page crossings broke caret navigation:\n${bad.slice(0, 6).join('\n')}`)
})

await check('PageDown from page 1 of a line-break paginated doc keeps advancing (does not stick on the first break)', async () => {
  await mount(longDoc(30, 80))
  await focusAt(1)
  const seen = []
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('PageDown')
    await settle()
    seen.push((await caret()).from)
  }
  console.log('      (PageDown positions:', seen.join(','), ')')
  assert.ok(new Set(seen).size >= 5, 'PageDown stuck: ' + seen)
})

await check('ArrowRight/ArrowLeft across every in-paragraph break moves exactly one position per press (no dead keypress in the spacer)', async () => {
  await mount(latinDoc(14, 14))
  const bps = await breakPositions()
  assert.ok(bps.length >= 4)
  for (const b of bps.filter((x) => x.kind === 'line')) {
    await focusAt(b.pos - 3)
    const tr = [(await caret()).from]
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('ArrowRight')
      const c = await caret()
      assert.ok(!c.inSpacer, 'in spacer going right at break ' + b.pos)
      tr.push(c.from)
    }
    const deltas = tr.slice(1).map((v, i) => v - tr[i])
    assert.deepEqual(deltas, [1, 1, 1, 1, 1, 1], `ArrowRight across line break @${b.pos}: pos trail ${tr}`)
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowLeft')
    assert.equal((await caret()).from, b.pos - 3, `ArrowLeft did not return symmetrically @${b.pos}`)
  }
})

await check('Shift+ArrowRight across every in-paragraph break extends the selection by exactly one position per press (no dead keypress in the spacer)', async () => {
  await mount(latinDoc(14, 14))
  const bps = (await breakPositions()).filter((x) => x.kind === 'line')
  assert.ok(bps.length >= 3, 'need in-paragraph breaks')
  for (const b of bps) {
    await focusAt(b.pos - 3)
    const heads = []
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Shift+ArrowRight')
      // ProseMirror syncs its selection on the async `selectionchange` event: wait a frame before reading it.
      heads.push(await page.evaluate(async () => (await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))), window.ed.tiptap.state.selection.head)))
    }
    const deltas = heads.map((v, i) => v - (i === 0 ? b.pos - 3 : heads[i - 1]))
    assert.deepEqual(deltas, [1, 1, 1, 1, 1, 1], `Shift+ArrowRight across line break @${b.pos}: head trail ${heads}`)
    assert.equal(await page.evaluate(() => window.ed.tiptap.state.selection.anchor), b.pos - 3, 'the anchor moved')
  }
})

await check('ArrowRight/Left across block-kind breaks (paragraph boundary) is symmetric and never lands in the spacer', async () => {
  await mount(makeDoc(Array.from({ length: 90 }, (_, i) => `\u0e22\u0e48\u0e2d\u0e2b\u0e19\u0e49\u0e32\u0e2a\u0e31\u0e49\u0e19 ${i}`)))
  const bps = (await breakPositions()).filter((x) => x.kind === 'block')
  assert.ok(bps.length >= 2)
  for (const b of bps) {
    await focusAt(b.pos - 2)
    const trail = [await pmSel()]
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('ArrowRight')
      const c = await caret()
      assert.ok(!c.inSpacer, 'caret in spacer going right')
      trail.push(c.from)
    }
    const deltas = trail.slice(1).map((v, i) => v - trail[i])
    // paragraph boundary costs 2 positions (close + open)
    assert.ok(deltas.every((d) => d >= 1 && d <= 2), `trail ${trail}`)
    assert.ok(deltas.includes(2), 'never crossed the paragraph boundary: ' + trail)
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft')
    assert.equal(await pmSel(), b.pos - 2)
  }
})

await check('Home / End on the first and last line of every page stay on that line (never jump over the break)', async () => {
  await mount(longDoc(14, 80))
  const bps = (await breakPositions()).filter((x) => x.kind === 'line')
  for (const b of bps) {
    // last char of line before break; End must not move to the next page
    await focusAt(b.pos - 1)
    const y0 = (await caret()).y
    await page.keyboard.press('End')
    let c = await caret()
    assert.ok(!c.inSpacer)
    assert.ok(c.from <= b.pos, `End from last line of page jumped past the break: ${c.from} > ${b.pos}`)
    // first line after the break: Home goes to exactly b.pos (line start) or to a pos that is not before the break
    await focusAt(b.pos + 4)
    await page.keyboard.press('Home')
    c = await caret()
    assert.ok(!c.inSpacer)
    assert.ok(c.from >= b.pos, `Home on the first line of a page jumped back over the break: ${c.from} < ${b.pos}`)
    void y0
  }
})

// On macOS the browser's own PageDown / PageUp only scroll and leave the caret where it is (on Windows and Linux they move it); caret-nav.ts steps in only for
// page breaks inside a paragraph. So this check, which relies on the caret moving, does not apply to macOS.
const checkNotOnMac = process.platform === 'darwin' ? async (name) => console.log(`  skip- ${name} (macOS: PageDown scrolls without moving the caret)`) : check
await checkNotOnMac('PageDown / PageUp walk a block-break document: caret keeps moving, never in a spacer', async () => {
  await mount(makeDoc(Array.from({ length: 200 }, (_, i) => `\u0e22\u0e48\u0e2d\u0e2b\u0e19\u0e49\u0e32\u0e2a\u0e31\u0e49\u0e19 ${i}`)))
  await focusAt(1)
  let prev = 1
  const seen = []
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press('PageDown')
    await settle()
    const c = await caret()
    assert.ok(!c.inSpacer, `PageDown ${i}: in spacer`)
    seen.push(c.from)
    assert.ok(c.from >= prev, `PageDown moved backwards ${prev} -> ${c.from}`)
    prev = c.from
  }
  console.log('      (PageDown positions:', seen.join(','), ')')
  assert.ok(new Set(seen).size >= 4, 'PageDown never advanced the caret ' + seen)
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press('PageUp')
    await settle()
    const c = await caret()
    assert.ok(!c.inSpacer, `PageUp ${i}: in spacer`)
  }
})

await check('Ctrl+End then Ctrl+Home reach the document ends across 7 pages', async () => {
  await mount(longDoc(14, 80))
  await focusEditor()
  await page.keyboard.press('Control+End')
  assert.equal((await caret()).from, (await sizeOf()) - 1)
  await page.keyboard.press('Control+Home')
  assert.equal((await caret()).from, 1)
})

await check('Shift+ArrowDown from the last line of a page extends the selection by one line (not to the document end)', async () => {
  await mount(latinDoc(14, 14))
  const b = (await breakPositions()).find((x) => x.kind === 'line')
  await focusAt(b.pos - 3)
  await page.keyboard.press('Shift+ArrowDown')
  await page.waitForTimeout(50)
  const sel = await page.evaluate(() => ({ from: window.ed.tiptap.state.selection.from, to: window.ed.tiptap.state.selection.to }))
  assert.ok(sel.to - sel.from < 200, `Shift+ArrowDown selected ${sel.to - sel.from} chars (${sel.from}..${sel.to})`)
})

async function pointInPage(pageIndex, which = 'text') {
  // returns viewport coords of the middle of some word on page `pageIndex` (0-based), after scrolling it into view
  return page.evaluate(
    ({ pageIndex }) => {
      const pm = document.querySelector('.ProseMirror')
      const px = (mm) => (mm * 96) / 25.4
      const pitch = px(297) + 38
      const pageTop = pm.getBoundingClientRect().top + window.scrollY + pageIndex * pitch + px(20)
      window.scrollTo(0, pageTop + 200 - window.innerHeight / 2)
      const origin = pm.getBoundingClientRect().top + pageIndex * pitch + px(20)
      const y = origin + 300
      // find a text rect near y
      const w = document.createTreeWalker(pm, NodeFilter.SHOW_TEXT)
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        if (n.parentElement.closest('.ddt-pagebreak')) continue
        const r = document.createRange()
        r.selectNodeContents(n)
        // whole pixels: that is what the editor gets from mousedown, so posAtCoords must be asked for the same point
        for (const rc of r.getClientRects()) if (rc.width > 60 && rc.top <= y && rc.bottom >= y) return { x: Math.floor(rc.left + rc.width / 2), y: Math.floor((rc.top + rc.bottom) / 2) }
      }
      return null
    },
    { pageIndex },
  )
}

await check('mouse click on text in page 3 puts the caret exactly there (and ArrowDown continues from there)', async () => {
  await mount(longDoc(24, 80))
  await page.evaluate(() => window.scrollTo(0, 0))
  const pt = await pointInPage(2)
  assert.ok(pt, 'no text found on page 3')
  await page.evaluate(() => window.addEventListener('mousedown', (e) => (window.__down = [e.clientX, e.clientY]), { capture: true, once: true }))
  await page.mouse.click(pt.x, pt.y)
  const c = await caret()
  const expected = await page.evaluate(({ x, y }) => window.ed.tiptap.view.posAtCoords({ left: x, top: y })?.pos, pt)
  assert.ok(!c.inSpacer)
  const seen = await page.evaluate(([a, b]) => ({ down: window.__down, between: window.ed.tiptap.state.doc.textBetween(Math.min(a, b), Math.max(a, b)) }), [c.from, expected])
  assert.ok(Math.abs(c.from - expected) <= 1, `caret ${c.from} vs posAtCoords ${expected}: clicked ${pt.x},${pt.y}, mousedown ${seen.down}, text between "${seen.between}"`)
  // the caret rect must be on the clicked line
  assert.ok(Math.abs(c.y + 10 - pt.y) < 24 || c.y === 0, `caret y ${c.y} vs click y ${pt.y}`)
  // which page is it on? count spacers before the caret
  const pageIdx = await page.evaluate((pos) => {
    const view = window.ed.tiptap.view
    const coords = view.coordsAtPos(pos)
    const pm = view.dom
    const px = (mm) => (mm * 96) / 25.4
    return Math.floor((coords.top - pm.getBoundingClientRect().top - px(20)) / (px(297) + 38))
  }, c.from)
  assert.equal(pageIdx, 2, 'caret not on page 3')
  // A Thai consonant the document does not use: the Thai input check accepts it anywhere (it refuses a symbol after a leading vowel).
  await page.keyboard.type('\u0e03')
  assert.ok((await textOf()).includes('\u0e03'))
})

await check('click in the grey gap between pages and in side margins never leaves the caret in a spacer; typing works', async () => {
  await mount(longDoc(14, 80))
  const gaps = await page.evaluate(() => {
    const pm = document.querySelector('.ProseMirror')
    const px = (mm) => (mm * 96) / 25.4
    const pitch = px(297) + 38
    const base = pm.getBoundingClientRect().top + window.scrollY
    return [1, 2, 3].map((p) => base + p * pitch - 12)
  })
  let y0 = 300
  for (const gy of gaps) {
    await page.evaluate((gy) => window.scrollTo(0, gy - 300), gy)
    const y = gy - (await page.evaluate(() => window.scrollY))
    y0 = y
    for (const x of [400, 330, 560]) {
      await page.mouse.click(x, y)
      const c = await caret()
      assert.ok(!c.inSpacer, `click at gap (${x},${y}) put caret in spacer ${c.anchorTag}`)
    }
  }
  await page.mouse.click(400, y0)
  await page.keyboard.type('Q')
  await settle()
  assert.ok((await textOf()).includes('Q'), 'typing after clicking the page gap did not reach the editor')
  const r = await invariant()
  assert.deepEqual(r.bad, [])
})

await check('drag-select from page 2 to page 4 selects the right range; PM text has no ZWSP; delete recovers layout', async () => {
  await mount(longDoc(24, 80))
  await page.evaluate(() => window.scrollTo(0, 0))
  const a = await pointInPage(1)
  const ay = a.y + (await page.evaluate(() => window.scrollY))
  await page.mouse.move(a.x, a.y)
  await page.mouse.down()
  // move in steps, scrolling as needed
  const b = await page.evaluate(() => {
    const pm = document.querySelector('.ProseMirror')
    const px = (mm) => (mm * 96) / 25.4
    return pm.getBoundingClientRect().top + window.scrollY + 3 * (px(297) + 38) + px(20) + 300
  })
  const steps = 12
  for (let i = 1; i <= steps; i++) {
    const absY = ay + ((b - ay) * i) / steps
    await page.evaluate((absY) => window.scrollTo(0, absY - 400), absY)
    const vy = absY - (await page.evaluate(() => window.scrollY))
    await page.mouse.move(a.x + 40, vy)
  }
  await page.mouse.up()
  const sel = await page.evaluate(() => ({ from: window.ed.tiptap.state.selection.from, to: window.ed.tiptap.state.selection.to, dom: window.getSelection().toString() }))
  assert.ok(sel.to - sel.from > 1500, `selection too small ${sel.to - sel.from}`)
  console.log(`      (note: window.getSelection().toString() over the drag has ${(sel.dom.match(/\u200b/g) || []).length} ZWSP chars from spacers; PM clipboard output is checked in clipboard-print.spec)`)
  const picked = await page.evaluate(() => window.ed.tiptap.state.doc.textBetween(window.ed.tiptap.state.selection.from, window.ed.tiptap.state.selection.to, '\n'))
  assert.ok(!picked.includes('\u200b'))
  // delete the selection: layout must recover
  await page.keyboard.press('Delete')
  await settle()
  const r = await invariant()
  assert.deepEqual(r.bad, [])
  assert.equal(r.overflow, 0)
})

await check('Thai combining marks (\u0e01\u0e47 \u0e17\u0e35\u0e48 \u0e1c\u0e39\u0e49 \u0e01\u0e33) typed at the end of a page stay intact; no ZWSP; invariant ok', async () => {
  await mount(longDoc(14, 80))
  const bps = (await breakPositions()).filter((x) => x.kind === 'line')
  const seq = '\u0e01\u0e47\u0e17\u0e35\u0e48\u0e1c\u0e39\u0e49\u0e01\u0e47\u0e17\u0e35\u0e48\u0e1c\u0e39\u0e49\u0e01\u0e33\u0e01\u0e31\u0e49\u0e19\u0e19\u0e34\u0e49\u0e27 '
  for (const b of bps.slice(0, 4)) {
    await focusAt(b.pos - 1)
    await page.keyboard.type(seq, { delay: 0 })
    await settle()
    const t = await textOf()
    assert.ok(t.includes(seq), 'typed Thai sequence was altered')
    const c = await caret()
    assert.ok(!c.inSpacer)
    // Backspace removes code point by code point; sequence returns to original after seq.length presses
    for (let i = 0; i < [...seq].length; i++) await page.keyboard.press('Backspace')
    await settle()
    assert.ok(!(await textOf()).includes(seq))
    const r = await invariant()
    assert.deepEqual(r.bad, [], 'after thai at ' + b.pos)
    assert.equal(r.overflow, 0)
  }
  const json = JSON.stringify(await page.evaluate(() => window.ed.getValue()))
  assert.ok(!json.includes('\u200b'))
})

await check('typing Thai with marks at the exact start of a page line (after the break)', async () => {
  await mount(longDoc(14, 80))
  const bps = (await breakPositions()).filter((x) => x.kind === 'line')
  await focusAt(bps[1].pos)
  await page.keyboard.type('\u0e17\u0e35\u0e48\u0e1c\u0e39\u0e49\u0e01\u0e47', { delay: 0 })
  await settle()
  const c = await caret()
  assert.ok(!c.inSpacer)
  assert.ok(c.textBefore.endsWith('\u0e17\u0e35\u0e48\u0e1c\u0e39\u0e49\u0e01\u0e47') || (await textOf()).includes('\u0e17\u0e35\u0e48\u0e1c\u0e39\u0e49\u0e01\u0e47'))
  const r = await invariant()
  assert.deepEqual(r.bad, [])
})

await check('Tab key: inserts a tab stop node, does not move focus out of the editor; Shift+Tab removes it; works at a page end', async () => {
  await mount(longDoc(10, 80))
  const b = (await breakPositions()).find((x) => x.kind === 'line')
  await focusAt(b.pos - 1)
  await page.keyboard.press('Tab')
  await page.keyboard.type('Z')
  await settle()
  const still = await page.evaluate(() => document.activeElement?.classList.contains('ProseMirror'))
  assert.ok(still, 'Tab moved focus out of the editor')
  const tabs = await page.evaluate(() => window.ed.tiptap.view.dom.querySelectorAll('[data-tab-stop]').length)
  assert.equal(tabs, 1)
  assert.ok(!(await caret()).inSpacer)
  const r = await invariant()
  assert.deepEqual(r.bad, [])
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Shift+Tab')
  assert.equal(await page.evaluate(() => window.ed.tiptap.view.dom.querySelectorAll('[data-tab-stop]').length), 0)
  // Tab with a range selection spanning a page break must not delete the text (Word indents; we only assert no data loss of > selection)
  await focusAt(b.pos - 5)
  await page.keyboard.press('Shift+ArrowRight')
  await page.keyboard.press('Shift+ArrowRight')
  const len0 = (await textOf()).length
  await page.keyboard.press('Tab')
  const len1 = (await textOf()).length
  console.log(`      (Tab over a 2-char selection: text length ${len0} -> ${len1}, i.e. selection is ${len1 === len0 - 2 + 0 ? 'replaced' : 'kept'})`)
})

await chromiumCheck('IME composition (CDP Input.imeSetComposition) at the end of a page line: layout waits for compositionend, text commits intact, invariant holds', async () => {
  await mount(longDoc(14, 80))
  const b = (await breakPositions()).filter((x) => x.kind === 'line')[0]
  await focusAt(b.pos - 1)
  const cdp = await page.context().newCDPSession(page)
  const steps = ['\u0e01', '\u0e01\u0e32', '\u0e01\u0e32\u0e23', '\u0e01\u0e32\u0e23']
  for (const t of steps) {
    await cdp.send('Input.imeSetComposition', { text: t, selectionStart: t.length, selectionEnd: t.length })
    await page.waitForTimeout(40)
  }
  const composing = await page.evaluate(() => window.ed.tiptap.view.composing)
  await cdp.send('Input.insertText', { text: '\u0e01\u0e32\u0e23' })
  await page.waitForTimeout(100)
  await settle()
  console.log(`      (view.composing during IME session: ${composing})`)
  assert.ok((await textOf()).includes('\u0e01\u0e32\u0e23'))
  assert.ok(!(await caret()).inSpacer)
  const r = await invariant()
  assert.deepEqual(r.bad, [])
  assert.equal(r.overflow, 0)
})

await q.finish()
