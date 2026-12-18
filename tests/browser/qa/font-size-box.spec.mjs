// QA: the font size control is a box that can be typed into plus a button with the list of sizes (0.21.0). A real keyboard and mouse.
// Run: node tests/browser/qa/font-size-box.spec.mjs
import assert from 'node:assert/strict'
import { createQa, makeDoc } from './_qa.mjs'

const q = await createQa('font-size-box')
const { page, check, settle, focusEditor } = q

const para = (text, fontSize) => ({ type: 'paragraph', content: [{ type: 'text', text, ...(fontSize ? { marks: [{ type: 'textStyle', attrs: { fontSize } }] } : {}) }] })
const docOf = (...blocks) => {
  const doc = makeDoc([])
  doc.content.content = blocks
  return doc
}

const mount = async (doc, toolbarOptions = {}) => {
  await page.evaluate(
    ({ doc, toolbarOptions }) => {
      window.tb?.destroy()
      document.getElementById('tb')?.remove()
      const host = document.createElement('div')
      host.id = 'tb'
      document.body.insertBefore(host, document.getElementById('app'))
      window.ed?.destroy()
      window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc })
      window.ed.layoutNow()
      window.tb = DDT.createToolbar({ element: host, editor: window.ed, ...toolbarOptions })
    },
    { doc, toolbarOptions },
  )
  await settle()
}
const box = '.ddt-tb-size'
const sizeOfText = (text) =>
  page.evaluate((t) => {
    let found = null
    window.ed.tiptap.state.doc.descendants((n) => {
      if (n.isText && n.text === t) found = n.marks.map((m) => m.attrs.fontSize).find((s) => s != null) ?? null
    })
    return found
  }, text)
/** Selects the text of the first paragraph with the editor's own selection and gives the editor the focus. */
const selectFirst = async () => {
  await page.evaluate(() => {
    window.ed.tiptap.commands.setTextSelection({ from: 1, to: window.ed.tiptap.state.doc.firstChild.content.size + 1 })
  })
  await focusEditor()
  await settle()
}
const boxValue = () => page.inputValue(box)
const editorHasFocus = () => page.evaluate(() => document.activeElement?.closest('.ProseMirror') !== null)

await check('the box shows the size at the caret, a click selects it all, typing a number and Enter sets it and gives the focus back to the editor', async () => {
  await mount(docOf(para('hello world'), para('second')))
  await selectFirst()
  assert.equal(await boxValue(), '16', 'text without a size shows the default size')
  await page.click(box)
  assert.equal(await page.evaluate(() => { const i = document.querySelector('.ddt-tb-size'); return i.selectionStart === 0 && i.selectionEnd === i.value.length }), true, 'the whole size is selected')
  await page.keyboard.type('30')
  await page.keyboard.press('Enter')
  await settle()
  assert.equal(await sizeOfText('hello world'), 30)
  assert.equal(await sizeOfText('second'), null)
  assert.equal(await editorHasFocus(), true, 'the caret is back in the editor')
  assert.equal(await boxValue(), '30')
  // the paper really draws it
  assert.equal(await page.evaluate(() => getComputedStyle([...document.querySelectorAll('.ProseMirror span')].find((e) => e.textContent === 'hello world')).fontSize), `${30 * (96 / 72)}px`)
})

await check('a decimal size, a comma, "pt" and a size above 72 or below 1 are accepted or cut to the range; something that is not a size changes nothing', async () => {
  await mount(docOf(para('hello world')))
  await selectFirst()
  const type = async (text) => {
    await page.click(box)
    await page.keyboard.type(text)
    await page.keyboard.press('Enter')
    await settle()
  }
  await type('10,5pt')
  assert.equal(await sizeOfText('hello world'), 10.5)
  await selectFirst()
  await type('999')
  assert.equal(await sizeOfText('hello world'), 72)
  assert.equal(await boxValue(), '72')
  await selectFirst()
  await type('0')
  assert.equal(await sizeOfText('hello world'), 72, '0 is not a size')
  await selectFirst()
  await type('abc')
  assert.equal(await sizeOfText('hello world'), 72)
  assert.equal(await boxValue(), '72', 'the real size is shown again')
  await selectFirst()
  await type('16')
  assert.equal(await sizeOfText('hello world'), null, 'typing the default size removes the size')
})

