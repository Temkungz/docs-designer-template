// QA: 50-step undo/redo snapshot comparison, setLayout sweeps, font-size changes, narrow container, DPR 2, zoom.
// Run: node tests/browser/qa/undo-layout.spec.mjs
import assert from 'node:assert/strict'
import { createQa, longDoc, makeDoc, latinDoc, thaiParagraph } from './_qa.mjs'

const q = await createQa('undo-layout')
const { page, check, knownDefect, settle, mount, invariantTol: invariant, focusEditor } = q

const content = () => page.evaluate(() => JSON.stringify(window.ed.getValue().content))
/** Waits until the page spacers have stayed the same for three frames (at most 2 s); false = the layout was still moving. */
const steady = () =>
  page.evaluate(
    () =>
      new Promise((done) => {
        const read = () => [...document.querySelectorAll('.ddt-pagebreak')].map((e) => `${e.style.height}@${Math.round(e.getBoundingClientRect().bottom)}`).join()
        const t0 = performance.now()
        let last = read()
        let same = 0
        const tick = () => {
          const now = read()
          same = now === last ? same + 1 : 0
          last = now
          // in a long document the pages further down follow when the changes pause; the editor says while they are waiting
          if (same >= 3 && !document.querySelector('[data-ddt-pending]')) done(true)
          else if (performance.now() - t0 > 10000) done(false)
          else requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      }),
  )
/**
 * What is needed to tell why a line ran past its page (Windows Firefox): the block's lines as drawn, its page breaks and where
 * they sit in the text, and the same block laid out again without any break, to see whether the break changed the wrapping.
 */
const explain = ({ block, page: worstPage }) =>
  page.evaluate(([index, worstPage]) => {
    const pm = document.querySelector('.ProseMirror')
    const el = pm.children[index]
    const px = (mm) => (mm * 96) / 25.4
    const layout = window.ed.getLayout()
    const origin = pm.getBoundingClientRect().top + px(layout.marginsMm.top)
    const round = (v) => Math.round(v * 10) / 10
    const lines = (root) => {
      const out = []
      let offset = 0
      const range = document.createRange()
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        for (let i = 0; i < n.data.length; i++, offset++) {
          range.setStart(n, i)
          range.setEnd(n, i + 1)
          const r = range.getClientRects()[0]
          if (!r || !r.width) continue
          const last = out[out.length - 1]
          if (!last || r.top - last.raw > r.height / 2) out.push({ at: offset, raw: r.top, h: round(r.height) })
        }
      }
      return out
    }
    const breaks = [...el.querySelectorAll('.ddt-pagebreak')].map((s) => {
      const range = document.createRange()
      range.setStart(el, 0)
      range.setEndBefore(s.closest('.ddt-pb-line') ?? s)
      const r = s.getBoundingClientRect()
      return { page: s.dataset.ddtPage, at: range.toString().length, top: round(r.top - origin), bottom: round(r.bottom - origin), set: s.style.height }
    })
    const drawn = lines(el).map((l) => [l.at, round(l.raw - origin), l.h])
    const copy = el.cloneNode(true)
    let bare = null
    let without
    copy.querySelectorAll('.ddt-pb-line, .ddt-pagebreak').forEach((n) => n.remove())
    copy.normalize()
    copy.style.width = getComputedStyle(el).width
    copy.style.margin = '0'
    try {
      bare = document.createElement('div')
      bare.className = 'ProseMirror'
      bare.style.cssText = `width:${getComputedStyle(el).width};line-height:${pm.style.lineHeight};padding:0`
      bare.appendChild(copy)
      pm.parentElement.appendChild(bare)
      const top = copy.getBoundingClientRect().top
      without = lines(copy).map((l) => [l.at, round(l.raw - top), l.h])
    } finally {
      bare?.remove()
    }
    // the break that ends the page of the line that ran over, wherever it is
    const ends = [...pm.querySelectorAll('.ddt-pagebreak')]
      .filter((s) => Number(s.dataset.ddtPage) === worstPage)
      .map((s) => {
        let top = s.closest('.ddt-pb-line') ?? s
        while (top.parentElement !== pm) top = top.parentElement
        const r = s.getBoundingClientRect()
        return { tag: s.tagName, block: [...pm.children].indexOf(top), top: round(r.top - origin), bottom: round(r.bottom - origin), set: s.style.height }
      })
    return JSON.stringify({ ends, tag: el.tagName, top: round(el.getBoundingClientRect().top - origin), dpr: devicePixelRatio, font: getComputedStyle(el).fontSize, breaks, drawn, without })
  }, [block, worstPage])

