// QA: a table row taller than a page is split over pages, and a header row is not left alone at the foot of a page.
// Run: node tests/browser/qa/table-split.spec.mjs
import assert from 'node:assert/strict'
import { createQa, longDoc, makeDoc, thaiParagraph } from './_qa.mjs'

const q = await createQa('table-split')
const { page, check, chromiumCheck, knownDefect, settle, mount, invariantTol, focusEditor } = q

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

await knownDefect('rows tied by a merged cell and taller than a page stay inside the margins (they are not split)', async () => {
  await mount(tableDoc([row(cell(paras(10), { rowspan: 2 }), cell(paras(2))), row(cell(paras(2)))]))
  await settle()
  await sound('merged rows')
})

await q.finish()
