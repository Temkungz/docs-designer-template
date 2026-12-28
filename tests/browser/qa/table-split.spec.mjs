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

// A table inside a cell of a row that is split is cut between its own rows (0.17.11), as Word does.
const nrow = (i) => row(cell([para('ย่อย ' + i)]), cell([para('ค่า ' + i)]))
const nestedTable = (n, from = 0, head = false) => ({
  type: 'table',
  content: [...(head ? [row(th([para('หัวย่อย')]), th([para('ค่า')]))] : []), ...Array.from({ length: n }, (_, i) => nrow(from + i))],
})
/** Nested shapes: [name, document, rows of the nested tables, expected cuts inside nested tables (at least)]. */
const nestedShapes = () => [
  ['nested table of 45 rows between two paragraphs', tableDoc([row(cell([para('ก่อน'), nestedTable(45), para('หลัง')]), cell(paras(1, 10)))]), 45, 1],
  ['nested table of 20 rows that fits one page, outer row crossing the page end', tableDoc([row(cell([para('ก่อน'), nestedTable(20), para('หลัง')]), cell(paras(1, 10)))], 9, 1), 20, 0],
  ['nested table of 90 rows, more than two pages', tableDoc([row(cell([nestedTable(90)]), cell(paras(1, 10)))]), 90, 2],
  ['a nested table in each of two cells', tableDoc([row(cell([nestedTable(40)]), cell([para('ขวา'), nestedTable(55, 100)]))]), 95, 1],
  ['nested table with a header row', tableDoc([row(cell([para('ก่อน'), nestedTable(50, 0, true)]), cell(paras(1, 10)))]), 51, 1],
  ['nested table after a long paragraph, short rows follow the outer row', tableDoc([row(cell([...paras(4, 60), nestedTable(35)]), cell(paras(1, 10))), ...shortRows(3)]), 35, 1],
  ['nested table in a merged cell of 2 rows', tableDoc([row(cell([nestedTable(45)], span(2)), cell(paras(1, 20, 2))), row(cell(paras(1, 20, 3)))]), 45, 1],
  [
    'nested table with a merged cell in it',
    tableDoc([row(cell([{ type: 'table', content: [row(cell([para('ผสม')], span(2)), cell([para('ก')])), row(cell([para('ข')])), ...Array.from({ length: 40 }, (_, i) => nrow(i))] }]), cell(paras(1, 10)))]),
    42,
    1,
  ],
  ['nested table in a lower row of a merged group', tableDoc([row(cell(paras(2, 30), span(2)), cell(paras(1, 20, 2))), row(cell([para('ก่อน'), nestedTable(45)]))]), 45, 1],
  [
    'a small table inside a nested row (two levels)',
    tableDoc([row(cell([{ type: 'table', content: Array.from({ length: 40 }, (_, i) => row(cell([para('ย่อย ' + i), { type: 'table', content: [row(cell([para('ใน')]), cell([para('สุด')]))] }]), cell([para('ค่า')]))) }]), cell(paras(1, 10)))]),
    // 40 nested rows and the small table in each
    80,
    1,
  ],
  ['nested table of 3-line rows', tableDoc([row(cell([{ type: 'table', content: Array.from({ length: 14 }, (_, i) => row(cell(paras(1, 8, i)), cell([para('ค่า')]))) }]), cell(paras(1, 10)))]), 14, 1],
]
/** Rows of nested tables follow each other, stay inside the content area of their page, and none is lost. */
const nestedGeometry = () =>
  page.evaluate(() => {
    const issues = []
    const ed = window.ed
    const pm = document.querySelector('.ProseMirror')
    const px = (mm) => (mm * 96) / 25.4
    const sheetMm = window.DDT.pageSizeMm(ed.getLayout()).height
    const pitch = px(sheetMm) + 38
    const m = ed.getLayout().marginsMm
    // a zoomed page magnifies every client rect
    const scale = pm.getBoundingClientRect().width / pm.offsetWidth
    const originTop = pm.getBoundingClientRect().top + px(m.top) * scale
    const contentH = px(sheetMm - m.top - m.bottom)
    let rows = 0
    let cuts = 0
    for (const table of pm.querySelectorAll('td table, th table')) {
      cuts += table.querySelectorAll(':scope > tbody > tr.ddt-pagebreak').length
      let prev = null
      ;[...table.querySelectorAll(':scope > tbody > tr:not(.ddt-pagebreak)')].forEach((tr, ri) => {
        rows++
        const r = tr.getBoundingClientRect()
        const top = (r.top - originTop) / scale
        const bottom = (r.bottom - originTop) / scale
        if (prev && top < prev - 1.5) issues.push(`nested row ${ri} starts ${Math.round(prev - top)}px above the end of the row before it`)
        prev = bottom
        const pg = Math.floor((top + bottom) / 2 / pitch)
        if (r.height / scale < contentH && bottom > pg * pitch + contentH + 2) issues.push(`nested row ${ri} runs ${Math.round(bottom - (pg * pitch + contentH))}px past the end of page ${pg + 1}`)
      })
    }
    return { issues, rows, cuts }
  })

