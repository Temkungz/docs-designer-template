// QA: a line taller than the content area of a page (a very large font size on a small page, e.g. 400pt on A5).
// With `tallLineOverflow: 'clip'` (default) the line is limited to the content area, the text after it starts on the next page top and
// what its glyphs draw beyond the paper is cut off; with 'visible' the line keeps its full height (the old behaviour).
// Run: node tests/browser/qa/tall-line.spec.mjs
import assert from 'node:assert/strict'
import { createQa, makeDoc, thaiParagraph } from './_qa.mjs'

const q = await createQa('tall-line')
const { page, check, chromiumCheck, settle, mount, invariantTol } = q

const big = (text, pt) => ({ type: 'paragraph', content: [{ type: 'text', text, marks: [{ type: 'textStyle', attrs: { fontSize: pt } }] }] })
const landscape = { size: 'A5', orientation: 'landscape' }
const docOf = (paras, layout = {}) => makeDoc(paras, layout)

/** The paragraphs of the editor (not the spacers): where each one starts and ends on the page, in editor pixels from the first content top. */
const paragraphs = () =>
  page.evaluate(() => {
    const pm = document.querySelector('.ProseMirror')
    const px = (mm) => (mm * 96) / 25.4
    const L = window.ed.getLayout()
    const sheet = window.DDT.pageSizeMm(L).height
    const pitch = px(sheet) + 38
    const origin = pm.getBoundingClientRect().top + px(L.marginsMm.top)
    const content = px(sheet - L.marginsMm.top - L.marginsMm.bottom - 3)
    return {
      pitch,
      content,
      list: [...pm.children]
        .filter((e) => !e.classList.contains('ddt-pagebreak'))
        .map((e) => {
          const r = e.getBoundingClientRect()
          return { text: e.textContent.slice(0, 6), top: r.top - origin, bottom: r.bottom - origin, clip: e.hasAttribute('data-ddt-clip') }
        }),
    }
  })
/** How far a block starts below the top of the page it is on. */
const belowPageTop = (top, pitch) => top - Math.round(top / pitch) * pitch

/**
 * How much taller than the capped box (the content area) the line of a very large font may be. The box of the big font is centred on the
 * middle of the font's own ascent and descent, so when the cap is much smaller than the font the baseline can lie outside it, and the
 * small text of the paragraph (its "strut", which sits on the baseline) then makes the line taller by what sticks out. That depends on
 * the font (Liberation on Linux, a system font on a Mac, Segoe or Arial on Windows), so it is worked out from the font that is really used:
 * the strut's own line height, plus how far the baseline lies below the capped box ((ascent - descent - cap) / 2, when that is positive), plus
 * 8 px for rounding and for the small text's own line box, which differs a little by engine (measured on a Mac: 3.6 px in Chromium, 4.2 px in WebKit).
 */
const strutAllowance = (index, content) =>
  page.evaluate(
    ([index, content]) => {
      const p = [...document.querySelector('.ProseMirror').children].filter((e) => !e.classList.contains('ddt-pagebreak'))[index]
      const span = p.querySelector('span[data-ddt-big]') || p // the span of the big font, not the first span of the paragraph
      const cs = getComputedStyle(span)
      const ctx = document.createElement('canvas').getContext('2d')
      ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
      const m = ctx.measureText('H')
      const ascent = m.fontBoundingBoxAscent
      const descent = m.fontBoundingBoxDescent
      const pcs = getComputedStyle(p)
      const strut = parseFloat(pcs.lineHeight) || parseFloat(pcs.fontSize) * 1.5
      const below = Math.max(0, (ascent - descent - content) / 2)
      return { allowance: strut + below + 8, ascent, descent, strut }
    },
    [index, content],
  )

for (const [name, layout, strutMayShow = false] of [
  ['A5 portrait', { size: 'A5' }],
  ['A5 landscape', landscape, true],
  // (the 3 px of slack is the rounding of a line box; Firefox makes it 1 to 2 px taller.)
  // Where the third entry is true, the strut of the paragraph may add to the line (see strutAllowance); it depends on the font.
  // A page this small is beyond what a line can be limited to: the paragraph's own small text (its "strut") sits below the capped box of
  // a font that is far larger than the page, and the line grows by a few tens of pixels. The pages still start where they should.
  ['custom 100 x 100 mm', { size: 'custom', widthMm: 100, heightMm: 100, marginsMm: { top: 10, right: 10, bottom: 10, left: 10 } }, true],
]) {
  await check(`${name}: a 400pt line fits the content area and the next paragraph starts at a page top`, async () => {
    await mount(docOf([thaiParagraph(0, 10), big('H', 400), thaiParagraph(1, 10)], layout))
    await settle()
    const { pitch, content, list } = await paragraphs()
    const tall = list[1]
    // A5 pages: the line is the capped box to within the rounding. A page as small as the custom one: the strut may add its share.
    const a = await strutAllowance(1, content)
    const allowed = strutMayShow ? a.allowance : 3
    assert.ok(
      tall.bottom - tall.top <= content + allowed,
      `the line is ${Math.round(tall.bottom - tall.top)} px, the content area ${Math.round(content)} px (allowed ${Math.round(allowed)}; font ascent ${Math.round(a.ascent)}, descent ${Math.round(a.descent)}, strut ${Math.round(a.strut)})`,
    )
    assert.ok(Math.abs(belowPageTop(tall.top, pitch)) < 1.5, 'the tall line does not start at a page top')
    assert.ok(Math.abs(belowPageTop(list[2].top, pitch)) < 1.5, `the paragraph after it starts ${belowPageTop(list[2].top, pitch).toFixed(1)} px from a page top`)
    assert.equal((await invariantTol()).bad.length, 0)
  })
}

