// QA: a table row taller than a page is split over pages, and a header row is not left alone at the foot of a page.
// Run: node tests/browser/qa/table-split.spec.mjs
import assert from 'node:assert/strict'
import { createQa, longDoc, makeDoc, thaiParagraph } from './_qa.mjs'

const q = await createQa('table-split')
const { page, check, chromiumCheck, settle, mount, invariantTol, focusEditor } = q

const para = (text) => ({ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] })
const paras = (n, words = 40, from = 0) => Array.from({ length: n }, (_, i) => para(thaiParagraph(from + i, words)))
const cell = (content, attrs, type = 'tableCell') => ({ type, content, ...(attrs ? { attrs } : {}) })
const th = (content) => cell(content, undefined, 'tableHeader')
const row = (...cells) => ({ type: 'tableRow', content: cells })
const shortRows = (n) => Array.from({ length: n }, (_, i) => row(cell([para('แถว ' + i)]), cell([para('ค่า')])))
/** `before` paragraphs, the table, `after` paragraphs. */
const tableDoc = (rows, before = 2, after = 2) => {
  const doc = makeDoc([])
  doc.content.content = [...longDoc(before, 80).content.content, { type: 'table', content: rows }, ...longDoc(after, 80).content.content]
  return doc
}
const header = row(th([para('หัวข้อ')]), th([para('รายละเอียด')]))
const splitDoc = () => tableDoc([header, row(cell(paras(9)), cell(paras(6, 40, 3))), ...shortRows(3)])

const marks = () =>
  page.evaluate(() => ({
    pages: window.ed.getPageCount(),
    tables: document.querySelectorAll('.ProseMirror table[data-ddt-split]').length,
    lines: document.querySelectorAll('.ddt-rowcuts>div').length,
  }))
const sound = async (label) => {
  const r = await invariantTol()
  assert.deepEqual(r.bad, [], `${label}: a page does not start on its page top`)
  assert.equal(r.overflow, 0, `${label}: ${r.overflow} lines run into a margin, worst ${JSON.stringify(r.worstLine)}`)
}

await check('a tall row runs over the pages cell by cell, with its borders closed and opened at each page', async () => {
  await mount(splitDoc())
  await settle()
  await sound('split row')
  const m = await marks()
  assert.equal(m.tables, 1)
  assert.ok(m.lines >= 4 && m.lines % 2 === 0, 'two lines per page boundary, got ' + m.lines)
})

await check('a header cell longer than a page is split too', async () => {
  await mount(tableDoc([row(th(paras(12)), th([para('ปุ่ม')])), ...shortRows(2)]))
  await settle()
  await sound('tall header')
  assert.equal((await marks()).tables, 1)
})

await check('two tall rows, a list and large text in cells, over many margins and line heights', async () => {
  const list = { type: 'bulletList', content: Array.from({ length: 24 }, (_, i) => ({ type: 'listItem', content: [para('รายการ ' + i + ' ' + thaiParagraph(i, 12))] })) }
  const big = { type: 'paragraph', content: [{ type: 'text', text: 'ใหญ่ '.repeat(150), marks: [{ type: 'textStyle', attrs: { fontSize: 36 } }] }] }
  await mount(tableDoc([row(cell(paras(8)), cell([list])), row(cell([...paras(2), big]), cell(paras(9, 30, 4))), ...shortRows(3)], 3, 6))
  for (const [top, right, bottom, left, lineHeight] of [[20, 20, 20, 20, 1.3], [5, 5, 5, 5, 1], [40, 45, 30, 35, 2], [12.7, 30, 25, 15, 1.7], [30, 10, 45, 10, 1.15]]) {
    await page.evaluate((l) => window.ed.setLayout(l), { marginsMm: { top, right, bottom, left }, lineHeight })
    await settle()
    await sound(`margins ${top}/${right}/${bottom}/${left}, line height ${lineHeight}`)
  }
})

