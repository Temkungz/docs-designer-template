// QA: the table menu puts a table in a cell of a table (a nested table), at the size of the option, up to the depth limit.
// Run: node tests/browser/qa/table-create.spec.mjs
import assert from 'node:assert/strict'
import { createQa, longDoc, makeDoc, thaiParagraph } from './_qa.mjs'

const q = await createQa('table-create')
const { page, check, chromiumCheck, settle, invariantTol, focusEditor } = q

const para = (text) => ({ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] })
const cell = (content, type = 'tableCell') => ({ type, content })
const row = (...cells) => ({ type: 'tableRow', content: cells })
const table = (...rows) => ({ type: 'table', content: rows })
const docOf = (...blocks) => {
  const doc = makeDoc([])
  doc.content.content = blocks
  return doc
}
const twoByTwo = () => docOf(para('before'), table(row(cell([para('A1')]), cell([para('B1')])), row(cell([para('A2')]), cell([para('B2')]))), para('after'))

/** A fresh editor with the toolbar above it. */
const mount = async (doc, toolbarOptions = {}, editorOptions = {}) => {
  await page.evaluate(
    ({ doc, toolbarOptions, editorOptions }) => {
      window.tb?.destroy()
      document.getElementById('tb')?.remove()
      const host = document.createElement('div')
      host.id = 'tb'
      document.body.insertBefore(host, document.getElementById('app'))
      window.ed?.destroy()
      window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc, ...editorOptions })
      window.ed.layoutNow()
      window.tb = DDT.createToolbar({ element: host, editor: window.ed, ...toolbarOptions })
    },
    { doc, toolbarOptions, editorOptions },
  )
  await settle()
}
/** Puts the caret in the first text with this content, `at` characters from its start (default the end), and focuses the editor. */
const caretIn = async (text, at) => {
  await page.evaluate(
    ({ text, at }) => {
      const t = window.ed.tiptap
      let found = -1
      t.state.doc.descendants((n, pos) => {
        if (found < 0 && n.isText && n.text === text) found = pos
      })
      if (found < 0) throw new Error('no text ' + text)
      t.commands.setTextSelection(found + (at ?? text.length))
    },
    { text, at },
  )
  await focusEditor()
}
const json = () => page.evaluate(() => window.ed.tiptap.getJSON())
const depth = () =>
  page.evaluate(() => {
    const $from = window.ed.tiptap.state.selection.$from
    let n = 0
    for (let d = $from.depth; d > 0; d--) if ($from.node(d).type.name === 'table') n++
    return n
  })
const tableBtn = 'button[aria-label="Table"]'
const entry = (text) => `.ddt-tb-panel:not([hidden]) .ddt-tb-item:has-text("${text}")`
const openTableMenu = async () => {
  await page.click(tableBtn)
  await page.waitForSelector('.ddt-tb-panel:not([hidden])')
}
const pick = async (text) => {
  await openTableMenu()
  await page.click(entry(text))
  // "Insert table..." opens the fields for the size (3 x 3 unless tableSize says otherwise); its button inserts
  if (text === 'Insert table') await page.click('.ddt-tb-panel:not([hidden]) .ddt-tb-submit')
  await settle()
}
const insertDisabled = async () => {
  await openTableMenu()
  const off = await page.isDisabled(entry('Insert table'))
  await page.keyboard.press('Escape')
  return off
}
const kinds = (node) => (node?.content ?? []).map((n) => n.type).join(' ')
const count = (sel) => page.evaluate((s) => document.querySelectorAll(s).length, sel)
const sound = async (label) => {
  const r = await invariantTol()
  assert.deepEqual(r.bad, [], `${label}: a page does not start on its page top`)
  assert.equal(r.overflow, 0, `${label}: ${r.overflow} lines run into a margin, worst ${JSON.stringify(r.worstLine)}`)
}

await check('the table menu puts a table in a cell: a 3 x 3 table with a header row, a paragraph under it, the caret in its first cell', async () => {
  await mount(twoByTwo())
  await caretIn('B1')
  assert.equal(await insertDisabled(), false, 'the entry is on inside a table')
  await pick('Insert table')
  const outer = (await json()).content[1]
  const b1 = outer.content[0].content[1]
  assert.equal(kinds(b1), 'paragraph table paragraph')
  assert.equal(b1.content[1].content.length, 3)
  assert.equal(kinds(b1.content[1].content[0]), 'tableHeader tableHeader tableHeader')
  assert.equal(kinds(outer.content[0]), 'tableCell tableCell')
  assert.equal(kinds(outer.content[1]), 'tableCell tableCell')
  assert.equal(await depth(), 2)
  assert.equal(await count('.ProseMirror td table'), 1)
  assert.equal(await count('.ProseMirror table'), 2)
})