await check('a table inside a split row is cut between its rows: nothing runs into a margin, no row is lost, text is the same after a second layout', async () => {
  for (const [shape, doc, nestedRows, minCuts] of nestedShapes()) {
    for (const [name, layout] of layouts) {
      await mount(doc)
      if (layout) await page.evaluate((l) => window.ed.setLayout(l), layout)
      await settle()
      const label = `${shape} / ${name}`
      await sound(label)
      assert.deepEqual(await geometry(), [], label)
      const g = await nestedGeometry()
      assert.deepEqual(g.issues, [], label)
      assert.equal(g.rows, nestedRows, label + ': nested rows')
      // a smaller sheet or margins only make more cuts
      if (!layout) assert.ok(g.cuts >= minCuts, `${label}: ${g.cuts} cuts inside nested tables, at least ${minCuts} expected`)
      const before = await textOf()
      await page.evaluate(() => window.ed.layoutNow())
      assert.equal(await textOf(), before, label + ': text changed by a second layout')
    }
  }
})

await check('a nested table that fits a page moves whole only when no row of it fits, never leaves rows past the page end', async () => {
  await mount(tableDoc([row(cell([para('ก่อน'), nestedTable(20), para('หลัง')]), cell(paras(1, 10)))], 9, 1))
  await settle()
  await sound('fits one page')
  const g = await nestedGeometry()
  assert.deepEqual(g.issues, [])
  assert.equal(g.rows, 20)
})

await check('typing in a nested table keeps its cuts right; deleting rows makes it whole again and undo brings the cut back', async () => {
  await mount(tableDoc([row(cell([para('ก่อน'), nestedTable(45), para('หลัง')]), cell(paras(1, 10)))]))
  await settle()
  const cutsNow = async () => (await nestedGeometry()).cuts
  assert.ok((await cutsNow()) >= 1)
  await focusEditor()
  // put the caret in the text of a nested cell and type
  await page.evaluate(() => {
    let at = 0
    window.ed.tiptap.state.doc.descendants((node, pos) => {
      if (!at && node.type.name === 'tableCell' && node.textContent.startsWith('ย่อย 3')) at = pos + 2 + 6
    })
    window.ed.tiptap.commands.setTextSelection(at)
  })
  for (let step = 0; step < 12; step++) {
    await page.keyboard.type('พิมพ์ต่อเนื่องในช่องย่อย ', { delay: 0 })
    await settle()
    await sound(`typing step ${step}`)
    const g = await nestedGeometry()
    assert.deepEqual(g.issues, [], `typing step ${step}`)
    assert.equal(g.rows, 45, `typing step ${step}: rows`)
  }
  // delete 40 of the 45 rows: the nested table fits the page again
  await page.evaluate(() => {
    const t = window.ed.tiptap
    let nested = null
    t.state.doc.descendants((node, pos, parent) => {
      if (!nested && node.type.name === 'table' && parent && parent.type.name === 'tableCell') nested = { pos, node }
    })
    let from = nested.pos + 1
    let to = from
    nested.node.forEach((rowNode, _offset, index) => {
      if (index < 5) from += rowNode.nodeSize
      if (index < 45) to += rowNode.nodeSize
    })
    t.chain().deleteRange({ from, to: to - nested.node.lastChild.nodeSize }).run()
  })
  await settle()
  await settle()
  await sound('after deleting rows')
  const after = await nestedGeometry()
  assert.deepEqual(after.issues, [])
  assert.ok(after.rows < 45)
  await page.evaluate(() => window.ed.tiptap.commands.undo())
  await settle()
  await settle()
  await sound('after undo')
  const undone = await nestedGeometry()
  assert.deepEqual(undone.issues, [])
  assert.equal(undone.rows, 45)
  assert.ok(undone.cuts >= 1, 'the cut did not come back after undo')
})