await check('a header row is never left alone at the foot of a page', async () => {
  let moved = 0
  for (let lines = 30; lines <= 52; lines++) {
    await mount(tableDoc([header, row(cell(paras(2, 30)), cell([para('ค่า')])), ...shortRows(1)], 0, 0))
    const r = await page.evaluate((n) => {
      window.ed.tiptap.commands.insertContentAt(0, Array.from({ length: n }, () => ({ type: 'paragraph', content: [{ type: 'text', text: 'บรรทัด' }] })))
      window.ed.layoutNow()
      const rows = [...document.querySelectorAll('.ProseMirror tr')]
      const at = rows.findIndex((tr) => tr.querySelector('th'))
      return { alone: rows[at + 1].classList.contains('ddt-pagebreak'), moved: !!rows[at - 1]?.classList.contains('ddt-pagebreak') }
    }, lines)
    assert.ok(!r.alone, `header row alone with ${lines} lines before the table`)
    if (r.moved) moved++
  }
  assert.ok(moved > 0, 'no position reached a page boundary')
})

await check('ArrowDown and ArrowUp walk a split cell line by line, without jumping to the start or end of the document', async () => {
  await mount(splitDoc())
  const cellRange = () =>
    page.evaluate(() => {
      let range = null
      window.ed.tiptap.state.doc.descendants((node, pos) => {
        if (!range && node.type.name === 'tableCell') range = [pos + 2, pos + node.nodeSize - 2]
      })
      return range
    })
  const head = () => page.evaluate(() => window.ed.tiptap.state.selection.head)
  // The editor reads the new selection after the browser's next frame, which is late on a busy machine: wait for it to move.
  const headAfterKey = (was) =>
    page.waitForFunction((was) => window.ed.tiptap.state.selection.head !== was, was, { timeout: 2000 }).then(head, head)
  const caretReport = () =>
    page.evaluate(() => {
      const view = window.ed.tiptap.view
      const at = view.state.selection.head
      const round = (r) => [r.left, r.top, r.bottom].map(Math.round)
      return JSON.stringify({
        after: round(view.coordsAtPos(at, 1)),
        before: round(view.coordsAtPos(at, -1)),
        innerHeight,
        spacers: [...view.dom.querySelectorAll('.ddt-pb-fill')].map((f) => round(f.getBoundingClientRect())),
        text: [view.state.doc.textBetween(at - 8, at), view.state.doc.textBetween(at, at + 8)],
      })
    })
  const [first, last] = await cellRange()
  for (const [key, from, to] of [['ArrowDown', first, last], ['ArrowUp', last, first]]) {
    await focusEditor()
    await page.evaluate((pos) => window.ed.tiptap.commands.setTextSelection(pos), from)
    await page.evaluate(() => window.ed.tiptap.commands.scrollIntoView())
    let at = from
    for (let i = 0; i < 400; i++) {
      await page.keyboard.press(key)
      const now = await headAfterKey(at)
      if (now < first || now > last) break
      assert.ok(Math.abs(now - at) < 120, `${key} jumped from ${at} to ${now}`)
      if (now === at) assert.fail(`${key} stuck at ${at}: ${await caretReport()}`)
      at = now
    }
    assert.ok(Math.abs(at - to) < 120, `${key} left the cell at ${at}, far from its ${key === 'ArrowDown' ? 'end' : 'start'} ${to}`)
  }
})