const assertInv = async (label) => {
  await settle()
  const still = await steady()
  const r = await invariant()
  assert.deepEqual(r.bad, [], `${label}: bad breaks ${JSON.stringify(r.bad.slice(0, 3))}`)
  if (r.overflow) {
    const detail = await explain(r.worstLine).catch((e) => `explain failed: ${e.message}`)
    await page.evaluate(() => window.ed.layoutNow())
    const again = await invariant()
    assert.fail(
      `${label}: overflow, worst line ${r.worst.toFixed(1)} px past its page; layout ${still ? 'had settled' : 'was still moving after 10 s'}; ` +
        `after one more layout ${again.overflow} lines overflow; layout ${JSON.stringify(await page.evaluate(() => window.ed.getLayout()))}; ` +
        `${JSON.stringify(r.worstLine)}; block ${detail}`,
    )
  }
  assert.equal(r.spacers, r.pages - 1, `${label}: spacers ${r.spacers} vs pages ${r.pages}`)
  return r
}

await check('50 heavy edits (type/Enter/bold/size/list/table/delete), then 50x Ctrl+Z restores every intermediate snapshot, 50x Ctrl+Shift+Z replays them', async () => {
  await mount(longDoc(8, 60))
  await focusEditor()
  await page.evaluate(() => window.ed.tiptap.commands.focus('start'))
  const snaps = [await content()]
  const ops = [
    () => page.keyboard.type('\u0e40\u0e1e\u0e34\u0e48\u0e21\u0e02\u0e49\u0e2d\u0e04\u0e27\u0e32\u0e21\u0e44\u0e17\u0e22 \u0e01\u0e47\u0e17\u0e35\u0e48\u0e1c\u0e39\u0e49 '),
    () => page.keyboard.press('Enter'),
    () => page.evaluate(() => window.ed.tiptap.chain().selectAll().toggleBold().run()),
    () => page.evaluate(() => window.ed.tiptap.chain().selectAll().toggleBold().run()),
    () => page.evaluate(() => window.ed.tiptap.chain().focus().setTextSelection(5).toggleBulletList().run()),
    () => page.keyboard.type('\u0e23\u0e32\u0e22\u0e01\u0e32\u0e23'),
    () => page.evaluate(() => window.ed.tiptap.chain().focus('end').insertTable({ rows: 3, cols: 2 }).run()),
    () => page.evaluate(() => window.ed.tiptap.chain().focus().setTextSelection(3).setFontSize(30).run()),
    () => page.keyboard.press('Control+End'),
    () => page.keyboard.press('Backspace'),
    () => page.evaluate(() => window.ed.tiptap.chain().focus('start').insertContent('<h2>\u0e2b\u0e31\u0e27\u0e02\u0e49\u0e2d</h2>').run()),
    () => page.keyboard.press('Delete'),
  ]
  let n = 0
  while (snaps.length < 51) {
    const op = ops[n++ % ops.length]
    await op()
    await page.waitForTimeout(520) // exceed prosemirror-history newGroupDelay (500ms) so each op is its own undo step
    const c = await content()
    if (c === snaps.at(-1)) continue // an op that was a no-op (e.g. toggled to same state)
    snaps.push(c)
  }
  await settle()
  await assertInv('after 50 edits')
  assert.equal(snaps.length, 51)
  await focusEditor()
  for (let i = 49; i >= 0; i--) {
    await page.keyboard.press('Control+z')
    await page.waitForTimeout(30)
    const c = await content()
    if (c !== snaps[i]) {
      const j = snaps.indexOf(c)
      throw new Error(`after undo #${50 - i} document != snapshot ${i} (matches snapshot ${j})`)
    }
  }
  await assertInv('after 50 undos')
  for (let i = 1; i <= 50; i++) {
    await page.keyboard.press('Control+Shift+z')
    await page.waitForTimeout(30)
    const c = await content()
    if (c !== snaps[i]) throw new Error(`after redo #${i} document != snapshot ${i} (matches ${snaps.indexOf(c)})`)
  }
  await assertInv('after 50 redos')
})