await check('typing goes into the new table, Tab walks its cells and a Tab in its last cell adds a row to it, not to the outer table', async () => {
  await mount(twoByTwo())
  await caretIn('B1')
  await pick('Insert table')
  await page.keyboard.type('one')
  await page.keyboard.press('Tab')
  await page.keyboard.type('two')
  for (let i = 0; i < 7; i++) await page.keyboard.press('Tab')
  // 9 cells: one, two and seven more Tabs end in the last cell, one more Tab adds a row
  assert.equal(await depth(), 2)
  await page.keyboard.press('Tab')
  const outer = (await json()).content[1]
  assert.equal(outer.content.length, 2, 'the outer table keeps its two rows')
  const nested = outer.content[0].content[1].content[1]
  assert.equal(nested.content.length, 4, 'the nested table got a fourth row')
  assert.equal(nested.content[0].content[0].content[0].content[0].text, 'one')
  assert.equal(nested.content[0].content[1].content[0].content[0].text, 'two')
})

await check('the paragraph under the nested table takes typing, and so does the one above it', async () => {
  await mount(twoByTwo())
  await caretIn('B1', 1)
  await pick('Insert table')
  const cellNow = async () => (await json()).content[1].content[0].content[1]
  assert.equal(kinds(await cellNow()), 'paragraph table paragraph', 'B1 was split around the table')
  await page.evaluate(() => {
    const t = window.ed.tiptap
    let last = -1
    t.state.doc.descendants((n, pos, parent) => {
      if (n.type.name === 'paragraph' && parent?.type.name === 'tableCell' && parent.childCount === 3 && parent.child(2) === n) last = pos
    })
    t.commands.setTextSelection(last + 1)
  })
  await focusEditor()
  await page.keyboard.type('under')
  const c = await cellNow()
  assert.equal(c.content[0].content[0].text, 'B')
  assert.equal(c.content[2].content[0].text, 'under1')
})

await check('one undo takes the table and its paragraph back, one redo brings them again; the outer table is not touched', async () => {
  await mount(twoByTwo())
  await caretIn('B1')
  const before = JSON.stringify(await json())
  await pick('Insert table')
  assert.notEqual(JSON.stringify(await json()), before)
  await page.keyboard.press('ControlOrMeta+z'.replace('ControlOrMeta', process.platform === 'darwin' ? 'Meta' : 'Control'))
  await settle()
  assert.equal(JSON.stringify(await json()), before)
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+z' : 'Control+Shift+z')
  await settle()
  assert.equal(await count('.ProseMirror td table'), 1)
})

await check('inside the nested table the entry is off (depth 2 is the default), but the other entries work on the nested table', async () => {
  await mount(twoByTwo())
  await caretIn('B1')
  await pick('Insert table')
  assert.equal(await insertDisabled(), true)
  await pick('Add row below')
  await pick('Add column to the right')
  const nested = (await json()).content[1].content[0].content[1].content[1]
  assert.equal(nested.content.length, 4)
  assert.equal(nested.content[0].content.length, 4)
  assert.equal((await json()).content[1].content.length, 2, 'outer rows')
  assert.equal((await json()).content[1].content[0].content.length, 2, 'outer columns')
  await pick('Delete table')
  const cellNow = (await json()).content[1].content[0].content[1]
  assert.equal(kinds(cellNow), 'paragraph paragraph', 'the nested table is gone, the cell stays')
  assert.equal(await count('.ProseMirror table'), 1)
})

await check('tableMaxDepth: 1 turns the entry off in a cell, 3 lets a table stand in the nested one, Infinity has no limit', async () => {
  await mount(twoByTwo(), { tableMaxDepth: 1 })
  await caretIn('B1')
  assert.equal(await insertDisabled(), true)
  await caretIn('before')
  assert.equal(await insertDisabled(), false, 'outside a table it is on')
  await mount(twoByTwo(), { tableMaxDepth: 3, tableSize: { rows: 2, cols: 2 } })
  await caretIn('B1')
  await pick('Insert table')
  assert.equal(await insertDisabled(), false)
  await pick('Insert table')
  assert.equal(await depth(), 3)
  assert.equal(await insertDisabled(), true)
  await mount(twoByTwo(), { tableMaxDepth: Infinity, tableSize: { rows: 1, cols: 1 } })
  await caretIn('B1')
  for (let i = 0; i < 4; i++) await pick('Insert table')
  assert.equal(await depth(), 5)
  assert.equal(await insertDisabled(), false)
})