await check('A5 landscape: a tall line at the very top and several in a row each take one page', async () => {
  await mount(docOf([big('H', 400), big('H', 400), big('H', 400), thaiParagraph(1, 10)], landscape))
  await settle()
  const { pitch, list } = await paragraphs()
  list.forEach((p, i) => assert.ok(Math.abs(belowPageTop(p.top, pitch)) < 1.5, `paragraph ${i} starts ${belowPageTop(p.top, pitch).toFixed(1)} px from a page top`))
  assert.equal(await page.evaluate(() => window.ed.getPageCount()), 4)
})

await check('A5 landscape: a paragraph of several tall lines (a word wider than the page) puts every line on a page of its own', async () => {
  await mount(docOf([thaiParagraph(0, 10), big('Hello World', 400), thaiParagraph(1, 10)], landscape))
  await settle()
  const { pitch, content, list } = await paragraphs()
  const lines = await page.evaluate(() => {
    const pm = document.querySelector('.ProseMirror')
    const origin = pm.getBoundingClientRect().top + (window.ed.getLayout().marginsMm.top * 96) / 25.4
    const p = [...pm.children].find((e) => e.textContent.startsWith('Hello'))
    // the middle of every glyph box (the text, not the spacers): one per line, and each must be inside its own page
    const rects = []
    const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.parentElement.closest('.ddt-pagebreak, .ddt-pb-line')) continue
      const range = document.createRange()
      range.selectNodeContents(n)
      rects.push(...range.getClientRects())
    }
    const mids = rects.filter((r) => r.height > 0).map((r) => (r.top + r.bottom) / 2 - origin).sort((a, b) => a - b)
    return mids.filter((m, i) => i === 0 || m - mids[i - 1] > 40)
  })
  assert.ok(lines.length >= 3, `expected several lines, got ${lines.length}`)
  const pages = lines.map((mid) => Math.floor(mid / pitch))
  assert.equal(new Set(pages).size, lines.length, `lines share a page: ${pages}`)
  assert.ok(Math.abs(belowPageTop(list[list.length - 1].top, pitch)) < 1.5, 'the paragraph after the tall one does not start at a page top')
  assert.ok(content > 0)
  assert.equal((await invariantTol()).bad.length, 0)
})

await check('only a tall paragraph is clipped; normal text gets no clip', async () => {
  await mount(docOf([thaiParagraph(0, 10), big('y', 400), thaiParagraph(1, 10)], landscape))
  await settle()
  const { list } = await paragraphs()
  assert.deepEqual(list.map((p) => p.clip), [false, true, false])
  await mount(docOf([thaiParagraph(0, 10), big('y', 100), thaiParagraph(1, 10)], landscape))
  await settle()
  assert.deepEqual((await paragraphs()).list.map((p) => p.clip), [false, false, false], 'a 100pt line fits the page and needs no clip')
})