await check('setLayout sweep on a 20-page doc: margins 5..60mm, lineHeight 1..2 -> invariant holds after every change', async () => {
  const doc = longDoc(36, 80)
  await mount(doc)
  const pagesByMargin = []
  for (const mm of [5, 10, 20, 25.4, 40, 60]) {
    await page.evaluate((mm) => window.ed.setLayout({ marginsMm: { top: mm, right: mm, bottom: mm, left: mm } }), mm)
    const r = await assertInv(`margin ${mm}`)
    pagesByMargin.push(r.pages)
  }
  console.log('      (pages by margin 5,10,20,25.4,40,60:', pagesByMargin.join(','), ')')
  for (let i = 1; i < pagesByMargin.length; i++) assert.ok(pagesByMargin[i] >= pagesByMargin[i - 1], 'bigger margins must not reduce page count')
  await page.evaluate(() => window.ed.setLayout({ marginsMm: { top: 20, right: 20, bottom: 20, left: 20 } }))
  const pagesByLh = []
  for (const lh of [1, 1.15, 1.3, 1.5, 1.75, 2]) {
    await page.evaluate((lh) => window.ed.setLayout({ lineHeight: lh }), lh)
    const r = await assertInv(`lineHeight ${lh}`)
    pagesByLh.push(r.pages)
  }
  console.log('      (pages by lineHeight 1,1.15,1.3,1.5,1.75,2:', pagesByLh.join(','), ')')
  for (let i = 1; i < pagesByLh.length; i++) assert.ok(pagesByLh[i] >= pagesByLh[i - 1])
  // asymmetric margins that ran a line over in Firefox on Windows, then rapid random changes
  for (const [top, right, bottom, left, lh] of [[10.8, 18.1, 27.2, 38.4, 1.8], [10.5, 52, 14.8, 8.7, 1.7], [41.4, 54.4, 10.2, 39, 1.3]]) {
    const m = { top, right, bottom, left }
    await page.evaluate(({ m, lh }) => window.ed.setLayout({ marginsMm: m, lineHeight: lh }), { m, lh })
    await assertInv(`seen failing ${JSON.stringify(m)} lh=${lh}`)
  }
  const rnd = (a, b) => Math.round((a + Math.random() * (b - a)) * 10) / 10
  for (let i = 0; i < 25; i++) {
    const m = { top: rnd(5, 60), right: rnd(5, 60), bottom: rnd(5, 60), left: rnd(5, 60) }
    const lh = rnd(1, 2)
    await page.evaluate(({ m, lh }) => window.ed.setLayout({ marginsMm: m, lineHeight: lh }), { m, lh })
    await assertInv(`random ${JSON.stringify(m)} lh=${lh}`)
  }
})

await check('setLayout round-trips: getLayout reflects clamped values; out-of-range and invalid inputs are clamped, never NaN', async () => {
  await mount(longDoc(6, 40))
  const l = await page.evaluate(() => {
    window.ed.setLayout({ marginsMm: { top: -5, right: 999, bottom: NaN, left: '12' }, lineHeight: 99 })
    return window.ed.getLayout()
  })
  assert.equal(l.marginsMm.top, 5)
  assert.equal(l.marginsMm.right, 60)
  assert.ok(Number.isFinite(l.marginsMm.bottom))
  assert.equal(l.marginsMm.left, 12)
  assert.equal(l.lineHeight, 3)
  await assertInv('clamped layout')
})