await check('tableSize sets the rows, columns and header row, and the entry shows them; a custom label may use {rows} and {cols}', async () => {
  await mount(twoByTwo(), { tableSize: { rows: 5, cols: 4, headerRow: false } })
  await caretIn('after')
  await openTableMenu()
  await page.click(entry('Insert table'))
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.ddt-tb-panel:not([hidden]) .ddt-tb-field input')].map((i) => i.value)), ['5', '4'], 'the fields show the size of tableSize')
  await page.click('.ddt-tb-panel:not([hidden]) .ddt-tb-submit')
  await settle()
  const t = (await json()).content.filter((n) => n.type === 'table')[1]
  assert.equal(t.content.length, 5)
  assert.equal(t.content[0].content.length, 4)
  assert.equal(kinds(t.content[0]), 'tableCell tableCell tableCell tableCell')
  await mount(twoByTwo(), { tableSize: { rows: 2, cols: 6 }, labels: { insertTable: 'Tabelle {cols}x{rows}' } })
  await caretIn('after')
  await openTableMenu()
  assert.ok(await page.isVisible(entry('Tabelle 6x2')))
  await page.keyboard.press('Escape')
  await mount(twoByTwo(), { tableSize: { rows: 'x', cols: 100000, headerRow: 'yes' } })
  await caretIn('after')
  await pick('Insert table')
  const big = (await json()).content.filter((n) => n.type === 'table')[1]
  assert.equal(big.content.length, 3, 'a bad rows value gives the default')
  assert.equal(big.content[0].content.length, 20, 'columns are cut to 20')
  assert.equal(big.content[0].content[0].type, 'tableHeader', 'a bad headerRow gives the default')
})

await check('a group of selected cells (dragged over two cells) turns the entry off and nothing is inserted', async () => {
  await mount(twoByTwo())
  await caretIn('A1')
  const boxes = await page.evaluate(() => [...document.querySelectorAll('.ProseMirror td')].slice(0, 2).map((e) => e.getBoundingClientRect().toJSON()))
  await page.mouse.move(boxes[0].x + 6, boxes[0].y + 6)
  await page.mouse.down()
  await page.mouse.move(boxes[1].x + 12, boxes[1].y + 8, { steps: 6 })
  await page.mouse.up()
  assert.equal(await page.evaluate(() => window.ed.tiptap.state.selection.$anchorCell !== undefined), true, 'two cells are selected')
  assert.equal(await insertDisabled(), true)
  assert.equal(await page.evaluate(() => DDT.insertTable(window.ed.tiptap)), false)
  assert.equal(await count('.ProseMirror td table'), 0)
})

await check('in view mode the entry is off', async () => {
  await mount(twoByTwo(), {}, { editable: false })
  assert.equal(await page.isDisabled(tableBtn), true)
})

await check('outside a table the table gets a paragraph below it, in the middle of a paragraph the paragraph is split, and an empty paragraph is used up', async () => {
  await mount(docOf(para('abcdef')))
  await caretIn('abcdef', 3)
  await pick('Insert table')
  assert.equal(kinds(await json()), 'paragraph table paragraph paragraph'.replace(' paragraph paragraph', ' paragraph'))
  const j = await json()
  assert.equal(j.content[0].content[0].text, 'abc')
  assert.equal(j.content[2].content[0].text, 'def')
  await mount(docOf(para('x'), para('')))
  await page.evaluate(() => window.ed.tiptap.commands.focus('end'))
  await focusEditor()
  await pick('Insert table')
  assert.equal(kinds(await json()), 'paragraph table paragraph')
})

await check('a nested table made by the menu runs over pages like one that was loaded: no line in a margin, every page starts at its top', async () => {
  const filler = longDoc(7, 80).content.content
  await mount(docOf(...filler, table(row(cell([para('left'), para('right')]), cell([para('x')]))), ...longDoc(2, 80).content.content), { tableSize: { rows: 45, cols: 2, headerRow: true }, tableMaxSize: { rows: 60 } })
  await caretIn('right')
  const pagesBefore = await page.evaluate(() => window.ed.getPageCount())
  await pick('Insert table')
  const pages = await page.evaluate(() => window.ed.getPageCount())
  assert.ok(pages > pagesBefore, `pages ${pagesBefore} -> ${pages}`)
  await sound('45-row nested table')
  assert.ok((await count('.ProseMirror table[data-ddt-split]')) >= 1, 'the outer table is cut')
  // type in a cell of the nested table, far from the first page, and in the paragraph below it
  await page.keyboard.type('\u0e17\u0e14\u0e2a\u0e2d\u0e1a')
  await settle()
  await sound('typing in the nested table')
  for (let i = 0; i < 12; i++) await page.keyboard.press('Tab')
  await page.keyboard.type('\u0e41\u0e16\u0e27\u0e01\u0e25\u0e32\u0e07')
  await settle()
  await sound('typing further down')
  // add rows with Tab at the last cell: the layout keeps up
  await page.evaluate(() => {
    const t = window.ed.tiptap
    let last = -1
    t.state.doc.descendants((n, pos, parent) => {
      if (n.isText === false && n.type.name === 'tableCell' && parent?.childCount === 2) last = pos
    })
    if (last >= 0) t.commands.setTextSelection(last + 2)
  })
  for (let i = 0; i < 5; i++) await page.keyboard.press('Tab')
  await settle()
  await sound('rows added at the end')
})

