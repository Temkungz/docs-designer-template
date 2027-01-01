// QA: what a screen reader is given: the ruler scale, the read-only state, page breaks in tables, menu commands, page numbers, header and footer.
// The attributes are checked in every engine; the accessibility tree itself only in Chromium (DevTools protocol).
// Not a test with a real screen reader. Run: node tests/browser/qa/screen-reader.spec.mjs
import assert from 'node:assert/strict'
import { createQa, makeDoc } from './_qa.mjs'

const q = await createQa('screen-reader')
const { page, check, chromiumCheck, settle } = q

const paragraph = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })
const cell = (text) => ({ type: 'tableCell', content: [paragraph(text)] })
const ROWS = 60
const table = { type: 'table', content: Array.from({ length: ROWS }, (_, i) => ({ type: 'tableRow', content: [cell(`row ${i + 1}`), cell(`value ${i + 1}`)] })) }

/** A fresh editor with the toolbar and the ruler above it. */
const mount = async (content, editorOptions = {}) => {
  await page.evaluate(
    ({ doc, editorOptions }) => {
      window.tb?.destroy()
      window.rl?.destroy()
      document.getElementById('chrome')?.remove()
      const chrome = document.createElement('div')
      chrome.id = 'chrome'
      chrome.innerHTML = '<div id="tb"></div><div id="rl" style="width:794px"></div>'
      document.body.insertBefore(chrome, document.getElementById('app'))
      window.ed?.destroy()
      window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc, ...editorOptions })
      window.ed.layoutNow()
      window.tb = DDT.createToolbar({ element: document.getElementById('tb'), editor: window.ed })
      window.rl = DDT.createRuler({ element: document.getElementById('rl'), layout: window.ed.getLayout() })
    },
    { doc: makeDoc(content), editorOptions },
  )
  await settle()
}

const editorState = () =>
  page.evaluate(() => {
    const dom = window.ed.tiptap.view.dom
    return { readonly: dom.getAttribute('aria-readonly'), editable: dom.getAttribute('contenteditable'), role: dom.getAttribute('role'), label: dom.getAttribute('aria-label') }
  })

await check('read-only: the editable area says so, also after switching back and forth', async () => {
  await mount([paragraph('text')])
  assert.equal((await editorState()).readonly, null, 'no aria-readonly while editing')
  await page.evaluate(() => window.ed.setEditable(false))
  assert.deepEqual(await editorState(), { readonly: 'true', editable: 'false', role: 'textbox', label: 'Document editor' })
  // another change of the attributes (spell checking) keeps it
  await page.evaluate(() => window.ed.setSpellcheck(true))
  assert.equal((await editorState()).readonly, 'true', 'still read-only after a spellcheck change')
  await page.evaluate(() => window.ed.setEditable(true))
  assert.equal((await editorState()).readonly, null, 'gone when editable again')
  // a host may call Tiptap itself
  await page.evaluate(() => window.ed.tiptap.setEditable(false))
  assert.equal((await editorState()).readonly, 'true', 'set by tiptap.setEditable')
})

await check('read-only from the start', async () => {
  await mount([paragraph('text')], { editable: false })
  assert.equal((await editorState()).readonly, 'true')
})

await check('the ruler scale is hidden from screen readers, its handles are not', async () => {
  await mount([paragraph('text')])
  const got = await page.evaluate(() => ({
    labels: document.querySelectorAll('#rl .ddt-ruler__label').length,
    read: [...document.querySelectorAll('#rl .ddt-ruler__label')].filter((n) => !n.closest('[aria-hidden="true"]')).length,
    hiddenHandles: [...document.querySelectorAll('#rl [role="slider"]')].filter((n) => n.closest('[aria-hidden="true"]')).length,
  }))
  assert.ok(got.labels > 5, `the scale has numbers (${got.labels})`)
  assert.equal(got.read, 0, 'numbers outside aria-hidden')
  assert.equal(got.hiddenHandles, 0, 'handles inside aria-hidden')
})