await check('Escape puts the old size back and gives the focus to the editor; leaving the box applies a typed size; the arrow button opens the list and a size in it is chosen', async () => {
  await mount(docOf(para('hello world', 20)))
  await selectFirst()
  await page.click(box)
  await page.keyboard.type('44')
  await page.keyboard.press('Escape')
  await settle()
  assert.equal(await boxValue(), '20')
  assert.equal(await sizeOfText('hello world'), 20)
  assert.equal(await editorHasFocus(), true)
  await selectFirst()
  await page.click(box)
  await page.keyboard.type('26')
  await page.click('button[aria-label="Bold"]') // leaves the box
  await settle()
  assert.equal(await sizeOfText('hello world'), 26, 'applied when the box was left')
  await selectFirst()
  await page.click('button[aria-label="Font size"]')
  await page.waitForSelector('.ddt-tb-panel:not([hidden])')
  const items = await page.evaluate(() => [...document.querySelectorAll('.ddt-tb-panel:not([hidden]) .ddt-tb-item')].map((b) => b.textContent.trim()))
  assert.deepEqual(items, ['5 pt', '6 pt', '7 pt', '8 pt', '9 pt', '10 pt', '11 pt', '12 pt', '14 pt', '16 pt', '18 pt', '20 pt', '22 pt', '24 pt', '26 pt', '28 pt', '36 pt', '48 pt', '72 pt'])
  assert.equal(await page.evaluate(() => document.querySelector('.ddt-tb-panel:not([hidden]) [aria-checked="true"]').textContent.trim()), '26 pt')
  await page.click('.ddt-tb-panel:not([hidden]) .ddt-tb-item:has-text("48 pt")')
  await settle()
  assert.equal(await sizeOfText('hello world'), 48)
  assert.equal(await boxValue(), '48')
})

await check('ArrowDown in the box opens the list, and the list opens inside the window; several sizes leave the box empty with a dash, and typing does not get overwritten', async () => {
  await mount(docOf({ type: 'paragraph', content: [{ type: 'text', text: 'big', marks: [{ type: 'textStyle', attrs: { fontSize: 30 } }] }, { type: 'text', text: 'small', marks: [{ type: 'textStyle', attrs: { fontSize: 12 } }] }] }))
  await selectFirst()
  assert.equal(await boxValue(), '')
  assert.equal(await page.getAttribute(box, 'placeholder'), '–')
  await page.click(box)
  await page.keyboard.type('3')
  await page.evaluate(() => window.tb.update())
  assert.equal(await boxValue(), '3', 'an update of the toolbar does not overwrite the typed text')
  await page.keyboard.press('Escape')
  await selectFirst()
  await page.focus(box)
  await page.keyboard.press('ArrowDown')
  await page.waitForSelector('.ddt-tb-panel:not([hidden])')
  assert.ok(await page.evaluate(() => { const r = document.querySelector('.ddt-tb-panel:not([hidden])').getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth }))
})

await check('fontSizeRange and fontSizes change the typed range and the list; the box is disabled while the editor is read only', async () => {
  await mount(docOf(para('hello world')), { fontSizeRange: { min: 8, max: 120 }, fontSizes: [10, 20, 30] })
  await selectFirst()
  await page.click(box)
  await page.keyboard.type('100')
  await page.keyboard.press('Enter')
  await settle()
  assert.equal(await sizeOfText('hello world'), 100)
  await selectFirst()
  await page.click(box)
  await page.keyboard.type('3')
  await page.keyboard.press('Enter')
  await settle()
  assert.equal(await sizeOfText('hello world'), 8)
  await page.click('button[aria-label="Font size"]')
  assert.equal(await page.evaluate(() => document.querySelectorAll('.ddt-tb-panel:not([hidden]) .ddt-tb-item').length), 3)
  await page.keyboard.press('Escape')
  await page.evaluate(() => { window.ed.tiptap.setEditable(false); window.tb.update() })
  assert.equal(await page.isDisabled(box), true)
})

await q.finish()