await check('the layout after the menu is stable: undo and redo of a table that crosses a page keep every page start in place', async () => {
  const filler = longDoc(8, 80).content.content
  await mount(docOf(...filler, table(row(cell([para('left')]), cell([para('x')])))), { tableSize: { rows: 30, cols: 2 } })
  await caretIn('left')
  await pick('Insert table')
  await sound('after insert')
  const key = process.platform === 'darwin' ? 'Meta' : 'Control'
  await page.keyboard.press(key + '+z')
  await settle()
  await sound('after undo')
  await page.keyboard.press(key + '+Shift+z')
  await settle()
  await sound('after redo')
})

await check('the arrow keys walk out of the nested table into the paragraph under it and back, and the Backspace at the start of that paragraph does not break the document', async () => {
  await mount(twoByTwo(), { tableSize: { rows: 2, cols: 2, headerRow: false } })
  await caretIn('B1')
  await pick('Insert table')
  const where = () =>
    page.evaluate(() => {
      const $f = window.ed.tiptap.state.selection.$from
      let n = 0
      for (let d = $f.depth; d > 0; d--) if ($f.node(d).type.name === 'table') n++
      return { depth: n, kind: $f.parent.isTextblock ? 'text' : 'other', parent: $f.parent.type.name, inCell: $f.node(Math.max(0, $f.depth - 1)).type.name }
    })
  assert.equal((await where()).depth, 2)
  await page.keyboard.press('ArrowDown')
  await settle()
  assert.equal((await where()).depth, 2, 'the second nested row')
  await page.keyboard.press('ArrowDown')
  await settle()
  const under = await where()
  assert.equal(under.depth, 1, 'the paragraph under the nested table')
  assert.equal(under.kind, 'text')
  await page.keyboard.press('ArrowUp')
  await settle()
  assert.equal((await where()).depth, 2, 'back into the nested table')
  await page.keyboard.press('ArrowDown')
  await settle()
  await page.keyboard.type('x')
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Backspace')
  await settle()
  await page.evaluate(() => window.ed.tiptap.state.doc.check())
  assert.equal(await count('.ProseMirror td table'), 1, 'the nested table is still there')
})

await check('a table made in a cell is kept by getValue and loaded again as it was', async () => {
  await mount(twoByTwo(), { tableSize: { rows: 2, cols: 2 } })
  await caretIn('B1')
  await pick('Insert table')
  await page.keyboard.type('keep')
  const same = await page.evaluate(() => {
    const value = window.ed.getValue()
    const host = document.createElement('div')
    document.body.appendChild(host)
    const again = DDT.createDocumentEditor({ element: host, value })
    const out = JSON.stringify(again.getValue()) === JSON.stringify(value)
    again.destroy()
    host.remove()
    return out
  })
  assert.equal(same, true)
})

await chromiumCheck('printing a nested table made by the menu gives the pages of the screen, or one fewer', async () => {
  const filler = longDoc(7, 80).content.content
  await mount(docOf(...filler, table(row(cell([para('left')]), cell([para('x')]))), ...longDoc(2, 80).content.content), { tableSize: { rows: 45, cols: 2 }, tableMaxSize: { rows: 60 } })
  await caretIn('left')
  await pick('Insert table')
  const pages = await page.evaluate(() => window.ed.getPageCount())
  await page.emulateMedia({ media: 'print' })
  const pdf = await page.pdf({ preferCSSPageSize: true })
  await page.emulateMedia({ media: 'screen' })
  const printed = (pdf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) || []).length
  assert.ok(printed === pages || printed === pages - 1, `${printed} pages in the PDF, ${pages} on screen`)
})

// ---- the size grid at the top of the table menu ---------------------------------------------------------------------------

/** The centre of the cell at this row and column (1-based) of the open grid, in page pixels. */
const cellPoint = (row, col) =>
  page.evaluate(
    ({ row, col }) => {
      const grid = document.querySelector('.ddt-tb-panel:not([hidden]) .ddt-tb-picker-grid')
      const cols = Number(grid.style.getPropertyValue('--ddt-tb-picker-cols'))
      const r = grid.children[(row - 1) * cols + (col - 1)].getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    },
    { row, col },
  )
const gridSize = () =>
  page.evaluate(() => {
    const grid = document.querySelector('.ddt-tb-panel:not([hidden]) .ddt-tb-picker-grid')
    const cols = Number(grid.style.getPropertyValue('--ddt-tb-picker-cols'))
    return { rows: grid.children.length / cols, cols }
  })
