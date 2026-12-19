// QA: a mark the editor does not have (a `link`, a `highlight` from another system) stays on its text, draws nothing, survives
// editing, undo, copy and paste inside the editor, "Clear formatting", and is saved again as it came. `keepUnknownMarks: false`
// removes it on load. Run: node tests/browser/qa/unknown-marks.spec.mjs
import assert from 'node:assert/strict'
import { createQa, makeDoc } from './_qa.mjs'

const q = await createQa('unknown-marks')
const { page, check, settle, mount, focusEditor } = q

const LINK = { type: 'link', attrs: { href: 'https://example.com/a?b=1&c=2' } }
const HIGHLIGHT = { type: 'highlight', attrs: { color: '#ff0' } }
const para = (...texts) => ({ type: 'paragraph', content: texts })
const text = (t, ...marks) => ({ type: 'text', text: t, ...(marks.length ? { marks } : {}) })
const docOf = (...blocks) => makeDoc(blocks)

/** The marks on every text of the first paragraph, as `text:type,type` (order of the marks does not matter). */
const marksOf = (index = 0) =>
  page.evaluate((index) => {
    const block = window.ed.getValue().content.content[index]
    return (block.content ?? []).map((t) => `${t.text}:${(t.marks ?? []).map((m) => m.type).sort().join(',')}`)
  }, index)
const valueJson = () => page.evaluate(() => JSON.stringify(window.ed.getValue().content))
const caretAt = (needle, offset) =>
  page.evaluate(
    ({ needle, offset }) => {
      let found = -1
      window.ed.tiptap.state.doc.descendants((n, pos) => {
        if (found < 0 && n.isText && n.text.includes(needle)) found = pos + n.text.indexOf(needle) + offset
      })
      if (found < 0) throw new Error('no ' + needle)
      window.ed.tiptap.commands.setTextSelection(found)
    },
    { needle, offset },
  )

await check('unknown marks are on their text after load, nothing is reported, and getValue gives them back with their attributes', async () => {
  await page.evaluate(() => {
    window.reports = []
  })
  const doc = docOf(para(text('plain '), text('linked', LINK, { type: 'bold' }), text(' both', LINK, HIGHLIGHT)))
  await page.evaluate((doc) => {
    window.ed?.destroy()
    window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc, onInvalidData: (r) => window.reports.push(r.issues.map((i) => i.code)) })
    window.ed.layoutNow()
  }, doc)
  await settle()
  const reports = await page.evaluate(() => window.reports.length)
  assert.equal(reports, 0)
  assert.deepEqual(await marksOf(), ['plain :', 'linked:bold,link', ' both:highlight,link'])
  const back = JSON.parse(await valueJson()).content[0].content
  assert.deepEqual(back[1].marks.find((m) => m.type === 'link'), LINK)
  assert.deepEqual(back[2].marks.find((m) => m.type === 'highlight'), HIGHLIGHT)
})

await check('the text with an unknown mark looks like plain text: same colour, no underline, same size', async () => {
  await mount(docOf(para(text('plain '), text('linked', LINK))), {})
  await settle()
  const look = await page.evaluate(() => {
    const span = document.querySelector('[data-unknown-mark="link"]')
    const own = getComputedStyle(span)
    const base = getComputedStyle(span.parentElement)
    return { same: own.color === base.color && own.fontSize === base.fontSize && own.fontWeight === base.fontWeight, underline: own.textDecorationLine }
  })
  assert.equal(look.same, true)
  assert.equal(look.underline, 'none')
})

await check('typing inside the marked text keeps the mark; typing at its end does not extend it; Enter in the middle keeps it on both halves', async () => {
  await mount(docOf(para(text('ab', LINK))), {})
  await settle()
  await focusEditor()
  await caretAt('ab', 1)
  await page.keyboard.type('X')
  assert.deepEqual(await marksOf(), ['aXb:link'])
  await caretAt('aXb', 3)
  await page.keyboard.type('Z')
  assert.deepEqual(await marksOf(), ['aXb:link', 'Z:'])
  await caretAt('aXb', 1)
  await page.keyboard.press('Enter')
  await settle()
  const all = await page.evaluate(() => window.ed.getValue().content.content.map((b) => (b.content ?? []).map((t) => `${t.text}:${(t.marks ?? []).length}`)))
  assert.deepEqual(all, [['a:1'], ['Xb:1', 'Z:0']])
})