await check('ArrowDown and ArrowUp walk the rows of a nested table over a page cut, one row at a time; Backspace at the start of the first row after the cut does not touch the cut', async () => {
  await mount(tableDoc([row(cell([para('ก่อน'), nestedTable(45), para('หลัง')]), cell(paras(1, 10)))]))
  await settle()
  const where = () =>
    page.evaluate(() => {
      const { $from } = window.ed.tiptap.state.selection
      return $from.parent.textContent
    })
  const goTo = (text) =>
    page.evaluate((t) => {
      let at = 0
      window.ed.tiptap.state.doc.descendants((node, pos) => {
        if (!at && node.isTextblock && node.textContent === t) at = pos + 1
      })
      window.ed.tiptap.commands.setTextSelection(at)
      window.ed.tiptap.commands.scrollIntoView()
    }, text)
  await focusEditor()
  await goTo('ย่อย 0')
  assert.equal(await where(), 'ย่อย 0')
  for (let i = 1; i <= 44; i++) {
    await page.keyboard.press('ArrowDown')
    await page.waitForFunction((t) => window.ed.tiptap.state.selection.$from.parent.textContent === t, 'ย่อย ' + i, { timeout: 2000 }).catch(() => {})
    assert.equal(await where(), 'ย่อย ' + i, `ArrowDown number ${i}`)
  }
  for (let i = 43; i >= 0; i--) {
    await page.keyboard.press('ArrowUp')
    await page.waitForFunction((t) => window.ed.tiptap.state.selection.$from.parent.textContent === t, 'ย่อย ' + i, { timeout: 2000 }).catch(() => {})
    assert.equal(await where(), 'ย่อย ' + i, `ArrowUp to ${i}`)
  }
  // the first row after the cut: find it by the spacer that sits in front of it
  const firstAfter = await page.evaluate(() => {
    const sp = document.querySelector('.ProseMirror td table tr.ddt-pagebreak')
    return sp?.nextElementSibling?.querySelector('p')?.textContent ?? null
  })
  assert.ok(firstAfter, 'no cut inside the nested table')
  await goTo(firstAfter)
  const rowsBefore = (await nestedGeometry()).rows
  await page.keyboard.press('Backspace')
  await settle()
  assert.equal((await nestedGeometry()).rows, rowsBefore, 'Backspace at the start of a nested cell removed a row')
  await sound('after Backspace')
})

// A row of a table in a cell that is taller than a page is split like a row of the document (0.33.2); before, it ran through the margins.
const tallInner = (n, from = 0) => ({ type: 'table', content: [row(cell(paras(n, 40, from)), cell([para('ค่า')]))] })
const tallShapes = () => [
  ['a tall inner row between short ones', [row(cell([para('ก่อน'), nestedTable(10), tallInner(14), nestedTable(30, 100), para('หลัง')]), cell(paras(1, 10)))]],
  ['a tall inner row in a narrow column of four', [row(cell([{ type: 'table', content: [row(cell(paras(5)), cell([para('ก')]), cell([para('ข')]), cell([para('ค')]))] }]), cell(paras(1, 10)), cell(paras(1, 10)))]],
  ['a tall row three levels deep', [row(cell([{ type: 'table', content: [row(cell([para('ก่อน'), tallInner(14, 30), para('หลัง')]), cell([para('ค่า')]))] }]), cell(paras(1, 10)))]],
  [
    'an inner merged cell taller than a page',
    [row(cell([{ type: 'table', content: [row(cell(paras(14), span(2)), cell([para('บน')])), row(cell(paras(2, 30, 20)))] }]), cell(paras(1, 10)))],
  ],
  [
    'an inner group of short rows tied by a merged cell, together taller than a page',
    [row(cell([{ type: 'table', content: [row(cell(paras(2), span(3)), cell(paras(5, 40, 2))), row(cell(paras(5, 40, 7))), row(cell(paras(5, 40, 12))), nrow(1)] }]), cell(paras(1, 10)))],
  ],
  ['tall inner rows in two cells', [row(cell([tallInner(12)]), cell([para('ขวา'), tallInner(16, 40)]))]],
  ['a tall inner row in an outer merged cell', [row(cell([tallInner(14)], span(2)), cell(paras(1, 20, 2))), row(cell(paras(1, 20, 3)))]],
]
const linesOf = () => page.evaluate(() => [...document.querySelectorAll('.ProseMirror p')].map((p) => p.textContent).join('|'))