await check('paper sizes: every named size, landscape and custom keep the invariant; an unknown name leaves the size as it is', async () => {
  await mount(longDoc(10, 60))
  const papers = [
    { size: 'Letter' },
    { size: 'Legal', orientation: 'landscape' },
    { size: 'A5' },
    { size: 'A3', orientation: 'portrait' },
    { size: 'custom', widthMm: 100, heightMm: 100 },
    { size: 'custom', widthMm: 600, heightMm: 300 },
    { size: 'A4' },
  ]
  for (const paper of papers) {
    await page.evaluate((patch) => window.ed.setLayout(patch), paper)
    assert.equal(await page.evaluate(() => window.ed.getLayout().size), paper.size)
    await assertInv(`paper ${JSON.stringify(paper)}`)
  }
  const size = await page.evaluate(() => {
    window.ed.setLayout({ size: 'B9' })
    return window.ed.getLayout().size
  })
  assert.equal(size, 'A4')
  await assertInv('after an unknown size')
})

await check('a long A5 document keeps every page on its page top (spacer heights must not add up rounding errors)', async () => {
  const doc = latinDoc(68, 16)
  doc.layout.size = 'A5'
  await mount(doc)
  const r = await assertInv('long A5')
  assert.ok(r.pages > 140, `only ${r.pages} pages: too short to show a drift`)
})

await check('undo and redo of text still work after the paper size changed', async () => {
  await mount(longDoc(6, 40))
  const first = await content()
  await focusEditor()
  await page.keyboard.type('abc')
  const typed = await content()
  await page.evaluate(() => window.ed.setLayout({ size: 'A5', orientation: 'landscape' }))
  await settle()
  await page.keyboard.press('ControlOrMeta+z')
  assert.equal(await content(), first)
  await page.keyboard.press('ControlOrMeta+Shift+z')
  assert.equal(await content(), typed)
  // The paper is a setting of the document like the margins: it is not part of the undo history.
  assert.equal(await page.evaluate(() => window.ed.getLayout().size), 'A5')
  await assertInv('after undo and redo')
})

await check('lineHeight 3 with 5mm margins (spacer shorter than the line strut) keeps page tops aligned', async () => {
  await mount(longDoc(14, 60))
  await page.evaluate(() => window.ed.setLayout({ marginsMm: { top: 5, right: 20, bottom: 5, left: 20 }, lineHeight: 3 }))
  await assertInv('lh3 m5')
})

// Firefox on Windows can take the last word of the line above a break to a line of its own. Chromium and WebKit do not, so the
// same thing is forced here: a word joiner with a wide padding in front of the spacer, which may not wrap away from that word.
await check('a spacer that takes the end of the line above onto an extra line does not push that line past the page', async () => {
  const style = await page.addStyleTag({ content: '.ddt-pb-line::before{content:"\\2060";padding-left:1.5em}' })
  try {
    for (const lineHeight of [1.5, 1.8]) {
      for (const mm of [10.8, 20, 25.4]) {
        const doc = longDoc(36, 80)
        doc.layout = { ...doc.layout, lineHeight, marginsMm: { top: mm, right: mm, bottom: mm, left: mm } }
        await mount(doc)
        for (const pass of ['first layout', 'laid out again']) {
          const r = await invariant()
          assert.deepEqual(r.bad, [], `${lineHeight}/${mm}mm ${pass}: a page does not start on its page top`)
          assert.equal(r.overflow, 0, `${lineHeight}/${mm}mm ${pass}: ${r.overflow} lines run into a margin, worst ${JSON.stringify(r.worstLine)}`)
          await page.evaluate(() => window.ed.layoutNow())
          await settle()
        }
      }
    }
  } finally {
    await style.evaluate((el) => el.remove())
  }
})