/** The sheets a clip-path lets through: how many bands, and whether the caret (as tall as the font, taller than the line) leaves them. */
async function clipBands() {
  return page.evaluate(() => {
    const pm = document.querySelector('.ProseMirror')
    const p = [...pm.children].find((e) => e.hasAttribute('data-ddt-clip'))
    const points = p.getAttribute('style').match(/polygon\((.*)\)/)[1].split(',')
    const ys = points.map((pt) => parseFloat(pt.trim().split(' ').pop())) // the y of each point, four points a sheet
    const bands = []
    for (let i = 0; i + 3 < ys.length; i += 4) bands.push([ys[i], ys[i + 2]])
    const tn = document.createTreeWalker(p, NodeFilter.SHOW_TEXT).nextNode()
    const range = document.createRange()
    range.setStart(tn, 1)
    range.collapse(true)
    const caret = range.getClientRects()[0]
    const r = p.getBoundingClientRect()
    return { bands, caret: [caret.top - r.top, caret.bottom - r.top], line: [0, r.height] }
  })
}
for (const [name, layout] of [['A5 landscape', landscape], ['custom 100 mm square', { size: 'custom', widthMm: 100, heightMm: 100 }]]) {
  await check(`${name}: the caret of a tall line is cut at the paper edge, it never shows on the sheet before or after`, async () => {
    await mount(docOf([thaiParagraph(0, 10), big('Y', 400), thaiParagraph(1, 10)], layout))
    await settle()
    const { bands, caret, line } = await clipBands()
    const { content } = await paragraphs()
    assert.equal(bands.length, 1, `one sheet lets the line through, got ${bands.length}`)
    assert.ok(caret[1] - caret[0] > line[1] - line[0], 'the caret is taller than the line box (the font, not the line height, sets it)')
    // the capped box (the content area) is on the sheet; what the strut of the paragraph adds below it may reach past the paper on a tiny page
    const covered = Math.min(line[1], line[0] + content)
    assert.ok(bands[0][0] <= line[0] + 1 && bands[0][1] >= covered - 1, `the sheet covers the capped line (the sheet ends ${Math.round(bands[0][1])} px below the line top, the capped line ${Math.round(covered)} px)`)
  })
}

await check("tallLineOverflow: 'visible' keeps the old behaviour (full line height, no clip)", async () => {
  await mount(docOf([thaiParagraph(0, 10), big('y', 400), thaiParagraph(1, 10)], landscape), { tallLineOverflow: 'visible' })
  await settle()
  const { content, list } = await paragraphs()
  assert.ok(list[1].bottom - list[1].top > content + 100, 'the line was limited')
  assert.equal(list[1].clip, false)
  assert.equal(await page.evaluate(() => document.querySelector('.ddt-root').getAttribute('data-ddt-tall-line')), 'visible')
})

await check('the default is clip, and an unknown value falls back to clip and is reported', async () => {
  await mount(docOf([thaiParagraph(0, 10)], landscape))
  assert.equal(await page.evaluate(() => document.querySelector('.ddt-root').getAttribute('data-ddt-tall-line')), 'clip')
  const reported = await page.evaluate(() => {
    const reports = []
    window.ed?.destroy()
    window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), tallLineOverflow: 'sideways', onInvalidData: (r) => reports.push(r.issues.map((i) => i.path)) })
    return { reports, attr: document.querySelector('.ddt-root').getAttribute('data-ddt-tall-line') }
  })
  assert.equal(reported.attr, 'clip')
  assert.deepEqual(reported.reports.flat(), ['options.tallLineOverflow'])
})

/** Colour of one pixel of a screenshot, read back through a canvas. */
async function pixelRows(clip) {
  const png = await page.screenshot({ clip })
  return page.evaluate(async (b64) => {
    const img = new Image()
    img.src = 'data:image/png;base64,' + b64
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    const g = c.getContext('2d')
    g.drawImage(img, 0, 0)
    const rows = []
    for (let y = 0; y < img.height; y++) {
      let dark = 0
      const d = g.getImageData(0, y, img.width, 1).data
      for (let x = 0; x < img.width; x++) if (d[x * 4] < 90 && d[x * 4 + 1] < 90 && d[x * 4 + 2] < 90) dark++
      rows.push(dark)
    }
    return rows
  }, png.toString('base64'))
}

await chromiumCheck('what the glyphs of a tall line draw beyond the sheet is cut off: no ink in the gap between two pages', async () => {
  // "y" at 400pt: its tail hangs below the line box, past the bottom of the sheet on A5 landscape
  for (const [mode, expectInk] of [['clip', false], ['visible', true]]) {
    await mount(docOf([thaiParagraph(0, 10), big('y', 400), thaiParagraph(1, 10)], landscape), { tallLineOverflow: mode })
    await settle()
    const geo = await page.evaluate(() => {
      const card = [...document.querySelectorAll('.ddt-pagecard')]
      const b = card[1].getBoundingClientRect()
      const next = card[2].getBoundingClientRect()
      window.scrollTo(0, 0)
      return { x: b.left + window.scrollX, bottom: b.bottom + window.scrollY, nextTop: next.top + window.scrollY, width: b.width }
    })
    await page.setViewportSize({ width: 1100, height: Math.ceil(geo.nextTop + 200) })
    const rows = await pixelRows({ x: geo.x, y: geo.bottom + 2, width: geo.width, height: geo.nextTop - geo.bottom - 4 })
    const ink = rows.reduce((a, b) => a + b, 0)
    assert.equal(ink > 0, expectInk, `${mode}: ${ink} dark pixels in the gap`)
  }
  await page.setViewportSize({ width: 1100, height: 900 })
})