await check('undo and redo of typing in marked text keep the marks', async () => {
  await mount(docOf(para(text('ab', LINK, HIGHLIGHT))), {})
  await settle()
  await focusEditor()
  await caretAt('ab', 1)
  await page.keyboard.type('Q')
  await page.keyboard.press('ControlOrMeta+z')
  assert.deepEqual(await marksOf(), ['ab:highlight,link'])
  await page.keyboard.press('ControlOrMeta+Shift+z')
  assert.deepEqual(await marksOf(), ['aQb:highlight,link'])
})

await check('copy and paste inside the editor keeps the mark; HTML from outside with the same markup does not bring one in', async () => {
  await mount(docOf(para(text('copy me', LINK)), para('target ')), {})
  await settle()
  await page.evaluate(() => {
    window.__clip = null
    document.addEventListener('copy', (e) => (window.__clip = e.clipboardData.getData('text/html')))
  })
  await focusEditor()
  await page.evaluate(() => window.ed.tiptap.commands.setTextSelection({ from: 1, to: 8 }))
  await page.keyboard.press('ControlOrMeta+c')
  await page.waitForTimeout(80)
  const html = await page.evaluate(() => window.__clip)
  assert.ok(html && html.includes('data-unknown-mark'), html)
  await page.evaluate(() => window.ed.tiptap.commands.focus('end'))
  await page.evaluate((h) => window.ed.tiptap.view.pasteHTML(h), html)
  await settle()
  assert.ok((await marksOf(1)).some((t) => t.endsWith(':link')), JSON.stringify(await marksOf(1)))
  // The same markup from another page has another session token: plain text only.
  await page.evaluate(() => {
    window.ed.tiptap.commands.focus('end')
    window.ed.tiptap.view.pasteHTML('<p><span data-unknown-mark="link" data-ddt-session="other" data-raw=\'{"type":"link","attrs":{"href":"https://evil.example"}}\'>evil</span></p>')
  })
  await settle()
  assert.ok(!(await valueJson()).includes('evil.example'))
  assert.ok((await page.evaluate(() => window.ed.tiptap.getText())).includes('evil'))
})

await check('Clear formatting (the toolbar button) removes bold and colour but keeps the unknown mark', async () => {
  await page.evaluate(() => {
    window.tb?.destroy()
    document.getElementById('tb')?.remove()
  })
  await mount(docOf(para(text('hello', LINK, { type: 'bold' }))), {})
  await page.evaluate(() => {
    const host = document.createElement('div')
    host.id = 'tb'
    document.body.insertBefore(host, document.getElementById('app'))
    window.tb = DDT.createToolbar({ element: host, editor: window.ed })
  })
  await settle()
  await focusEditor()
  await page.evaluate(() => window.ed.tiptap.commands.selectAll())
  await page.click('#tb button[aria-label="Clear formatting"]')
  await settle()
  assert.deepEqual(await marksOf(), ['hello:link'])
})

await check('keepUnknownMarks: false removes the marks on load, keeps the text, and reports them', async () => {
  await page.evaluate(() => {
    window.tb?.destroy()
    document.getElementById('tb')?.remove()
    window.reports = []
  })
  await page.evaluate((doc) => {
    window.ed?.destroy()
    window.ed = DDT.createDocumentEditor({
      element: document.getElementById('app'),
      value: doc,
      keepUnknownMarks: false,
      onInvalidData: (r) => window.reports.push(r.issues.map((i) => i.code)),
    })
    window.ed.layoutNow()
  }, docOf(para(text('linked', LINK, { type: 'bold' }))))
  await settle()
  assert.deepEqual(await marksOf(), ['linked:bold'])
  assert.deepEqual(await page.evaluate(() => window.reports), [['unknown-mark']])
})

await q.finish()