await check('font-size changes over the whole doc (8,11,16,28,48,72pt) keep the invariant; mixed sizes inside one paragraph too', async () => {
  await mount(latinDoc(16, 14))
  await focusEditor()
  for (const pt of [8, 11, 16, 28, 48, 72]) {
    await page.evaluate((pt) => window.ed.tiptap.chain().selectAll().setFontSize(pt).run(), pt)
    await assertInv(`font ${pt}pt`)
  }
  await page.evaluate(() => window.ed.tiptap.chain().selectAll().unsetFontSize().run())
  // alternate sizes word by word in paragraph 0
  await page.evaluate(() => {
    const ed = window.ed.tiptap
    const sizes = [10, 40, 14, 60, 12]
    const text = ed.state.doc.firstChild.textContent
    let pos = 1
    let i = 0
    for (const w of text.split(' ')) {
      ed.chain().setTextSelection({ from: pos, to: pos + w.length }).setFontSize(sizes[i++ % sizes.length]).run()
      pos += w.length + 1
    }
  })
  await assertInv('mixed sizes')
})

await check('font sizes >= 150pt (API allows up to 400pt) paginate correctly, also where the page break is inside the large text', async () => {
  const fails = []
  for (const size of [150, 250, 400]) {
    const doc = longDoc(5, 40)
    doc.content.content.splice(2, 0, { type: 'paragraph', content: [{ type: 'text', text: 'abc def ghi jkl mno pqr', marks: [{ type: 'textStyle', attrs: { fontSize: size } }] }] })
    await mount(doc)
    await settle()
    const r = await invariant()
    if (r.bad.length || r.overflow) fails.push(`${size}pt: ${r.bad.length} misplaced breaks (max |d| ${Math.round(Math.max(0, ...r.bad.map((b) => Math.abs(b.d))))}px), ${r.overflow} lines overflow the bottom margin, pages=${r.pages}`)
  }
  assert.equal(fails.length, 0, fails.join('\n'))
})

await check('typing right after a page break inside large text keeps the size (the spacer splits the size span in the DOM)', async () => {
  for (const [size, words] of [[48, 500], [250, 60]]) {
    const text = Array.from({ length: words }, (_, i) => `word${i}`).join(' ')
    await mount({ ...latinDoc(1, 2), content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text, marks: [{ type: 'textStyle', attrs: { fontSize: size } }] }] }] } })
    await settle()
    await focusEditor()
    await page.evaluate(() => {
      const wrap = document.querySelector('.ddt-pb-line')
      const at = [...wrap.parentNode.childNodes].indexOf(wrap)
      window.ed.tiptap.commands.setTextSelection(window.ed.tiptap.view.posAtDOM(wrap.parentNode, at))
    })
    await page.keyboard.type('abc \u0e01\u0e49\u0e32 ', { delay: 20 })
    await settle()
    const sizes = await page.evaluate(() => {
      const out = []
      window.ed.tiptap.state.doc.firstChild.forEach((n) => out.push(n.marks.map((m) => m.attrs.fontSize).join()))
      return out
    })
    assert.deepEqual(sizes, [String(size)], `${size}pt: typed text lost the size`)
    await assertInv(`typed at a break inside ${size}pt`)
  }
})

await check('typing while a size is set at a page end: new text takes the size, layout stays valid', async () => {
  await mount(latinDoc(10, 14))
  await focusEditor()
  await page.evaluate(() => window.ed.tiptap.commands.focus('end'))
  await page.evaluate(() => window.ed.tiptap.commands.setFontSize(48))
  await page.keyboard.type('BIG TEXT AT THE END ', { delay: 0 })
  await page.keyboard.press('Enter')
  await page.keyboard.type('and another one', { delay: 0 })
  await assertInv('typing 48pt')
})

await check('very narrow container (400px wide host, 400px viewport): layout valid, typing works, no console error', async () => {
  await page.setViewportSize({ width: 400, height: 800 })
  await page.evaluate(() => {
    document.getElementById('app').style.width = '400px'
  })
  await mount(longDoc(14, 60))
  await assertInv('narrow')
  await focusEditor()
  await page.evaluate(() => window.ed.tiptap.commands.focus('end'))
  await page.keyboard.type('narrow typing \u0e01\u0e47\u0e17\u0e35\u0e48\u0e1c\u0e39\u0e49', { delay: 0 })
  const ok = await page.evaluate(() => window.ed.tiptap.state.doc.textContent.endsWith('narrow typing \u0e01\u0e47\u0e17\u0e35\u0e48\u0e1c\u0e39\u0e49'))
  assert.ok(ok)
  await assertInv('narrow typing')
  const sc = await page.evaluate(() => {
    const r = document.querySelector('.ddt-root')
    return { sw: r.scrollWidth, cw: r.clientWidth, docOverflowX: document.documentElement.scrollWidth > window.innerWidth }
  })
  console.log(`      (narrow: ddt-root scrollWidth ${sc.sw} / clientWidth ${sc.cw}; page-level horizontal overflow: ${sc.docOverflowX})`)
  await page.setViewportSize({ width: 1100, height: 900 })
  await page.evaluate(() => (document.getElementById('app').style.width = ''))
})