await check('typing keeps the pages right; a row that gets short is whole again, and undo splits it again', async () => {
  await mount(tableDoc([row(cell(paras(9)), cell([para('ช่องขวา')])), ...shortRows(2)]))
  await focusEditor()
  await page.evaluate(() => {
    let at = 0
    window.ed.tiptap.state.doc.descendants((node, pos) => {
      if (!at && node.type.name === 'tableCell') at = pos + 900
    })
    window.ed.tiptap.commands.setTextSelection(at)
  })
  await page.keyboard.type('เพิ่มข้อความ '.repeat(20))
  await page.keyboard.press('Enter')
  await page.keyboard.type('ย่อหน้าใหม่')
  await settle()
  await settle()
  await sound('after typing')
  await page.evaluate(() => {
    let range = null
    window.ed.tiptap.state.doc.descendants((node, pos) => {
      if (!range && node.type.name === 'tableCell') range = { from: pos + 1, to: pos + node.nodeSize - 1 }
    })
    window.ed.tiptap.commands.insertContentAt(range, { type: 'paragraph', content: [{ type: 'text', text: 'สั้น' }] })
  })
  await settle()
  await settle()
  await sound('after shortening')
  assert.deepEqual(await marks().then((m) => [m.tables, m.lines]), [0, 0], 'split marks left behind')
  await page.evaluate(() => window.ed.tiptap.commands.undo())
  await settle()
  await settle()
  await sound('after undo')
  assert.equal((await marks()).tables, 1)
})

await check('zoomed with CSS (1.5 and 0.7)', async () => {
  try {
    for (const zoom of [1.5, 0.7]) {
      await page.evaluate((z) => (document.getElementById('app').style.zoom = z), zoom)
      await mount(splitDoc())
      await settle()
      assert.equal((await marks()).tables, 1, 'zoom ' + zoom)
    }
  } finally {
    await page.evaluate(() => (document.getElementById('app').style.zoom = ''))
  }
})

await chromiumCheck('print: the split table repeats its borders on every part, its cells are as wide as on screen, and the PDF has as many pages', async () => {
  // a table inside the split row (pasted or loaded content) must keep its own borders and text widths
  const inner = { type: 'table', content: [row(th([para('ก')]), th([para('ข')])), row(cell([para('ค')]), cell([para('ง')]))] }
  await mount(tableDoc([header, row(cell([...paras(9), inner]), cell(paras(6, 40, 3))), ...shortRows(3)]))
  await settle()
  const { pages } = await marks()
  // text must wrap the same in print, or the lines move across the page breaks made on screen
  const widths = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('.ProseMirror tr:not(.ddt-pagebreak) > * > p:first-of-type')].map((el) => el.getBoundingClientRect().width),
    )
  const onScreen = await widths()
  // the paper gives the text the same width as the editor's content area
  await page.evaluate(() => {
    const pm = document.querySelector('.ProseMirror')
    const style = getComputedStyle(pm)
    const sheet = document.head.appendChild(document.createElement('style'))
    sheet.id = 'paper-width'
    sheet.textContent = `@media print{.ddt-host .ProseMirror{width:${parseFloat(style.width) - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)}px!important}}`
  })
  await page.emulateMedia({ media: 'print' })
  const onPaper = await widths()
  await page.evaluate(() => document.getElementById('paper-width').remove())
  onScreen.forEach((w, i) => assert.ok(Math.abs(w - onPaper[i]) <= 0.25, `cell ${i}: ${w}px on screen, ${onPaper[i]}px in print`))
  const style = await page.evaluate(() => {
    const table = document.querySelector('.ProseMirror table')
    const td = table.querySelector('td')
    return { collapse: getComputedStyle(table).borderCollapse, clone: getComputedStyle(td).getPropertyValue('box-decoration-break') || getComputedStyle(td).getPropertyValue('-webkit-box-decoration-break'), mask: getComputedStyle(table).maskImage }
  })
  const pdf = await page.pdf({ preferCSSPageSize: true })
  await page.emulateMedia({ media: 'screen' })
  assert.deepEqual(style, { collapse: 'separate', clone: 'clone', mask: 'none' })
  assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) || []).length, pages)
})

