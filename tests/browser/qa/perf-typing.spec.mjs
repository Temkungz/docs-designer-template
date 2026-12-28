// QA: 300-page document keystroke latency + rapid typing. Run: node tests/browser/qa/perf-typing.spec.mjs
// Budgets are deliberately generous (CI machines vary); the measured numbers are printed.
import assert from 'node:assert/strict'
import { createQa, longDoc, makeDoc, thaiParagraph } from './_qa.mjs'

const q = await createQa('perf-typing')
const { page, check, knownDefect, settle, mount, invariantTol, focusEditor, caret } = q
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]
const p95 = (a) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * 0.95))]

let pages300 = 0
await check('300-page document: mount + first layout time, page invariant holds', async () => {
  const t0 = Date.now()
  // ~2.2 paragraphs per page -> 650 paragraphs ~ 300 pages
  await page.evaluate((doc) => {
    window.ed?.destroy()
    const t = performance.now()
    window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc })
    window.__mountMs = performance.now() - t
    const t2 = performance.now()
    window.ed.layoutNow()
    window.__layoutMs = performance.now() - t2
  }, longDoc(650, 80))
  const { mountMs, layoutMs } = await page.evaluate(() => ({ mountMs: window.__mountMs, layoutMs: window.__layoutMs }))
  pages300 = await page.evaluate(() => window.ed.getPageCount())
  console.log(`      (300-page doc: ${pages300} pages; createDocumentEditor ${mountMs.toFixed(0)} ms, first layoutNow ${layoutMs.toFixed(0)} ms, wall ${Date.now() - t0} ms)`)
  assert.ok(pages300 >= 295 && pages300 <= 320, 'unexpected page count ' + pages300)
  const r = await invariantTol()
  assert.deepEqual(r.bad, [])
  assert.equal(r.overflow, 0)
})

async function keystrokeLatency(where, n = 15) {
  await focusEditor()
  await page.evaluate((where) => {
    const ed = window.ed.tiptap
    if (where === 'start') ed.commands.setTextSelection(3)
    else if (where === 'middle') ed.commands.setTextSelection(Math.floor(ed.state.doc.content.size / 2))
    else ed.commands.setTextSelection(ed.state.doc.content.size - 3)
    window.__lat = []
    if (!window.__latHooked) {
      window.__latHooked = true
      document.addEventListener(
        'keydown',
        (e) => {
          if (e.key.length !== 1) return
          const t0 = performance.now()
          requestAnimationFrame(() => requestAnimationFrame(() => window.__lat.push(performance.now() - t0)))
        },
        true,
      )
    }
  }, where)
  await page.evaluate(() => window.ed.tiptap.view.scrollToSelection?.())
  const keyMs = []
  for (let i = 0; i < n; i++) {
    await page.keyboard.press(i % 2 ? 'b' : 'a')
    await page.waitForTimeout(120)
  }
  const lat = await page.evaluate(() => window.__lat)
  return lat
}

await check('300 pages: keystroke -> relayout -> painted latency at start / middle / end of doc (printed; budget 1500 ms median)', async () => {
  for (const where of ['start', 'middle', 'end']) {
    const lat = await keystrokeLatency(where)
    console.log(`      (${where}: keydown->2nd rAF median ${median(lat).toFixed(0)} ms, p95 ${p95(lat).toFixed(0)} ms, max ${Math.max(...lat).toFixed(0)} ms, n=${lat.length})`)
    assert.ok(median(lat) < 1500, `${where}: median ${median(lat)}`)
  }
})

await check('300 pages: pure relayout cost (layoutNow after a 1-char edit) at start / middle / end', async () => {
  for (const where of ['start', 'middle', 'end']) {
    const ms = await page.evaluate((where) => {
      const ed = window.ed.tiptap
      const size = ed.state.doc.content.size
      const pos = where === 'start' ? 3 : where === 'middle' ? Math.floor(size / 2) : size - 3
      const out = []
      for (let i = 0; i < 8; i++) {
        ed.commands.insertContentAt(pos, 'x')
        const t = performance.now()
        window.ed.layoutNow()
        out.push(performance.now() - t)
      }
      return out
    }, where)
    console.log(`      (layoutNow ${where}: median ${median(ms).toFixed(0)} ms, max ${Math.max(...ms).toFixed(0)} ms)`)
  }
})