await check('a page break inside a table is hidden from screen readers', async () => {
  await mount([table])
  const got = await page.evaluate(() => {
    const spacers = [...document.querySelectorAll('.ProseMirror tr.ddt-pagebreak')]
    return { spacers: spacers.length, hidden: spacers.filter((tr) => tr.getAttribute('aria-hidden') === 'true').length }
  })
  assert.ok(got.spacers >= 1, 'the table crosses a page')
  assert.equal(got.hidden, got.spacers)
})

await check('page numbers drawn after the text are hidden from screen readers', async () => {
  await mount([table], { showPageNumbers: true })
  const got = await page.evaluate(() => {
    const numbers = [...document.querySelectorAll('.ddt-pagenum')]
    return { numbers: numbers.length, hidden: numbers.filter((n) => n.getAttribute('aria-hidden') === 'true').length }
  })
  assert.ok(got.numbers >= 2, `page numbers are drawn (${got.numbers})`)
  assert.equal(got.hidden, got.numbers)
})

/** Opens the menu of one toolbar button and reads its entries. */
const menu = async (name) => {
  await page.locator(`#tb button[aria-label="${name}"]`).click()
  const entries = await page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll('#tb [role^="menuitem"]')]
        .filter((n) => n.offsetParent !== null)
        .map((n) => [n.textContent.trim(), `${n.getAttribute('role')} checked=${n.getAttribute('aria-checked')} current=${n.getAttribute('aria-current')}`]),
    ),
  )
  await page.keyboard.press('Escape')
  return entries
}
const COMMAND = 'menuitem checked=null current=null'

await check('table menu: commands are commands, "Repeat header row" is an on / off entry', async () => {
  await mount([{ type: 'table', content: [{ type: 'tableRow', content: [cell('a'), cell('b')] }] }])
  await page.evaluate(() => window.ed.tiptap.chain().setTextSelection(4).focus().run())
  const got = await menu('Table')
  const { 'Repeat header row on every page': repeat, ...commands } = got
  assert.match(repeat, /^menuitemcheckbox checked=(true|false) current=null$/)
  assert.ok('Insert table\u2026' in commands, `entries: ${Object.keys(got).join(', ')}`)
  assert.ok(Object.keys(commands).length >= 8, `entries: ${Object.keys(got).join(', ')}`)
  for (const [label, state] of Object.entries(commands)) assert.equal(state, COMMAND, label)
})

await check('header and footer menu: commands are commands, the open one is marked as current', async () => {
  await mount([paragraph('text')])
  const got = await menu('Header & footer')
  for (const label of ['Edit header', 'Edit footer', 'Remove header', 'Remove footer']) assert.equal(got[label], COMMAND, label)
  assert.match(got['Page numbers'], /^menuitemcheckbox checked=/)
  assert.match(got['Different first page'], /^menuitemcheckbox checked=/)
  await page.evaluate(() => window.ed.editHeaderFooter('header'))
  await settle()
  const editing = await menu('Header & footer')
  assert.equal(editing['Edit header'], 'menuitem checked=null current=true')
  assert.equal(editing['Edit footer'], COMMAND)
})

await check('menus that choose a value keep their choices', async () => {
  await mount([paragraph('text')])
  await page.evaluate(() => window.ed.tiptap.chain().setTextSelection(2).focus().run())
  const got = await menu('Line spacing')
  const { 'Prevent single lines at page breaks': widow, ...values } = got
  assert.match(widow, /^menuitemcheckbox checked=/)
  assert.ok(Object.keys(values).length >= 3, `entries: ${Object.keys(got).join(', ')}`)
  for (const [label, state] of Object.entries(values)) assert.match(state, /^menuitemradio checked=(true|false) current=null$/, label)
})

/** What Chromium hands to a screen reader: role and name of every node that is not ignored. */
const accessibilityTree = async () => {
  const cdp = await page.context().newCDPSession(page)
  const { nodes } = await cdp.send('Accessibility.getFullAXTree')
  await cdp.detach()
  return nodes.filter((n) => !n.ignored).map((n) => ({ role: n.role?.value, name: n.name?.value ?? '' }))
}