// Rows tied by a merged cell (rowspan) are split cell by cell as one group.
/** Cell text must lie inside its cell, rows must follow each other, a merged cell must end with the last row it covers. */
const geometry = () =>
  page.evaluate(() => {
    const issues = []
    for (const table of document.querySelectorAll('.ProseMirror > table')) {
      const trs = [...table.querySelectorAll(':scope > tbody > tr:not(.ddt-pagebreak)')]
      let prev = null
      trs.forEach((tr, ri) => {
        const rr = tr.getBoundingClientRect()
        if (prev && rr.top < prev.bottom - 1.5) issues.push(`row ${ri} starts ${Math.round(prev.bottom - rr.top)}px above the end of row ${ri - 1}`)
        prev = rr
        for (const td of tr.children) {
          const cr = td.getBoundingClientRect()
          const walker = document.createTreeWalker(td, NodeFilter.SHOW_TEXT)
          let lowest = -1e9
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            if (n.parentElement.closest('.ddt-pagebreak')) continue
            const size = parseFloat(getComputedStyle(n.parentElement).fontSize) || 16
            const range = document.createRange()
            range.selectNodeContents(n)
            // a glyph box can hang a little below a tight line box (line height 1), as in invariantTol
            for (const r of range.getClientRects()) if (r.height) lowest = Math.max(lowest, r.bottom - 0.12 * size)
          }
          if (lowest > cr.bottom + 1.5) issues.push(`row ${ri}: text ends ${Math.round(lowest - cr.bottom)}px below its cell`)
          if (td.rowSpan > 1) {
            const last = trs[ri + td.rowSpan - 1]
            if (last && Math.abs(cr.bottom - last.getBoundingClientRect().bottom) > 1.5) issues.push(`row ${ri}: merged cell ends ${Math.round(cr.bottom - last.getBoundingClientRect().bottom)}px off its last row`)
          }
        }
      })
    }
    return issues
  })
const textOf = () => page.evaluate(() => [...document.querySelectorAll('.ProseMirror p')].map((p) => p.textContent.replace(/\s+/g, '')).join('|'))
const span = (n) => ({ rowspan: n })
/** Merged-cell shapes: [name, rows]. Every cell has its own text so a lost line shows. */
const mergedShapes = () => [
  ['merged cell of 2 rows, taller than a page', [row(cell(paras(10), span(2)), cell(paras(2, 30, 5))), row(cell(paras(2, 30, 7)))]],
  ['merged cell of 3 rows, taller than a page', [row(cell(paras(9), span(3)), cell(paras(1, 20, 5))), row(cell(paras(1, 20, 6))), row(cell(paras(1, 20, 7))), ...shortRows(2)]],
  ['short merged cell, tall rows beside it', [row(cell(paras(2), span(2)), cell(paras(8, 40, 3))), row(cell(paras(7, 40, 9)))]],
  ['both the merged cell and the rows tall', [row(cell(paras(12), span(2)), cell(paras(6, 40, 3))), row(cell(paras(6, 40, 9)))]],
  ['header row, then a merged group', [header, row(cell(paras(10), span(2)), cell(paras(1, 20, 4))), row(cell(paras(1, 20, 5))), ...shortRows(2)]],
  ['merged cell in the middle column', [row(cell(paras(1, 20, 1)), cell(paras(11), span(2)), cell(paras(1, 20, 2))), row(cell(paras(1, 20, 3)), cell(paras(1, 20, 4)))]],
  ['two merged cells that overlap in rows', [row(cell(paras(7), span(2)), cell(paras(1, 20, 2))), row(cell(paras(1, 20, 3), span(2))), row(cell(paras(8, 40, 6)))]],
  ['two groups after each other', [row(cell(paras(8), span(2)), cell(paras(1, 20, 2))), row(cell(paras(1, 20, 3))), row(cell(paras(8, 40, 4), span(2)), cell(paras(1, 20, 5))), row(cell(paras(1, 20, 6)))]],
]
const layouts = [
  ['A4 default', undefined],
  ['A4 margins 12.7/30/25/15, line height 1.7', { marginsMm: { top: 12.7, right: 30, bottom: 25, left: 15 }, lineHeight: 1.7 }],
  ['A5', { size: 'A5' }],
  ['A5 with tight margins, line height 1', { size: 'A5', marginsMm: { top: 5, right: 5, bottom: 5, left: 5 }, lineHeight: 1 }],
]