await check('300 pages: holding a key (360 chars, no waits) ends consistent after settle; no char lost or reordered', async () => {
  await focusEditor()
  const before = await page.evaluate(() => {
    window.ed.tiptap.commands.setTextSelection(3)
    return window.ed.tiptap.state.doc.textContent.length
  })
  const text = Array.from({ length: 40 }, (_, i) => '\u0e01\u0e47\u0e17\u0e35\u0e48\u0e1c\u0e39\u0e49' + (i % 10)).join('') // 360 chars with combining marks
  const marker = text.replace(/[^\d]/g, '')
  const t0 = Date.now()
  await page.keyboard.type(text, { delay: 0 })
  const typedMs = Date.now() - t0
  await page.waitForTimeout(800)
  // the pages further down are brought up to date in the background: wait for the library to say it is done
  const t1 = Date.now()
  await page.waitForFunction(() => !window.ed.tiptap.view.dom.hasAttribute('data-ddt-pending'), null, { timeout: 60000 })
  const pendingMs = Date.now() - t1
  await settle()
  const doc = await page.evaluate(() => window.ed.tiptap.state.doc.textContent)
  console.log(`      (360 chars typed with delay 0 into 300-page doc: ${typedMs} ms wall; far pages done ${pendingMs + 800} ms after the last key)`)
  assert.equal(doc.length, before + [...text].length, 'typed chars lost or duplicated')
  assert.ok(doc.includes(text), 'typed text altered/reordered')
  const r = await invariantTol()
  assert.deepEqual(r.bad, [])
  assert.equal(r.overflow, 0)
  void marker
})

await check('20 pages: rapid typing 200 chars (Thai + Latin + Enter) with no waits, final invariant after settle', async () => {
  await mount(longDoc(40, 80))
  await focusEditor()
  await page.evaluate(() => window.ed.tiptap.commands.focus('start'))
  const text = '\u0e1e\u0e34\u0e21\u0e1e\u0e4c\u0e40\u0e23\u0e47\u0e27\u0e21\u0e32\u0e01\u0e46 \u0e01\u0e47\u0e17\u0e35\u0e48\u0e1c\u0e39\u0e49 quick brown fox '.repeat(6).slice(0, 200)
  await page.keyboard.type(text, { delay: 0 })
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press('Enter')
    await page.keyboard.type('\u0e1a\u0e23\u0e23\u0e17\u0e31\u0e14 ' + i, { delay: 0 })
  }
  await settle()
  await page.waitForTimeout(200)
  const r = await invariantTol()
  assert.deepEqual(r.bad, [])
  assert.equal(r.overflow, 0)
  assert.equal(r.spacers, r.pages - 1)
  const t = await page.evaluate(() => window.ed.tiptap.state.doc.textContent)
  assert.ok(t.startsWith(text))
})

await check('typing at the end of page N repeatedly (caret stays visible & not in spacer; invariant holds throughout)', async () => {
  await mount(longDoc(14, 80))
  await focusEditor()
  await page.evaluate(() => {
    const view = window.ed.tiptap.view
    const w = view.dom.querySelectorAll('.ddt-pb-line')[1]
    const pos = view.posAtDOM(w.parentNode, [...w.parentNode.childNodes].indexOf(w))
    window.ed.tiptap.commands.setTextSelection(pos - 1)
  })
  for (let i = 0; i < 60; i++) {
    await page.keyboard.type('ab ', { delay: 0 })
    if (i % 5 === 0) {
      await settle()
      const c = await caret()
      assert.ok(!c.inSpacer, 'caret in spacer after ' + i)
      const r = await invariantTol()
      assert.deepEqual(r.bad, [], 'iteration ' + i)
    }
  }
})

await check('baseline: relayout cost on 12 / 50 / 100 pages (printed)', async () => {
  for (const n of [24, 100, 200]) {
    await mount(longDoc(n, 80))
    const ms = await page.evaluate(() => {
      const ed = window.ed.tiptap
      const out = []
      for (let i = 0; i < 8; i++) {
        ed.commands.insertContentAt(3, 'x')
        const t = performance.now()
        window.ed.layoutNow()
        out.push(performance.now() - t)
      }
      return { pages: window.ed.getPageCount(), out }
    })
    console.log(`      (${ms.pages} pages: layoutNow median ${median(ms.out).toFixed(0)} ms)`)
  }
})

await q.finish()
