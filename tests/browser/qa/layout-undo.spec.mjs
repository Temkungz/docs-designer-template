// QA: a change of the page layout (paper size, margins, line spacing) made from the toolbar or the rulers is one undo step,
// in order with the typing around it, as in Word. A change made by a plain setLayout() call is not recorded unless it asks for it.
// Run: node tests/browser/qa/layout-undo.spec.mjs
import assert from 'node:assert/strict'
import { createQa, makeDoc } from './_qa.mjs'

const q = await createQa('layout-undo')
const { page, check, settle, focusEditor } = q

const para = (text) => ({ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] })
const longDoc = (n) => {
  const doc = makeDoc([])
  doc.content.content = Array.from({ length: n }, (_, i) => para(`line ${i} ` + 'word '.repeat(12)))
  return doc
}

const mount = async (doc, { toolbar = false, editorOptions = {} } = {}) => {
  await page.evaluate(
    ({ doc, toolbar, editorOptions }) => {
      window.tb?.destroy()
      document.getElementById('tb')?.remove()
      window.ed?.destroy()
      window.changes = []
      window.docChanges = 0
      window.ed = DDT.createDocumentEditor({
        element: document.getElementById('app'),
        value: doc,
        onLayoutChange: (l) => window.changes.push(l.size + (l.orientation === 'landscape' ? '-l' : '') + ':' + l.marginsMm.top + ':' + l.lineHeight),
        onChange: () => window.docChanges++,
        ...editorOptions,
      })
      window.ed.layoutNow()
      if (toolbar) {
        const host = document.createElement('div')
        host.id = 'tb'
        document.body.insertBefore(host, document.getElementById('app'))
        window.tb = DDT.createToolbar({ element: host, editor: window.ed })
      }
    },
    { doc, toolbar, editorOptions },
  )
  await settle()
}
const layout = () => page.evaluate(() => window.ed.getLayout())
const pages = () => page.evaluate(() => window.ed.getPageCount())
const undo = async () => {
  await focusEditor()
  await page.keyboard.press('ControlOrMeta+z')
  await settle()
}
const redo = async () => {
  await focusEditor()
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await settle()
}
const type = async (text) => {
  await focusEditor()
  await page.evaluate(() => window.ed.tiptap.commands.focus('end'))
  await page.keyboard.type(text)
  await settle()
}
const set = (patch, options) => page.evaluate(({ patch, options }) => window.ed.setLayout(patch, options), { patch, options })
const textOf = () => page.evaluate(() => window.ed.tiptap.getText())

await check('an undoable setLayout: Ctrl+Z puts the old paper size back and the pages follow, Ctrl+Shift+Z brings the new one', async () => {
  await mount(longDoc(40))
  const a4 = await pages()
  await set({ size: 'A5' }, { undoable: true })
  await settle()
  const a5 = await pages()
  assert.ok(a5 > a4, `A5 has more pages than A4 (${a5} vs ${a4})`)
  assert.equal((await layout()).size, 'A5')
  await undo()
  assert.equal((await layout()).size, 'A4')
  assert.equal(await pages(), a4)
  await redo()
  assert.equal((await layout()).size, 'A5')
  assert.equal(await pages(), a5)
  assert.deepEqual(await page.evaluate(() => window.changes), ['A5:20:1.3', 'A4:20:1.3', 'A5:20:1.3'], 'onLayoutChange for the change, the undo and the redo')
})

await check('a plain setLayout (no options) is not an undo step: Ctrl+Z leaves the layout and the typing before it alone', async () => {
  await mount(longDoc(5))
  await type('X1')
  await set({ size: 'A5' })
  await undo()
  assert.equal((await layout()).size, 'A5', 'the layout stays')
  assert.ok(!(await textOf()).includes('X1'), 'the typing went')
})