const readout = () => page.evaluate(() => document.querySelector('.ddt-tb-panel:not([hidden]) .ddt-tb-picker-label').textContent)
const litCells = () => count('.ddt-tb-panel:not([hidden]) .ddt-tb-picker-on')
const hoverCell = async (row, col) => {
  const { x, y } = await cellPoint(row, col)
  await page.mouse.move(x, y)
}
const tablesOf = async () => (await json()).content.filter((n) => n.type === 'table')

await check('the grid is above "Insert table...", lights the cells under the mouse and names the size; a click inserts that size (header row kept)', async () => {
  await mount(twoByTwo())
  await caretIn('after')
  await openTableMenu()
  assert.deepEqual(await gridSize(), { rows: 8, cols: 8 })
  assert.equal(await page.evaluate(() => document.querySelector('.ddt-tb-panel:not([hidden])').firstElementChild.className), 'ddt-tb-picker')
  assert.equal(await readout(), 'Choose the size of the table')
  await hoverCell(3, 5)
  assert.equal(await readout(), '3 × 5')
  assert.equal(await litCells(), 15)
  await hoverCell(1, 1)
  assert.equal(await litCells(), 1)
  await page.mouse.move(2, 2) // away from the grid
  assert.equal(await litCells(), 0)
  assert.ok(await page.isVisible(entry('Insert table')), 'the entry stays below the grid')
  await hoverCell(4, 6)
  await page.mouse.down()
  await page.mouse.up()
  await settle()
  assert.equal(await page.isVisible('.ddt-tb-panel:not([hidden])'), false, 'the menu closes')
  const t = (await tablesOf())[1]
  assert.equal(t.content.length, 4)
  assert.equal(t.content[0].content.length, 6)
  assert.equal(t.content[0].content[0].type, 'tableHeader')
  assert.equal(t.content[1].content[0].type, 'tableCell')
  assert.equal(await page.evaluate(() => document.activeElement?.closest('.ProseMirror') !== null), true, 'the caret is back in the editor')
  await page.keyboard.type('x')
  assert.match(JSON.stringify((await tablesOf())[1].content[0].content[0]), /"text":"x"/)
})

await check('a press-drag-release chooses where the mouse lets go; letting go well outside the grid inserts nothing', async () => {
  await mount(twoByTwo())
  await caretIn('after')
  await openTableMenu()
  let p = await cellPoint(1, 1)
  await page.mouse.move(p.x, p.y)
  await page.mouse.down()
  p = await cellPoint(5, 2)
  await page.mouse.move(p.x, p.y, { steps: 6 })
  assert.equal(await readout(), '5 × 2')
  await page.mouse.up()
  await settle()
  assert.equal((await tablesOf()).length, 2)
  assert.equal((await tablesOf())[1].content.length, 5)
  assert.equal((await tablesOf())[1].content[0].content.length, 2)
  await openTableMenu()
  p = await cellPoint(2, 2)
  await page.mouse.move(p.x, p.y)
  await page.mouse.down()
  await page.mouse.move(p.x + 400, p.y + 300, { steps: 8 })
  assert.equal(await litCells(), 0)
  await page.mouse.up()
  await settle()
  assert.equal((await tablesOf()).length, 2)
})

await check('the grid is a fixed 8 x 8 by default: the mouse on its last cell does not grow it', async () => {
  await mount(twoByTwo())
  await caretIn('after')
  await openTableMenu()
  await hoverCell(8, 8)
  await hoverCell(8, 8)
  assert.deepEqual(await gridSize(), { rows: 8, cols: 8 })
  assert.equal(await readout(), '8 × 8')
  await page.mouse.down()
  await page.mouse.up()
  await settle()
  const t = (await tablesOf())[1]
  assert.equal(t.content.length, 8)
  assert.equal(t.content[0].content.length, 8)
})

await check('with tablePicker maxRows and maxCols the grid grows by a row and a column at the edge, up to 15 x 15, stays in the window, and is 8 x 8 again at the next opening', async () => {
  await mount(twoByTwo(), { tablePicker: { maxRows: 15, maxCols: 15 } })
  await caretIn('after')
  await openTableMenu()
  await hoverCell(8, 8)
  assert.deepEqual(await gridSize(), { rows: 9, cols: 9 })
  for (let i = 0; i < 10; i++) {
    const { rows, cols } = await gridSize()
    await hoverCell(rows, cols)
  }
  assert.deepEqual(await gridSize(), { rows: 15, cols: 15 })
  assert.ok(await page.evaluate(() => { const r = document.querySelector('.ddt-tb-panel:not([hidden])').getBoundingClientRect(); return r.right <= window.innerWidth && r.left >= 0 }), 'the menu stays inside the window')
  await hoverCell(15, 15)
  assert.equal(await readout(), '15 × 15')
  await page.mouse.down()
  await page.mouse.up()
  await settle()
  const t = (await tablesOf())[1]
  assert.equal(t.content.length, 15)
  assert.equal(t.content[0].content.length, 15)
  await caretIn('after')
  await openTableMenu()
  assert.deepEqual(await gridSize(), { rows: 8, cols: 8 })
})