await check('a row of a table in a cell that is taller than a page is split over the pages: no line at a page end is cut, no text is lost', async () => {
  for (const [shape, rows] of tallShapes()) {
    for (const [name, layout] of layouts) {
      await mount(tableDoc(rows))
      if (layout) await page.evaluate((l) => window.ed.setLayout(l), layout)
      await settle()
      await settle()
      const label = `${shape} / ${name}`
      await sound(label)
      const text = await linesOf()
      const pages = (await marks()).pages
      await page.evaluate(() => window.ed.layoutNow())
      await settle()
      await sound(label + ' (again)')
      assert.equal(await linesOf(), text, label + ': text changed by a second layout')
      assert.equal((await marks()).pages, pages, label + ': pages changed by a second layout')
      const inside = await page.evaluate(() => document.querySelectorAll('.ProseMirror td table td .ddt-pagebreak, .ProseMirror td table th .ddt-pagebreak').length)
      assert.ok(inside >= 1, label + ': no break inside the inner row')
    }
  }
})

await check('typing in a tall inner cell keeps every page start in place, and deleting its text makes the row whole again; undo splits it again', async () => {
  await mount(tableDoc([row(cell([para('ก่อน'), tallInner(14), para('หลัง')]), cell(paras(1, 10)))]))
  await settle()
  const breaksInside = () => page.evaluate(() => document.querySelectorAll('.ProseMirror td table td .ddt-pagebreak').length)
  assert.ok((await breaksInside()) >= 1)
  await focusEditor()
  await page.evaluate(() => {
    let at = 0
    window.ed.tiptap.state.doc.descendants((node, pos) => {
      if (!at && node.type.name === 'paragraph' && node.textContent.length > 100 && window.ed.tiptap.state.doc.resolve(pos).depth >= 5) at = pos + 10
    })
    window.ed.tiptap.commands.setTextSelection(at)
  })
  for (let step = 0; step < 8; step++) {
    await page.keyboard.type('พิมพ์ต่อเนื่องในช่องย่อย ', { delay: 0 })
    await settle()
    await sound(`typing step ${step}`)
  }
  await page.waitForTimeout(600)
  await page.evaluate(() => {
    let found = null
    window.ed.tiptap.state.doc.descendants((node, pos) => {
      if (!found && node.type.name === 'tableCell' && window.ed.tiptap.state.doc.resolve(pos).depth >= 4 && node.childCount > 10) found = { pos, node }
    })
    window.ed.tiptap.commands.insertContentAt({ from: found.pos + 1, to: found.pos + found.node.nodeSize - 1 }, { type: 'paragraph', content: [{ type: 'text', text: 'สั้น' }] })
  })
  await settle()
  await settle()
  await sound('after deleting')
  assert.equal(await breaksInside(), 0, 'the inner row is still split')
  await page.evaluate(() => window.ed.tiptap.commands.undo())
  await settle()
  await settle()
  await sound('after undo')
  assert.ok((await breaksInside()) >= 1, 'the inner row is not split again')
})

await check('a nested split table in a zoomed page (CSS zoom 1.5 and 0.7)', async () => {
  try {
    for (const zoom of [1.5, 0.7]) {
      await page.evaluate((z) => (document.getElementById('app').style.zoom = z), zoom)
      await mount(tableDoc([row(cell([para('ก่อน'), nestedTable(45), para('หลัง')]), cell(paras(1, 10)))]))
      await settle()
      const g = await nestedGeometry()
      assert.deepEqual(g.issues, [], 'zoom ' + zoom)
      assert.equal(g.rows, 45)
    }
  } finally {
    await page.evaluate(() => (document.getElementById('app').style.zoom = ''))
  }
})

await chromiumCheck('print: a nested split table has the pages of the screen in the PDF (at most one fewer), rows in order', async () => {
  for (const [shape, doc] of [...nestedShapes(), ...tallShapes().map(([name, rows]) => [name, tableDoc(rows)])]) {
    await mount(doc)
    await settle()
    const { pages } = await marks()
    await page.emulateMedia({ media: 'print' })
    const pdf = await page.pdf({ preferCSSPageSize: true })
    await page.emulateMedia({ media: 'screen' })
    const printed = (pdf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) || []).length
    assert.ok(printed === pages || printed === pages - 1, `${shape}: ${printed} pages in the PDF, ${pages} on screen`)
  }
})

await q.finish()