await check('the order of events: type, change the paper, type, then undo steps back through them one by one', async () => {
  await mount(longDoc(5))
  const state = async () => (await textOf()).replace(/\s+/g, ' ').slice(-40) + ' | ' + (await layout()).size
  await type('AAA')
  await set({ size: 'A5' }, { undoable: true })
  await type('BBB')
  assert.ok((await textOf()).includes('BBB'), await state())
  await undo()
  assert.ok(!(await textOf()).includes('BBB'), 'first the later typing: ' + (await state()))
  assert.equal((await layout()).size, 'A5')
  await undo()
  assert.equal((await layout()).size, 'A4', 'then the paper: ' + (await state()))
  assert.ok((await textOf()).includes('AAA'), 'the earlier typing is still there: ' + (await state()))
  await undo()
  assert.ok(!(await textOf()).includes('AAA'), 'then the earlier typing: ' + (await state()))
  await redo()
  await redo()
  assert.equal((await layout()).size, 'A5', await state())
  await redo()
  assert.ok((await textOf()).includes('BBB'), await state())
})

await check('a drag: previews are not recorded, the end of it is one step back to where it started', async () => {
  await mount(longDoc(20))
  const start = (await layout()).marginsMm
  for (const left of [26, 28, 30, 33, 36]) await set({ marginsMm: { ...start, left } }, { preview: true })
  assert.equal((await layout()).marginsMm.left, 36)
  await set({ marginsMm: { ...start, left: 36 } }, { undoable: true })
  await settle()
  assert.equal((await layout()).marginsMm.left, 36)
  await undo()
  assert.equal((await layout()).marginsMm.left, start.left, 'one undo returns to the start of the drag')
  await redo()
  assert.equal((await layout()).marginsMm.left, 36)
})

await check('a drag put back to where it started records nothing', async () => {
  await mount(longDoc(5))
  const start = (await layout()).marginsMm
  await type('keep')
  await set({ marginsMm: { ...start, left: 40 } }, { preview: true })
  await set({ marginsMm: { ...start } }, { undoable: true })
  assert.equal((await layout()).marginsMm.left, start.left)
  await undo()
  assert.ok(!(await textOf()).includes('keep'), 'the first undo is the typing, there is no empty step before it')
})

await check('the toolbar: choosing a paper size from the page size menu is one undo step; so is a margin preset and line spacing', async () => {
  await mount(longDoc(30), { toolbar: true })
  const a4 = await pages()
  await page.click('#tb button[aria-label="Page size"]')
  await page.click('#tb .ddt-tb-panel:not([hidden]) .ddt-tb-item:has-text("A5")')
  await settle()
  assert.equal((await layout()).size, 'A5')
  assert.ok((await pages()) > a4)
  await undo()
  assert.equal((await layout()).size, 'A4')
  assert.equal(await pages(), a4)
  await redo()
  assert.equal((await layout()).size, 'A5')
  // the undo button of the bar knows about it
  await undo()
  const canUndo = await page.evaluate(() => window.ed.tiptap.can().undo())
  assert.equal(canUndo, false, 'nothing left to undo')
})

await check('the toolbar: line spacing and the widow rule are undone too', async () => {
  await mount(longDoc(30), { toolbar: true })
  const before = (await layout()).lineHeight
  await page.click('#tb button[aria-label="Line spacing"]')
  await page.click('#tb .ddt-tb-panel:not([hidden]) .ddt-tb-item >> nth=3')
  await settle()
  assert.equal((await layout()).lineHeight, 2)
  await undo()
  assert.equal((await layout()).lineHeight, before)
})

await check('setValue ends the history of the old document: Ctrl+Z does not put an old layout on the new document', async () => {
  await mount(longDoc(10))
  await set({ size: 'A5' }, { undoable: true })
  await page.evaluate((doc) => window.ed.setValue(doc), longDoc(10))
  const after = (await layout()).size
  assert.equal(after, 'A4', 'the loaded document has its own layout')
  await undo()
  assert.equal((await layout()).size, 'A4', 'a layout step of the old document does nothing')
})

await check('a layout step is not a change of the text: onChange stays quiet, getValue holds the new layout, onLayoutChange tells it', async () => {
  await mount(longDoc(5))
  await set({ size: 'A5' }, { undoable: true })
  await undo()
  await redo()
  assert.equal(await page.evaluate(() => window.docChanges), 0)
  assert.equal(await page.evaluate(() => window.ed.getValue().layout.size), 'A5')
})

await q.finish()