await check('the grid in a cell of a table puts a table there; at the depth limit it is greyed out and does nothing', async () => {
  await mount(twoByTwo())
  await caretIn('B1')
  await openTableMenu()
  await hoverCell(2, 3)
  await page.mouse.down()
  await page.mouse.up()
  await settle()
  assert.equal(await depth(), 2)
  const nested = (await tablesOf())[0].content[0].content[1].content.find((n) => n.type === 'table')
  assert.equal(nested.content.length, 2)
  assert.equal(nested.content[0].content.length, 3)
  await openTableMenu()
  assert.equal(await count('.ddt-tb-panel:not([hidden]) .ddt-tb-picker-off'), 1)
  await hoverCell(2, 2)
  await page.mouse.down()
  await page.mouse.up()
  await settle()
  assert.equal(await litCells(), 0)
  assert.equal(await depth(), 2)
  assert.equal(JSON.stringify(await json()).match(/"type":"table"/g).length, 2)
  await page.keyboard.press('Escape')
})

await check('the keyboard: the arrow keys of the menu still reach "Insert table", Shift+Tab reaches the grid, its arrow keys choose and Enter inserts', async () => {
  await mount(twoByTwo())
  await caretIn('B1')
  await page.focus(tableBtn)
  await page.keyboard.press('Enter')
  await page.waitForSelector('.ddt-tb-panel:not([hidden])')
  assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), 'Insert table…', 'the first entry has the focus')
  await page.keyboard.press('ArrowDown')
  assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), 'Add row below', 'ArrowDown walks the entries')
  // Shift+Tab goes back over the entries to the grid (WebKit does not Tab to buttons, so it gets there sooner).
  for (let i = 0; i < 3 && (await page.evaluate(() => document.activeElement.className)) !== 'ddt-tb-picker-grid'; i++) await page.keyboard.press('Shift+Tab')
  assert.equal(await page.evaluate(() => document.activeElement.className), 'ddt-tb-picker-grid')
  for (const k of ['ArrowDown', 'ArrowDown', 'ArrowRight', 'ArrowRight']) await page.keyboard.press(k)
  assert.equal(await readout(), '2 × 3')
  assert.equal(await page.evaluate(() => document.activeElement.className), 'ddt-tb-picker-grid', 'the arrow keys stayed in the grid')
  await page.keyboard.press('Enter')
  await settle()
  const nested = (await tablesOf())[0].content[0].content[1].content.find((n) => n.type === 'table')
  assert.equal(nested.content.length, 2)
  assert.equal(nested.content[0].content.length, 3)
})

await check('tablePicker sets the first and the largest size, labels change the texts, false leaves the grid out', async () => {
  await mount(twoByTwo(), { tablePicker: { rows: 3, cols: 4, maxRows: 5, maxCols: 4 }, labels: { tablePicker: 'Größe', tablePickerSize: '{cols} x {rows}' } })
  await caretIn('after')
  await openTableMenu()
  assert.deepEqual(await gridSize(), { rows: 3, cols: 4 })
  await hoverCell(3, 4)
  assert.equal(await readout(), '4 x 3')
  for (let i = 0; i < 4; i++) {
    const { rows, cols } = await gridSize()
    await hoverCell(rows, cols)
  }
  assert.deepEqual(await gridSize(), { rows: 5, cols: 4 })
  await page.keyboard.press('Escape')
  await mount(twoByTwo(), { tablePicker: false })
  await caretIn('after')
  await openTableMenu()
  assert.equal(await count('.ddt-tb-panel:not([hidden]) .ddt-tb-picker'), 0)
  assert.ok(await page.isVisible(entry('Insert table')))
  await page.keyboard.press('Escape')
})

await check('the CSS variables --ddt-tb-picker-cell, -line and -fill style the grid', async () => {
  await mount(twoByTwo())
  await page.evaluate(() => document.getElementById('tb').style.cssText = '--ddt-tb-picker-cell: 30px; --ddt-tb-picker-line: rgb(255, 0, 0); --ddt-tb-picker-fill: rgb(0, 255, 0)')
  await caretIn('after')
  await openTableMenu()
  await hoverCell(1, 1)
  const style = await page.evaluate(() => {
    const cell = document.querySelector('.ddt-tb-picker-cell')
    const cs = getComputedStyle(cell)
    return { w: cell.getBoundingClientRect().width, h: cell.getBoundingClientRect().height, line: cs.borderRightColor, fill: cs.backgroundColor }
  })
  assert.ok(Math.abs(style.w - 30) < 1.5 && Math.abs(style.h - 30) < 1.5, JSON.stringify(style))
  assert.equal(style.line, 'rgb(255, 0, 0)')
  assert.equal(style.fill, 'rgb(0, 255, 0)')
  await page.keyboard.press('Escape')
})