await check('rows tied by a merged cell and taller than a page are split: nothing runs into a margin, nothing is lost, the merged cell ends with its last row', async () => {
  for (const [shape, rows] of mergedShapes()) {
    for (const [name, layout] of layouts) {
      const doc = tableDoc(rows)
      await mount(doc)
      if (layout) await page.evaluate((l) => window.ed.setLayout(l), layout)
      await settle()
      const label = `${shape} / ${name}`
      await sound(label)
      assert.deepEqual(await geometry(), [], label)
      const before = await textOf()
      await page.evaluate(() => window.ed.layoutNow())
      assert.equal(await textOf(), before, label + ': text changed by a second layout')
    }
  }
})

await chromiumCheck('a merged group keeps its rows pinned on screen; print takes the pins off and the PDF has the pages of the screen (at most one fewer)', async () => {
  for (const [shape, rows] of mergedShapes()) {
    for (const [name, layout] of layouts) {
      await mount(tableDoc(rows))
      if (layout) await page.evaluate((l) => window.ed.setLayout(l), layout)
      await settle()
      const label = `${shape} / ${name}`
      const { pages } = await marks()
      const pinned = await page.evaluate(() => [...document.querySelectorAll('.ProseMirror tr[data-ddt-pin]')].map((tr) => tr.style.height))
      if (pinned.length) assert.ok(pinned.every((h) => /px$/.test(h)), label + ': pins ' + JSON.stringify(pinned))
      await page.emulateMedia({ media: 'print' })
      const pdf = await page.pdf({ preferCSSPageSize: true })
      await page.emulateMedia({ media: 'screen' })
      // the printer fragments a merged cell with its own rule: at the very end of a table it may fit one more line on the last page (never fewer pages than on screen minus one, never more)
      const printed = (pdf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) || []).length
      assert.ok(printed === pages || printed === pages - 1, `${label}: ${printed} pages in the PDF, ${pages} on screen`)
    }
  }
})

await check('a merged group becomes whole again when text is deleted, and splits again when it is typed back', async () => {
  await mount(tableDoc([row(cell(paras(10), span(2)), cell(paras(2, 30, 5))), row(cell(paras(2, 30, 7)))]))
  await settle()
  const split = (await marks()).tables
  assert.equal(split, 1)
  const pagesBefore = await page.evaluate(() => window.ed.getPageCount())
  await page.evaluate(() => {
    const t = window.ed.tiptap
    let from = 0
    let to = 0
    t.state.doc.descendants((node, pos) => {
      if (node.type.name === 'tableCell' && node.attrs.rowspan === 2) {
        from = pos + 1
        to = pos + node.nodeSize - 1
      }
    })
    t.chain().deleteRange({ from: from + 1, to }).run()
  })
  await settle()
  await sound('after deleting the merged cell text')
  assert.deepEqual(await geometry(), [])
  assert.ok((await page.evaluate(() => window.ed.getPageCount())) <= pagesBefore)
  await page.evaluate(() => window.ed.tiptap.commands.undo())
  await settle()
  await sound('after undo')
  assert.equal((await marks()).tables, 1)
})