const textLinesOf = (index) =>
  page.evaluate((index) => {
    const pm = document.querySelector('.ProseMirror')
    const px = (mm) => (mm * 96) / 25.4
    const L = window.ed.getLayout()
    const sheet = window.DDT.pageSizeMm(L).height
    const pitch = px(sheet) + 38
    const origin = pm.getBoundingClientRect().top + px(L.marginsMm.top)
    const content = px(sheet - L.marginsMm.top - L.marginsMm.bottom - 3)
    const p = [...pm.children].filter((e) => !e.classList.contains('ddt-pagebreak'))[index]
    // the rectangles of the text itself (the page-break spacers inside the paragraph are not text)
    const rects = []
    const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const range = document.createRange()
      range.selectNodeContents(n)
      rects.push(...range.getClientRects())
    }
    const small = rects.filter((r) => r.height > 0 && r.height < 60).map((r) => {
      const y = r.top - origin
      const page = Math.floor((y + 40) / pitch)
      return { page, top: y - page * pitch, bottom: r.bottom - origin - page * pitch }
    })
    const tall = rects.filter((r) => r.height >= 60).map((r) => Math.floor(((r.top + r.bottom) / 2 - origin) / pitch))
    return { content, small, tall, pages: window.ed.getPageCount() }
  }, index)

await check('small text after a tall glyph in the same paragraph starts on the page after it and never runs over the glyph', async () => {
  const mk = (text, pt) => ({ type: 'text', text, ...(pt ? { marks: [{ type: 'textStyle', attrs: { fontSize: pt } }] } : {}) })
  for (const layout of [landscape, { size: 'A5' }]) {
    await mount(docOf([thaiParagraph(0, 10), { type: 'paragraph', content: [mk('abc def '), mk('Hy Hy', 400), mk(' ghi jkl ' + 'mno '.repeat(30))] }, thaiParagraph(1, 10)], layout))
    await settle()
    const { content, small, tall, pages } = await textLinesOf(1)
    assert.ok(tall.length >= 2 && pages >= 4, `${JSON.stringify(layout)}: the tall glyphs have a page each (${tall}, ${pages} pages)`)
    // small text that stands on the line of a tall glyph sits on its baseline, which can lie below the capped box (see strutAllowance)
    const { allowance } = await strutAllowance(1, content)
    for (const r of small) assert.ok(r.bottom <= content + allowance, `${JSON.stringify(layout)}: a small line ends ${r.bottom - content}px below the content area (page ${r.page}, allowed ${Math.round(allowance)})`)
    // the small lines that come after the last tall glyph are on a page of their own (the glyph's page ends with its own line)
    const lastTall = Math.max(...tall)
    const after = small.filter((r) => r.page > lastTall)
    assert.ok(after.length >= 2, `${JSON.stringify(layout)}: the text after the glyph moved to the next page`)
    assert.ok(Math.min(...after.map((r) => r.top)) < 12, `${JSON.stringify(layout)}: the text after the glyph starts at the top of its page`)
  }
})

await check('ordinary text is laid out as before: 16 pt at line spacing 1.5 and 3 is as high with and without the limit', async () => {
  const heights = {}
  for (const lineHeight of [1.5, 3]) {
    for (const mode of ['clip', 'visible']) {
      const sized = (text) => ({ type: 'text', text, marks: [{ type: 'textStyle', attrs: { fontSize: 16 } }] })
      const lines = ['one two three four five six', 'seven', 'eight', 'nine', 'ten']
      const content = lines.flatMap((t, i) => (i ? [{ type: 'hardBreak' }, sized(t)] : [sized(t)]))
      await mount(docOf([{ type: 'paragraph', content }], { lineHeight }), { tallLineOverflow: mode })
      await settle()
      heights[`${lineHeight}/${mode}`] = await page.evaluate(() => document.querySelector('.ProseMirror p').getBoundingClientRect().height)
    }
    assert.ok(Math.abs(heights[`${lineHeight}/clip`] - heights[`${lineHeight}/visible`]) < 0.5, JSON.stringify(heights))
  }
})

await check('editing a document with a tall line keeps the layout stable (type, delete, undo)', async () => {
  await mount(docOf([thaiParagraph(0, 10), big('H', 400), thaiParagraph(1, 10)], landscape))
  await settle()
  const before = JSON.stringify((await paragraphs()).list.map((p) => [Math.round(p.top), Math.round(p.bottom)]))
  await page.evaluate(() => window.ed.tiptap.chain().focus('end').insertContent(' more').run())
  await settle()
  assert.equal((await invariantTol()).bad.length, 0)
  await page.evaluate(() => window.ed.tiptap.commands.undo())
  await settle()
  assert.equal(JSON.stringify((await paragraphs()).list.map((p) => [Math.round(p.top), Math.round(p.bottom)])), before)
})

await q.finish()