await check('the menu with the grid is not cut or scrolled, and the menu of a button near the right edge moves left', async () => {
  await mount(twoByTwo(), { items: ['separator', 'table'] })
  await page.setViewportSize({ width: 360, height: 700 })
  await caretIn('after')
  await openTableMenu()
  const box = await page.evaluate(() => {
    const p = document.querySelector('.ddt-tb-panel:not([hidden])')
    return { scrolls: p.scrollHeight > p.clientHeight + 1, left: p.getBoundingClientRect().left, right: p.getBoundingClientRect().right }
  })
  assert.equal(box.scrolls, false)
  assert.ok(box.left >= 0 && box.right <= 360, JSON.stringify(box))
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 1280, height: 800 })
})

/** Every table that stands in a cell: how far it reaches past the content edge of that cell, and past the left edge of the cell beside it. */
const nestedOverrun = () =>
  page.evaluate(() => {
    const rows = []
    for (const t of document.querySelectorAll('.ProseMirror td table, .ProseMirror th table')) {
      const cell = t.closest('td, th')
      const c = cell.getBoundingClientRect()
      const r = t.getBoundingClientRect()
      const next = cell.nextElementSibling?.getBoundingClientRect()
      rows.push({ over: Math.max(0, r.right - c.right, c.left - r.left), intoNeighbour: next ? Math.max(0, r.right - next.left) : 0, width: Math.round(r.width) })
    }
    return rows
  })

await check('a nested table of many columns shrinks to the cell that holds it instead of running over the cell beside it (Word does the same)', async () => {
  // 2 columns outside: the cell is about 320px, and 20 columns used to ask for 20 x 25 = 500px
  await mount(docOf(para('before'), table(row(cell([para('left')]), cell([para('right text')])))), { tableSize: { rows: 2, cols: 20 } })
  await caretIn('left')
  await pick('Insert table')
  let fits = await nestedOverrun()
  assert.equal(fits.length, 1)
  assert.ok(fits[0].over <= 0.5 && fits[0].intoNeighbour <= 0.5, JSON.stringify(fits))
  // 4 columns outside: the cell is about 150px, narrower than the columns' paddings add up to, and the table still stays inside
  await mount(docOf(table(row(cell([para('a')]), cell([para('b')]), cell([para('c')]), cell([para('d')])))), { tableSize: { rows: 3, cols: 20 } })
  await caretIn('a')
  await pick('Insert table')
  fits = await nestedOverrun()
  assert.ok(fits.length === 1 && fits[0].over <= 0.5 && fits[0].intoNeighbour <= 0.5, JSON.stringify(fits))
  // the same through the size grid, at its largest default size (15 columns)
  await mount(docOf(table(row(cell([para('left')]), cell([para('right text')])))), { tablePicker: { maxRows: 15, maxCols: 15 } })
  await caretIn('left')
  await openTableMenu()
  for (let i = 0; i < 20 && (await gridSize()).cols < 15; i++) {
    const { rows, cols } = await gridSize()
    await hoverCell(rows, cols)
  }
  assert.equal((await gridSize()).cols, 15)
  assert.ok(await page.evaluate(() => document.querySelector('.ddt-tb-panel:not([hidden])').getBoundingClientRect().right <= window.innerWidth), 'the menu with the grown grid stays inside the window')
  await hoverCell(2, 15)
  assert.equal(await readout(), '2 × 15')
  await page.mouse.down()
  await page.mouse.up()
  await settle()
  fits = await nestedOverrun()
  assert.ok(fits.length === 1 && fits[0].over <= 0.5 && fits[0].intoNeighbour <= 0.5, JSON.stringify(fits))
  const nested = (await json()).content[0].content[0].content[0].content.find((n) => n.type === 'table')
  assert.equal(nested.content[0].content.length, 15, 'the grid made 15 columns')
})

await check('a 20-column nested table that runs over pages stays inside its cell on every page', async () => {
  const filler = longDoc(7, 80).content.content
  await mount(docOf(...filler, table(row(cell([para('left')]), cell([para('right text')]))), ...longDoc(2, 80).content.content), { tableSize: { rows: 45, cols: 20 }, tableMaxSize: { rows: 60 } })
  await caretIn('left')
  await pick('Insert table')
  await sound('20-column nested table over pages')
  assert.ok((await count('.ProseMirror table[data-ddt-split]')) >= 1, 'the outer table is cut')
  const fits = await nestedOverrun()
  assert.ok(fits.length >= 1, 'the nested table is drawn')
  for (const f of fits) assert.ok(f.over <= 0.5 && f.intoNeighbour <= 0.5, JSON.stringify(fits))
})