await check('host inside CSS zoom / transform:scale (zoom 1.25, 0.75): breaks still on page tops and the page count equals the unscaled one', async () => {
  await mount(longDoc(14, 60))
  const base = await page.evaluate(() => window.ed.getPageCount())
  const fails = []
  for (const [mode, z] of [['zoom', 1.25], ['zoom', 0.75], ['transform', 1.25]]) {
    await mount(longDoc(14, 60))
    await page.evaluate(([mode, z]) => {
      const a = document.getElementById('app')
      if (mode === 'zoom') a.style.zoom = String(z)
      else {
        a.style.transform = `scale(${z})`
        a.style.transformOrigin = '0 0'
      }
      window.ed.layoutNow()
    }, [mode, z])
    await settle()
    const res = await page.evaluate((z) => {
      const pm = document.querySelector('.ProseMirror')
      const px = (mm) => (mm * 96) / 25.4
      const pitch = px(297) + 38
      const origin = pm.getBoundingClientRect().top / z + px(20)
      return { pages: window.ed.getPageCount(), d: [...pm.querySelectorAll('.ddt-pagebreak')].map((s, i) => s.getBoundingClientRect().bottom / z - origin - (i + 1) * pitch) }
    }, z)
    await page.evaluate(() => {
      const a = document.getElementById('app')
      a.style.zoom = ''
      a.style.transform = ''
    })
    if (res.pages !== base || res.d.some((d) => Math.abs(d) > 0.5)) fails.push(`${mode} ${z}: pages ${res.pages} (expected ${base}), first break off by ${res.d[0]?.toFixed(0)}px`)
  }
  assert.equal(fails.length, 0, fails.join('\n'))
})

await check('devicePixelRatio 2 and 1.5 (fresh context): invariant holds after mount and after typing', async () => {
  const { bundleLibrary } = await import('../_shared/harness.mjs')
  const code = await bundleLibrary()
  for (const dpr of [2, 1.5]) {
    const ctx = await q.browser.newContext({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: dpr })
    const p = await ctx.newPage()
    const errs = []
    p.on('pageerror', (e) => errs.push(String(e)))
    await p.setContent('<!doctype html><html><body style="margin:0"><div id="app"></div></body></html>')
    await p.addScriptTag({ content: code })
    const { pageInvariant, makeDoc, thaiParagraph } = await import('../_shared/harness.mjs')
    await p.evaluate((doc) => {
      window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc })
      window.ed.layoutNow()
    }, makeDoc(Array.from({ length: 24 }, (_, i) => thaiParagraph(i, 80))))
    let r = await p.evaluate(pageInvariant)
    assert.deepEqual(r.bad, [], `dpr ${dpr} mount`)
    assert.equal(r.overflow, 0)
    await p.evaluate(() => window.ed.tiptap.view.focus())
    await p.waitForTimeout(260)
    await p.keyboard.press('Control+Home')
    await p.keyboard.type('\u0e1e\u0e34\u0e21\u0e1e\u0e4c\u0e17\u0e14\u0e2a\u0e2d\u0e1a dpr ' + '\u0e02\u0e49\u0e2d\u0e04\u0e27\u0e32\u0e21 '.repeat(60), { delay: 0 })
    await p.waitForTimeout(150)
    r = await p.evaluate(pageInvariant)
    assert.deepEqual(r.bad, [], `dpr ${dpr} typing`)
    assert.equal(r.overflow, 0)
    assert.deepEqual(errs, [])
    await ctx.close()
  }
})

await q.finish()