await chromiumCheck('accessibility tree: only the real rows of the table, no ruler numbers, no loose page numbers', async () => {
  await mount([table], { showPageNumbers: true })
  // the toolbar's own boxes show numbers (font size); this check is about the ruler and the pages
  await page.evaluate(() => window.tb.destroy())
  const nodes = await accessibilityTree()
  assert.equal(nodes.filter((n) => n.role === 'row').length, ROWS, 'rows')
  const texts = nodes.filter((n) => n.role === 'StaticText').map((n) => n.name.trim())
  assert.deepEqual(texts.filter((t) => /^\d+$/.test(t)), [], 'numbers read by themselves')
  assert.deepEqual(texts.filter((t) => /^\d+ \/ \d+$/.test(t)), [], 'page numbers')
})

const oneLine = (text) => ({ type: 'doc', content: [paragraph(text)] })
const headerFooter = {
  header: { default: oneLine('Company report'), first: oneLine('Cover page') },
  footer: { default: oneLine('Confidential'), first: oneLine('Cover footer') },
}
/** Mounts a long document with a header and a footer on every page. */
const mountWithHeaderFooter = async (layout = {}) => {
  await mount([table])
  await page.evaluate(
    ({ headerFooter, layout }) => {
      window.ed.setLayout({ ...window.ed.getLayout(), ...layout })
      window.ed.setHeaderFooter(headerFooter)
      window.ed.layoutNow()
    },
    { headerFooter, layout },
  )
  await settle()
}
/** The texts of the drawn headers and footers that a screen reader is given, and how many copies are drawn. */
const copies = () =>
  page.evaluate(() => {
    const boxes = [...document.querySelectorAll('.ddt-hf-layer > .ddt-hf-box')]
    return { drawn: boxes.length, pages: window.ed.getPageCount(), read: boxes.filter((b) => !b.closest('[aria-hidden="true"]')).map((b) => b.textContent) }
  })

await check('a header and a footer are given to screen readers once, not once for every page', async () => {
  await mountWithHeaderFooter()
  const got = await copies()
  assert.ok(got.pages >= 2, `more than one page (${got.pages})`)
  assert.equal(got.drawn, got.pages * 2, 'every page still draws both')
  assert.deepEqual(got.read, ['Company report', 'Confidential'])
})

await check('with a different first page, the first and the other ones are each given once', async () => {
  await mountWithHeaderFooter({ differentFirstPage: true })
  const got = await copies()
  assert.ok(got.pages >= 3, `more than two pages (${got.pages})`)
  assert.deepEqual(got.read, ['Cover page', 'Cover footer', 'Company report', 'Confidential'])
})

await check('while a header is open it is read from its editor, not from the copies on the other pages', async () => {
  await mountWithHeaderFooter()
  await page.evaluate(() => window.ed.editHeaderFooter('header'))
  await settle()
  assert.deepEqual((await copies()).read, [])
  const editors = await page.evaluate(() => [...document.querySelectorAll('.ddt-hf-live [role="textbox"]')].filter((n) => !n.closest('[aria-hidden="true"]')).map((n) => n.textContent))
  assert.deepEqual(editors, ['Company report', 'Confidential'])
  await page.evaluate(() => window.ed.closeHeaderFooter())
  await settle()
  assert.deepEqual((await copies()).read, ['Company report', 'Confidential'], 'back after closing')
})

await chromiumCheck('accessibility tree: the header and the footer appear once', async () => {
  await mountWithHeaderFooter()
  await page.evaluate(() => window.tb.destroy())
  const texts = (await accessibilityTree()).filter((n) => n.role === 'StaticText').map((n) => n.name.trim())
  assert.equal(texts.filter((t) => t === 'Company report').length, 1, 'header')
  assert.equal(texts.filter((t) => t === 'Confidential').length, 1, 'footer')
})

await q.finish()