await check('--ddt-table-min-width puts a floor under the table back (it then reaches out of a narrow cell, as before 0.20.1)', async () => {
  await mount(docOf(table(row(cell([para('left')]), cell([para('right text')])))), { tableSize: { rows: 2, cols: 20 } })
  await page.evaluate(() => document.body.style.setProperty('--ddt-table-min-width', '500px'))
  await caretIn('left')
  await pick('Insert table')
  const fits = await nestedOverrun()
  assert.ok(fits[0].over > 20, JSON.stringify(fits))
  await page.evaluate(() => document.body.style.removeProperty('--ddt-table-min-width'))
})

// ---- "Insert table...": the fields for the rows and columns ----------------------------------------------------------------

await check('"Insert table..." opens fields for the rows and columns: typing with the keyboard and Enter inserts that size, the menu closes and the caret is in the new table', async () => {
  await mount(twoByTwo())
  await caretIn('after')
  await openTableMenu()
  await page.click(entry('Insert table'))
  assert.equal(await count('.ddt-tb-panel:not([hidden]) .ddt-tb-field input'), 2)
  assert.equal(await page.evaluate(() => document.activeElement?.tagName), 'INPUT', 'the rows field has the focus')
  await page.keyboard.press('Control+a')
  await page.keyboard.type('6')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Control+a')
  await page.keyboard.type('4')
  await page.keyboard.press('Enter')
  await settle()
  assert.equal(await page.isVisible('.ddt-tb-panel:not([hidden])'), false, 'the menu closes')
  const t = (await tablesOf())[1]
  assert.equal(t.content.length, 6)
  assert.equal(t.content[0].content.length, 4)
  assert.equal(t.content[0].content[0].type, 'tableHeader')
  assert.equal(await depth(), 1, 'the caret is in the new table')
  await page.keyboard.type('x')
  assert.match(JSON.stringify((await tablesOf())[1].content[0].content[0]), /"text":"x"/)
})

await check('the fields cut a bigger size to 20 x 20 and ignore an empty field; tableMaxSize changes the limits (rows up to 100, columns up to 20); the form stays inside the window', async () => {
  await mount(twoByTwo())
  await caretIn('after')
  await openTableMenu()
  await page.click(entry('Insert table'))
  const [rowsField, colsField] = await page.$$('.ddt-tb-panel:not([hidden]) .ddt-tb-field input')
  assert.ok(await page.evaluate(() => { const r = document.querySelector('.ddt-tb-panel:not([hidden])').getBoundingClientRect(); return r.right <= window.innerWidth && r.left >= 0 }), 'the form is inside the window sideways')
  await rowsField.fill('')
  await page.click('.ddt-tb-panel:not([hidden]) .ddt-tb-submit')
  assert.equal((await tablesOf()).length, 1, 'an empty field inserts nothing')
  assert.equal(await page.isVisible('.ddt-tb-panel:not([hidden])'), true, 'and the form stays')
  await rowsField.fill('500')
  await colsField.fill('99')
  await page.click('.ddt-tb-panel:not([hidden]) .ddt-tb-submit')
  await settle()
  let t = (await tablesOf())[1]
  assert.deepEqual([t.content.length, t.content[0].content.length], [20, 20])
  await mount(twoByTwo(), { tableMaxSize: { rows: 100, cols: 50 } })
  await caretIn('after')
  await openTableMenu()
  await page.click(entry('Insert table'))
  const [r2, c2] = await page.$$('.ddt-tb-panel:not([hidden]) .ddt-tb-field input')
  assert.deepEqual(await page.evaluate(([a, b]) => [a.max, b.max], [r2, c2]), ['100', '20'])
  await r2.fill('70')
  await c2.fill('3')
  await page.click('.ddt-tb-panel:not([hidden]) .ddt-tb-submit')
  await settle()
  t = (await tablesOf())[1]
  assert.deepEqual([t.content.length, t.content[0].content.length], [70, 3])
})

await check('Escape closes the form without a table; the form is greyed out at the depth limit', async () => {
  await mount(twoByTwo())
  await caretIn('after')
  await openTableMenu()
  await page.click(entry('Insert table'))
  await page.keyboard.press('Escape')
  assert.equal(await page.isVisible('.ddt-tb-panel:not([hidden])'), false)
  assert.equal((await tablesOf()).length, 1)
  await mount(twoByTwo(), { tableMaxDepth: 1 })
  await caretIn('B1')
  assert.equal(await insertDisabled(), true)
})

await q.finish()