await check('a merged group splits in a zoomed page (CSS zoom 1.5 and 0.7) and has as many pages as without zoom', async () => {
  const rows = () => [row(cell(paras(10), span(2)), cell(paras(2, 30, 5))), row(cell(paras(2, 30, 7)))]
  await mount(tableDoc(rows()))
  await settle()
  const plain = await page.evaluate(() => window.ed.getPageCount())
  const textLines = () =>
    page.evaluate(() => {
      let n = 0
      const walker = document.createTreeWalker(document.querySelector('.ProseMirror'), NodeFilter.SHOW_TEXT)
      for (let t = walker.nextNode(); t; t = walker.nextNode()) {
        if (t.parentElement?.closest('.ddt-pagebreak, .ddt-pb-line')) continue
        const range = document.createRange()
        range.selectNodeContents(t)
        n += [...range.getClientRects()].filter((r) => r.height > 0).length
      }
      return n
    })
  const plainLines = await textLines()
  try {
    for (const zoom of [1.5, 0.7]) {
      await page.evaluate((z) => (document.getElementById('app').style.zoom = z), zoom)
      await mount(tableDoc(rows()))
      await settle()
      assert.equal((await marks()).tables, 1, 'zoom ' + zoom)
      assert.deepEqual(await geometry(), [], 'zoom ' + zoom)
      // A font can wrap differently at a fractional size (the CI browsers do at 0.7), and that alone can change the page count by one:
      // the page count has to be the same only when the lines are the same.
      const lines = await textLines()
      const pages = (await marks()).pages
      if (lines === plainLines) assert.equal(pages, plain, 'zoom ' + zoom + ': pages')
      else assert.ok(Math.abs(pages - plain) <= 1, `zoom ${zoom}: ${pages} pages against ${plain} (lines ${lines} against ${plainLines})`)
    }
  } finally {
    await page.evaluate(() => (document.getElementById('app').style.zoom = ''))
  }
})

await check('a long table with a cut row on almost every page ends with every page break in place', async () => {
  const rows = Array.from({ length: 120 }, (_, i) => row(cell(paras(3, 40 + (i % 5) * 7, i)), cell(paras(1, 20, i + 3))))
  await mount(tableDoc(rows, 1, 1))
  await settle()
  assert.ok((await marks()).pages > 30, 'a long table: ' + (await marks()).pages + ' pages')
  await sound('120 rows')
  assert.deepEqual(await geometry(), [], '120 rows')
})

// Typing into a table near the page end: the row is cut where the page ends, it does not jump to the next page as one block.
const typingCase = (rows) => async () => {
  await mount(tableDoc(rows, 0, 0))
  await page.evaluate(() => {
    window.ed.tiptap.commands.insertContentAt(0, Array.from({ length: 28 }, (_, i) => ({ type: 'paragraph', content: [{ type: 'text', text: 'บรรทัดก่อนตาราง ' + i }] })))
    window.ed.layoutNow()
  })
  await settle()
  await page.evaluate(() => {
    const ed = window.ed.tiptap
    let pos = -1
    ed.state.doc.descendants((n, p) => {
      if (pos < 0 && n.type.name === 'tableCell') {
        pos = p + 1 + n.firstChild.nodeSize - 1
        return false
      }
    })
    ed.chain().focus().setTextSelection(pos).run()
  })
  await page.waitForTimeout(300)
  const startPage = () =>
    page.evaluate(() => {
      const pm = document.querySelector('.ProseMirror')
      const px = (mm) => (mm * 96) / 25.4
      const origin = pm.getBoundingClientRect().top + px(window.ed.getLayout().marginsMm.top)
      const pitch = px(297) + 38
      const tr = pm.querySelector('tr:not(.ddt-pagebreak)')
      return Math.floor((tr.getBoundingClientRect().top - origin) / pitch) + 1
    })
  const first = await startPage()
  assert.equal(first, 1, 'the table starts on page 1')
  let spans = 0
  for (let step = 0; step < 36; step++) {
    await page.keyboard.type('ข้อความยาวๆ พิมพ์ต่อไปเรื่อยๆ ในช่อง ', { delay: 0 })
    await settle()
    assert.equal(await startPage(), 1, `step ${step}: the table jumped to the next page as a whole`)
    await sound(`step ${step}`)
    assert.deepEqual(await geometry(), [], `step ${step}`)
    if ((await page.evaluate(() => window.ed.getPageCount())) > 1) spans++
  }
  assert.ok(spans > 10, 'the text reached the next pages')
}
await check('typing into a merged cell until it passes the page end cuts the block there (it does not move to the next page as a whole)', typingCase([row(cell([para('เริ่ม')], span(2)), cell([para('ขวาบน')])), row(cell([para('ขวาล่าง')]))]))
await check('typing into a plain row until it passes the page end cuts the row there too', typingCase([row(cell([para('เริ่ม')]), cell([para('ขวา')]))]))

await q.finish()
