// Drives demo/html/index.html (the plain-HTML demo) like a user. Run: node tests/browser/element-demo.spec.mjs
// The page is served by demo/html/serve.mjs; the bundle it loads is built on the fly from src/standalone.ts.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { launch, root, makeDoc, waitForFocus } from './_shared/harness.mjs'
import { bundleStandalone, openBlankPage, makeChecker } from './_shared/bundles.mjs'
import { startServer } from '../../demo/html/serve.mjs'

const vendor = join(root, 'demo/html/vendor')
mkdirSync(vendor, { recursive: true })
writeFileSync(join(vendor, 'docs-designer-template.global.js'), await bundleStandalone())
const server = await startServer(0, { copy: false })
const url = `http://localhost:${server.address().port}/`

const browser = await launch()
const { page, errors } = await openBlankPage(browser)
// No network in tests: answer the Google Fonts stylesheet request that the demo opts into with an empty file.
await page.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }))
await page.goto(url)
await page.waitForFunction(() => document.getElementById('editor')?.editor)
const { state, check } = makeChecker()
const settle = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))))
const value = () => page.evaluate(() => document.getElementById('editor').getValue())
const json = (v) => JSON.stringify(v)

await settle()

await check('starts with the sample document, the JSON box mirrors getValue(), the page counter shows the number of pages (at least 3: one table row is longer than a page)', async () => {
  const boxed = await page.evaluate(() => JSON.parse(document.getElementById('json').value))
  assert.deepEqual(boxed, await value())
  // the exact number depends on the fonts of the machine
  const pages = await page.evaluate(() => document.getElementById('editor').getPageCount())
  assert.ok(pages >= 3, `pages=${pages}`)
  assert.equal(await page.textContent('#pages'), `Pages: ${pages}`)
  assert.ok(await page.isVisible('#editor .ProseMirror table[data-ddt-split]'), 'the long row of the sample is split')
})

await check('the header shows the package version (the __VERSION__ placeholder is replaced) and the "Try it" panel is there', async () => {
  assert.match(await page.textContent('.ver'), /^version \d+\.\d+\.\d+ tech demo$/)
  assert.equal(await page.evaluate(() => document.body.textContent.includes('__VERSION__')), false)
  assert.ok(await page.isVisible('aside h2:has-text("Try it")'))
})

const btn = (label) => `button[aria-label="${label}"]`
const pick = async (trigger, item) => {
  await page.click(btn(trigger))
  await page.click(`.ddt-tb-panel:not([hidden]) .ddt-tb-item:has-text("${item}")`)
  // "Insert table..." opens its fields: the button inserts the 3 x 3 table they show
  if (item === 'Insert table') await page.click('.ddt-tb-panel:not([hidden]) .ddt-tb-submit')
  await settle()
}

await check('the built-in toolbar is shown above the ruler and the paper', async () => {
  assert.ok(await page.isVisible('#editor .ddt-toolbar'))
  assert.ok(await page.evaluate(() => {
    const tb = document.querySelector('#editor .ddt-toolbar')
    const ruler = document.querySelector('#editor .ddt-ruler')
    return Boolean(tb && ruler && (tb.compareDocumentPosition(ruler) & Node.DOCUMENT_POSITION_FOLLOWING))
  }))
})

await check('the toolbar has the Clear formatting button, and the demo adds a font group of its own', async () => {
  assert.ok(await page.isVisible(btn('Clear formatting')))
  // The formatting controls stay disabled until the person has clicked into the text.
  assert.ok(await page.isDisabled(btn('Font')))
  await page.click('.ProseMirror p')
  assert.ok(await page.isEnabled(btn('Font')))
  await page.click(btn('Font'))
  assert.equal(await page.textContent('.ddt-tb-panel:not([hidden]) .ddt-tb-heading:last-of-type'), 'More fonts')
  assert.ok(await page.isVisible('.ddt-tb-panel:not([hidden]) .ddt-tb-item:has-text("Courier New")'))
  await page.keyboard.press('Escape')
})

await check('bold / italic / underline / strikethrough buttons mark the selected text', async () => {
  await page.click('.ProseMirror p')
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' marks')
  await settle() // let the page layout finish before the word is selected: Shift+Ctrl+Left right after typing sometimes selected nothing
  await page.keyboard.press('Shift+Control+ArrowLeft')
  assert.equal(await page.evaluate(() => document.getElementById('editor').editor.tiptap.state.selection.empty), false, 'a word is selected')
  for (const label of ['Bold', 'Italic', 'Underline', 'Strikethrough']) await page.click(btn(label))
  await settle()
  const v = json(await value())
  for (const mark of ['bold', 'italic', 'underline', 'strike']) assert.match(v, new RegExp(`"type":"${mark}"`))
  assert.equal(await page.getAttribute(btn('Bold'), 'aria-pressed'), 'true')
})

await check('align buttons center the paragraph and show the pressed state', async () => {
  await page.click(btn('Center'))
  await settle()
  assert.match(json(await value()), /"textAlign":"center"/)
  assert.equal(await page.getAttribute(btn('Center'), 'aria-pressed'), 'true')
  await page.click(btn('Distribute (Thai justify)'))
  assert.match(json(await value()), /"textAlign":"justify"/)
  await page.click(btn('Align left'))
})

await check('undo and redo', async () => {
  // The sample document already has one bold word, so count the bold marks instead of looking for any.
  const bolds = async () => (json(await value()).match(/"type":"bold"/g) ?? []).length
  const before = await bolds()
  await page.click(btn('Bold')) // toggles bold off again on the text typed above
  assert.equal(await bolds(), before - 1)
  await page.click(btn('Undo'))
  assert.equal(await bolds(), before)
  await page.click(btn('Redo'))
  assert.equal(await bolds(), before - 1)
})

await check('the sample shows every kind of block: headings, lists, quote, line, colour, indent, code and a table', async () => {
  const v = json(await value())
  for (const type of ['heading', 'bulletList', 'orderedList', 'blockquote', 'horizontalRule', 'table', 'tableHeader', 'code']) assert.match(v, new RegExp(`"type":"${type}"`), type)
  assert.match(v, /"color":"#d93025"/)
  assert.match(v, /"indentLeftMm":12\.7/)
  assert.ok(await page.isVisible('#editor .ProseMirror table'))
  assert.ok(await page.isVisible('#editor .ddt-pagenum'), 'page numbers are on')
})

await check('the text style menu, text colour, lists, quote, line and indent buttons change the document', async () => {
  const count = async (type) => (json(await value()).match(new RegExp(`"type":"${type}"`, 'g')) ?? []).length
  // Text style: the last paragraph becomes Heading 3 and back.
  await page.click('.ProseMirror > p:last-of-type')
  await pick('Text style', 'Heading 3')
  assert.match(await page.textContent(btn('Text style')), /Heading 3/)
  const headings = await count('heading')
  await pick('Text style', 'Paragraph')
  assert.equal(await count('heading'), headings - 1)
  // Colour: select the last word, make it purple, then clear it.
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Shift+Control+ArrowLeft')
  await pick('Text color', 'Purple')
  assert.match(json(await value()), /"color":"#8e24aa"/)
  await pick('Text color', 'Default')
  assert.doesNotMatch(json(await value()), /#8e24aa/)
  // Lists, quote, line, inline code on the last paragraph.
  const lists = await count('bulletList')
  await page.click(btn('Bullet list'))
  assert.equal(await count('bulletList'), lists + 1)
  assert.equal(await page.getAttribute(btn('Bullet list'), 'aria-pressed'), 'true')
  await page.click(btn('Bullet list'))
  assert.equal(await count('bulletList'), lists)
  const quotes = await count('blockquote')
  await page.click(btn('Block quote'))
  assert.equal(await count('blockquote'), quotes + 1)
  await page.click(btn('Block quote'))
  const lines = await count('horizontalRule')
  await page.click(btn('Horizontal line'))
  assert.equal(await count('horizontalRule'), lines + 1)
  await page.keyboard.press('Control+z')
  await page.click(btn('Increase indent'))
  assert.match(json(await value()), /"indentLeftMm":12\.7/)
  await page.click(btn('Decrease indent'))
  await settle()
  await page.click(btn('Undo'))
  await page.click(btn('Undo'))
})

await check('the "Page numbers" entry of the Header & footer menu switches the numbers at the foot of the pages off and on again', async () => {
  const numbers = () => page.$$eval('#editor .ddt-pagenum', (nodes) => nodes.map((n) => n.textContent))
  const entry = '.ddt-tb-panel:not([hidden]) .ddt-tb-item:has-text("Page numbers")'
  const open = async () => {
    await page.click(btn('Header & footer'))
    return page.getAttribute(entry, 'aria-checked')
  }
  assert.equal(await page.locator(btn('Page numbers')).count(), 0, 'the default bar has no separate page numbers button any more')
  assert.equal(await open(), 'true', 'the demo starts with page numbers on')
  await page.keyboard.press('Escape')
  const start = await numbers()
  assert.ok(start.length >= 2 && /^1 \/ \d+$/.test(start[0]), JSON.stringify(start))
  const pagesBefore = await page.textContent('#pages')
  await open()
  await page.click(entry)
  await settle()
  assert.deepEqual(await numbers(), [])
  assert.equal(await page.getAttribute('#editor', 'show-page-numbers'), null)
  assert.equal(await page.textContent('#pages'), pagesBefore, 'the page count does not change')
  assert.equal(await open(), 'false')
  await page.click(entry)
  await settle()
  assert.deepEqual(await numbers(), start)
  assert.equal(await page.getAttribute('#editor', 'show-page-numbers'), '')
})

await check('there is no spell check button and spell checking stays off', async () => {
  assert.equal(await page.locator(btn('Spell check')).count(), 0)
  assert.equal(await page.getAttribute('#editor .ProseMirror', 'spellcheck'), 'false')
})

await check('the table menu inserts a table and edits the one in the sample', async () => {
  const tables = async () => (json(await value()).match(/"type":"table"/g) ?? []).length
  const rows = async () => (json(await value()).match(/"type":"tableRow"/g) ?? []).length
  const before = await tables()
  await page.click('.ProseMirror > p:last-of-type')
  await pick('Table', 'Insert table')
  assert.equal(await tables(), before + 1)
  await page.click(btn('Table'))
  assert.ok(!(await page.isDisabled('.ddt-tb-panel:not([hidden]) .ddt-tb-item:has-text("Insert table")')), 'a table may stand in a cell of a table')
  await page.keyboard.press('Escape')
  const r = await rows()
  await pick('Table', 'Add row below')
  assert.equal(await rows(), r + 1)
  await pick('Table', 'Delete table')
  assert.equal(await tables(), before)
})

await check('the table menu has a size grid: the mouse lights the cells, a click inserts a table of that size, and "Insert table" below it stays', async () => {
  const tables = async () => (json(await value()).match(/"type":"table"/g) ?? []).length
  const rows = async () => (json(await value()).match(/"type":"tableRow"/g) ?? []).length
  const before = await tables()
  const rowsBefore = await rows()
  await page.click('.ProseMirror > p:last-of-type')
  await page.click(btn('Table'))
  await page.waitForSelector('.ddt-tb-panel:not([hidden]) .ddt-tb-picker-grid')
  const cell = await page.evaluate(() => {
    const grid = document.querySelector('.ddt-tb-panel:not([hidden]) .ddt-tb-picker-grid')
    const cols = Number(grid.style.getPropertyValue('--ddt-tb-picker-cols'))
    const r = grid.children[1 * cols + 3].getBoundingClientRect() // row 2, column 4
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  await page.mouse.move(cell.x, cell.y)
  assert.equal(await page.textContent('.ddt-tb-panel:not([hidden]) .ddt-tb-picker-label'), '2 \u00d7 4')
  assert.equal(await page.locator('.ddt-tb-panel:not([hidden]) .ddt-tb-picker-on').count(), 8)
  assert.ok(await page.isVisible('.ddt-tb-panel:not([hidden]) .ddt-tb-item:has-text("Insert table")'))
  await page.mouse.down()
  await page.mouse.up()
  assert.equal(await tables(), before + 1)
  assert.equal(await rows(), rowsBefore + 2)
  assert.equal(await page.locator('.ProseMirror table').last().locator('tr:not(.ddt-pagebreak)').first().locator('th, td').count(), 4)
  await pick('Table', 'Delete table')
  assert.equal(await tables(), before)
})

await check('table cells: dragging or Shift+clicking selects them (drawn highlighted), Merge cells joins them, Split cell undoes it', async () => {
  const cell = (i) => page.locator('#editor .ProseMirror tr:not(.ddt-pagebreak) > :is(td, th)').nth(i)
  const tableMenu = async () => {
    await page.click(btn('Table'))
    const on = async (name) => !(await page.isDisabled(`.ddt-tb-panel:not([hidden]) .ddt-tb-item:has-text("${name}")`))
    const out = { merge: await on('Merge cells'), split: await on('Split cell') }
    await page.keyboard.press('Escape')
    return out
  }
  const selected = () => page.locator('#editor .ProseMirror .selectedCell').count()
  const merged = async () => (json(await value()).match(/"colspan":2/g) ?? []).length
  await cell(0).scrollIntoViewIfNeeded()
  // One cell: nothing to merge, nothing merged to split.
  await cell(0).click()
  assert.deepEqual(await tableMenu(), { merge: false, split: false })
  // Drag from one cell into the next, the way text is selected.
  const a = await cell(0).boundingBox()
  const b = await cell(1).boundingBox()
  await page.mouse.move(a.x + 10, a.y + a.height / 2)
  await page.mouse.down()
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 6 })
  await page.mouse.up()
  await settle()
  assert.equal(await selected(), 2, 'both cells are selected')
  // The shade is the cell's own background image (a cell that is positioned would hide the collapsed border lines).
  const shade = await page.evaluate(() => getComputedStyle(document.querySelector('#editor .ProseMirror .selectedCell')).backgroundImage)
  assert.match(shade, /^linear-gradient\(/, 'the selected cell draws a highlight')
  assert.doesNotMatch(shade, /rgba\(0, 0, 0, 0\)/, 'the highlight has a colour')
  // The colour can be changed with the CSS property --ddt-cell-selection.
  const custom = await page.evaluate(() => {
    const host = document.getElementById('editor')
    host.style.setProperty('--ddt-cell-selection', 'rgb(255, 0, 0)')
    const image = getComputedStyle(document.querySelector('#editor .ProseMirror .selectedCell')).backgroundImage
    host.style.removeProperty('--ddt-cell-selection')
    return image
  })
  assert.equal(custom, 'linear-gradient(rgb(255, 0, 0), rgb(255, 0, 0))')
  assert.deepEqual(await tableMenu(), { merge: true, split: false })
  // Shift+click makes the same selection.
  await cell(0).click()
  await cell(1).click({ modifiers: ['Shift'] })
  await settle()
  assert.equal(await selected(), 2, 'Shift+click selects the cells too')
  const before = await merged()
  await pick('Table', 'Merge cells')
  assert.equal(await merged(), before + 1)
  await cell(0).click()
  assert.deepEqual(await tableMenu(), { merge: false, split: true })
  await pick('Table', 'Split cell')
  assert.equal(await merged(), before)
})

await check('font family and font size menus write into the document', async () => {
  await page.click('.ProseMirror p:last-child')
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Shift+Control+ArrowLeft')
  await pick('Font', 'Prompt')
  assert.match(json(await value()), /"fontFamily":"\\"Prompt\\", sans-serif"/)
  assert.match(await page.textContent(btn('Font')), /Prompt/)
  await pick('Font size', '24 pt')
  assert.match(json(await value()), /"fontSize":24/)
})

await check('margin presets and line spacing change the layout and refresh the JSON box', async () => {
  await pick('Page margins', 'Narrow')
  await pick('Line spacing', '1.5')
  const layout = (await value()).layout
  assert.equal(layout.marginsMm.left, 12.7)
  assert.equal(layout.lineHeight, 1.5)
  const boxed = await page.evaluate(() => JSON.parse(document.getElementById('json').value))
  assert.equal(boxed.layout.marginsMm.left, 12.7)
  await pick('Page margins', 'Wide')
  const wide = (await value()).layout.marginsMm
  assert.deepEqual([wide.top, wide.left, wide.right, wide.bottom], [25.4, 50.8, 50.8, 25.4])
})

await check('the line spacing menu has the single lines switch, on at first, and it is saved with the layout', async () => {
  const item = page.getByRole('menuitemcheckbox', { name: 'Prevent single lines at page breaks' })
  await page.evaluate(() => {
    window.layoutEvents = []
    document.querySelector('docs-designer-template').addEventListener('layoutchange', (e) => window.layoutEvents.push(e.detail.widowControl))
  })
  for (const expected of [false, true]) {
    await page.getByRole('button', { name: 'Line spacing' }).click()
    assert.equal(await item.getAttribute('aria-checked'), String(!expected))
    await item.click()
    assert.equal((await value()).layout.widowControl, expected)
  }
  assert.deepEqual(await page.evaluate(() => window.layoutEvents), [false, true])
})

await check('Load JSON names what is wrong: a bad value is repaired and listed, an unusable one is refused and the text stays', async () => {
  const load = async (text) => {
    await page.fill('#json', text)
    await page.click('#load')
    return page.textContent('#status')
  }
  const original = await value()
  const repaired = { ...original, layout: { ...original.layout, marginsMm: { ...original.layout.marginsMm, top: -5 } } }
  assert.match(await load(json(repaired)), /Loaded with problems: layout\.marginsMm\.top: -5 is outside 5 to 60, used 5 \[out-of-range\]/)
  assert.equal((await value()).layout.marginsMm.top, 5)
  const before = json(await value())
  assert.match(await load('"oops"'), /Not loaded, the document is unchanged: document: must be an object/)
  assert.equal(json(await value()), before)
  assert.match(await load('{oops'), /^Not valid JSON:/)
  assert.equal(await load(json(original)), 'Loaded.')
})

await check('the page counter follows a long document', async () => {
  const long = makeDoc(Array.from({ length: 70 }, (_, i) => `\u0e22\u0e48\u0e2d\u0e2b\u0e19\u0e49\u0e32\u0e17\u0e35\u0e48 ${i} ` + '\u0e02\u0e49\u0e2d\u0e04\u0e27\u0e32\u0e21\u0e17\u0e14\u0e2a\u0e2d\u0e1a\u0e01\u0e32\u0e23\u0e41\u0e1a\u0e48\u0e07\u0e2b\u0e19\u0e49\u0e32 '.repeat(12)))
  await page.evaluate((d) => (document.getElementById('editor').value = d), long)
  await page.evaluate(() => document.getElementById('editor').editor.layoutNow())
  await settle()
  const n = Number((await page.textContent('#pages')).replace(/\D/g, ''))
  assert.ok(n >= 3, `pages=${n}`)
})

await check('the side ruler stands left of the paper, stays on the page being edited (not on the page in view), and its handles change the margins', async () => {
  const rail = () =>
    page.evaluate(() => {
      const el = document.querySelector('#editor .ddt-element-vrail')
      const paper = document.querySelector('#editor .ddt-paper').getBoundingClientRect()
      const r = el.getBoundingClientRect()
      return { page: Number(el.dataset.ddtPage), left: Math.round(r.right - paper.left), width: Math.round(r.width), height: Math.round(r.height) }
    })
  const first = await rail()
  assert.equal(first.page, 1)
  assert.equal(first.left, 0, 'the rail ends where the paper starts')
  assert.ok(first.width >= 20 && first.height > 1000, JSON.stringify(first))
  // Scrolling does not move it: it stays on the page being edited.
  await page.evaluate(() => {
    const paper = document.querySelector('#editor .ddt-paper')
    window.scrollTo(0, window.scrollY + paper.getBoundingClientRect().top + 2 * 1160.5 + 100)
  })
  await settle()
  assert.equal((await rail()).page, 1)
  // A click puts the ruler beside the page of the caret.
  await page.click('.ProseMirror p:nth-child(60)')
  await settle()
  assert.ok((await rail()).page >= 3, 'caret page')
  // Scrolling away again leaves it where the caret is.
  const caretPage = (await rail()).page
  await page.evaluate(() => window.scrollTo(0, 0))
  await settle()
  assert.equal((await rail()).page, caretPage)
  // Switching the ruler off and on again returns to the page it was on.
  await page.evaluate(() => (document.getElementById('editor').ruler = false))
  await page.evaluate(() => (document.getElementById('editor').ruler = true))
  await settle()
  assert.equal((await rail()).page, caretPage)
  // Both rulers are 24 px thick and count in cm from the margin: 2 1 | 0 1 2 ... (the page has a 2 to 3 cm left margin).
  const sizes = await page.evaluate(() => ({
    v: document.querySelector('#editor .ddt-ruler--vertical').getBoundingClientRect().width,
    h: document.querySelector('#editor .ddt-ruler--horizontal').getBoundingClientRect().height,
    labels: [...document.querySelectorAll('#editor .ddt-ruler--horizontal .ddt-ruler__label')].slice(0, 4).map((n) => n.textContent),
  }))
  assert.equal(Math.round(sizes.v), 24)
  assert.equal(Math.round(sizes.h), 24)
  assert.deepEqual(sizes.labels, ['2', '1', '0', '1'])
  await page.click('.ProseMirror p:nth-child(1)')
  await settle()
  assert.equal((await rail()).page, 1)
  // Dragging the top handle changes the top margin.
  const before = (await value()).layout.marginsMm.top
  const box = await (await page.$('#editor .ddt-element-vrail [aria-label="Top margin"]')).boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 30, { steps: 5 })
  await page.mouse.up()
  await settle()
  assert.ok((await value()).layout.marginsMm.top > before, 'top margin grew')
  // The whole drag is one undo step: Ctrl+Z puts the margin back, Ctrl+Shift+Z drags it again.
  const after = (await value()).layout.marginsMm.top
  await page.click('.ProseMirror p:nth-child(1)')
  await page.keyboard.press('ControlOrMeta+z')
  await settle()
  assert.equal((await value()).layout.marginsMm.top, before, 'one undo returns the margin to where the drag started')
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await settle()
  assert.equal((await value()).layout.marginsMm.top, after)
  await page.keyboard.press('ControlOrMeta+z')
  await settle()
})

await check('Load JSON: editing the textarea and pressing the button replaces the document; invalid JSON is reported', async () => {
  const doc = makeDoc(['loaded from the textarea'])
  await page.fill('#json', JSON.stringify(doc))
  await page.click('#load')
  await settle()
  assert.match(json(await value()), /loaded from the textarea/)
  await page.fill('#json', '{broken')
  await page.click('#load')
  assert.match(await page.textContent('#status'), /Not valid JSON/)
  assert.match(json(await value()), /loaded from the textarea/)
})

await check('the view / edit switch makes the page read only and back, and disables the editing controls', async () => {
  await page.click(btn('View (read only)'))
  assert.equal(await page.getAttribute('#editor', 'mode'), 'view')
  assert.equal(await page.getAttribute('.ProseMirror', 'contenteditable'), 'false')
  assert.equal(await page.isDisabled(btn('Bold')), true)
  await page.click(btn('Edit'))
  assert.equal(await page.getAttribute('.ProseMirror', 'contenteditable'), 'true')
  assert.equal(await page.isDisabled(btn('Bold')), false)
})

await check('the ruler (attribute `ruler`) is rendered above the paper', async () => {
  assert.ok(await page.evaluate(() => document.querySelector('#editor .ddt-ruler') !== null))
})

await check('the toolbar and ruler stay visible while the pages scroll', async () => {
  await page.evaluate(() => window.scrollTo(0, 600))
  await settle()
  const top = await page.evaluate(() => Math.round(document.querySelector('#editor .ddt-element-chrome').getBoundingClientRect().top))
  assert.ok(top <= 1 && top >= -1, `chrome top=${top}`)
  await page.evaluate(() => window.scrollTo(0, 0))
})

await check('the demo shows the shortcuts of the visitor\'s system: a Mac gets the Cmd key, Windows and Linux get Ctrl', async () => {
  const seen = {}
  for (const [name, platform] of [['mac', 'MacIntel'], ['windows', 'Win32'], ['linux', 'Linux x86_64']]) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
    await context.addInitScript(`Object.defineProperty(Navigator.prototype, 'platform', { get: () => ${JSON.stringify(platform)}, configurable: true })`)
    const other = await context.newPage()
    await other.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }))
    await other.goto(url)
    await other.waitForFunction(() => document.getElementById('editor')?.editor)
    seen[name] = await other.evaluate(() => ({
      note: document.getElementById('os-note').textContent,
      rows: Object.fromEntries([...document.querySelectorAll('#keys tr[data-shortcut]')].map((r) => [r.dataset.shortcut, r.querySelector('kbd').textContent])),
      rowCount: document.querySelectorAll('#keys tr[data-shortcut]').length,
      listCount: DocsDesignerTemplate.DEFAULT_SHORTCUTS.length,
      tooltip: document.querySelector('button[aria-label="Bold"]').title,
      table: document.querySelector('#editor table')?.textContent ?? '',
    }))
    await context.close()
  }
  assert.match(seen.mac.note, /^Your system: Mac\./)
  assert.equal(seen.mac.rows.bold, '\u2318B')
  assert.equal(seen.mac.rows.redo, '\u21e7\u2318Z')
  assert.equal(seen.mac.rows.heading1, '\u2325\u23181')
  assert.equal(seen.mac.tooltip, 'Bold \u00b7 \u2318B')
  assert.match(seen.mac.table, /\u2325\u23181 to 6/)
  for (const name of ['windows', 'linux']) {
    assert.match(seen[name].note, /^Your system: Windows or Linux\./)
    assert.equal(seen[name].rows.bold, 'Ctrl+B')
    assert.equal(seen[name].rows.redo, 'Ctrl+Y')
    assert.equal(seen[name].rows.heading1, 'Ctrl+Alt+1')
    assert.equal(seen[name].tooltip, 'Bold \u00b7 Ctrl+B')
    assert.match(seen[name].table, /Ctrl\+Alt\+1 to 6/)
  }
  for (const name of Object.keys(seen)) assert.equal(seen[name].rowCount, seen[name].listCount, `${name}: one table row per shortcut`)
})

await check('the demo ruler has the three indent markers, and they follow a paragraph that has an indent', async () => {
  await page.evaluate(() => {
    const el = document.getElementById('editor')
    el.value = { ...el.getValue(), content: { type: 'doc', content: [{ type: 'paragraph', attrs: { indentLeftMm: 12.7 }, content: [{ type: 'text', text: 'Indented paragraph' }] }] } }
  })
  await settle()
  await page.click('.ProseMirror p')
  await settle()
  const margin = await page.evaluate(() => { const r = document.querySelector('#editor .ddt-ruler--horizontal [data-edge="left"]').getBoundingClientRect(); return r.left + r.width / 2 })
  const left = await page.evaluate(() => { const r = document.querySelector('#editor .ddt-ruler--horizontal [data-marker="left"]').getBoundingClientRect(); return r.left + r.width / 2 })
  assert.ok(Math.abs(left - margin - 12.7 * (96 / 25.4)) < 3, `left indent marker stands about 12.7 mm from the margin (${left - margin} px)`)
})

await check('resting the pointer on a ruler marker in the demo shows its name', async () => {
  const marker = page.locator('#editor .ddt-ruler--horizontal [data-marker="firstLine"]')
  await marker.hover()
  await marker.locator('.ddt-ruler__hint').waitFor({ state: 'visible' })
  assert.equal(await marker.locator('.ddt-ruler__hint').textContent(), 'First line indent')
})

await check('keyboard way out: Escape then Tab leaves the editor of the demo; a plain Tab inserts a tab', async () => {
  await page.evaluate(() => document.getElementById('editor').editor.tiptap.commands.focus('end'))
  await waitForFocus(page)
  await settle()
  const before = await page.evaluate(() => JSON.stringify(document.getElementById('editor').getValue()).split('tabStop').length)
  await page.keyboard.press('Tab')
  const inserted = await page.evaluate(() => JSON.stringify(document.getElementById('editor').getValue()).split('tabStop').length)
  assert.equal(inserted, before + 1, 'Tab inserted a tab stop')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Tab')
  const after = await page.evaluate(() => JSON.stringify(document.getElementById('editor').getValue()).split('tabStop').length)
  assert.equal(after, inserted, 'Escape then Tab inserted nothing')
  assert.equal(await page.evaluate(() => document.getElementById('editor').contains(document.activeElement) && document.activeElement.classList.contains('ProseMirror')), false, 'focus left the editor page')
  assert.ok(await page.isVisible('aside li:has-text("Escape and then Tab")'))
  await page.evaluate(() => document.getElementById('editor').editor.tiptap.commands.undo())
})

await check('page size button: another paper and landscape change the sheet and the JSON; the top ruler follows sideways scrolling', async () => {
  const sheet = () => page.evaluate(() => {
    const left = (s) => Math.round(document.querySelector(s).getBoundingClientRect().left)
    return {
      width: Math.round(document.querySelector('#editor .ddt-paper').getBoundingClientRect().width),
      paper: left('#editor .ddt-paper'),
      ruler: left('#editor .ddt-ruler--horizontal'),
      layout: document.getElementById('editor').getLayout(),
      boxed: JSON.parse(document.getElementById('json').value).layout,
    }
  })
  await pick('Page size', 'A3 (297')
  await pick('Page size', 'Landscape')
  await settle()
  const wide = await sheet()
  assert.equal(wide.layout.size, 'A3')
  assert.equal(wide.layout.orientation, 'landscape')
  assert.deepEqual(wide.boxed, wide.layout)
  assert.equal(wide.width, 1587)
  await page.evaluate(() => (document.querySelector('#editor .ddt-root').scrollLeft = 200))
  await settle()
  const moved = await sheet()
  assert.equal(moved.paper, wide.paper - 200)
  assert.ok(Math.abs(moved.paper - moved.ruler) <= 1, `paper ${moved.paper} ruler ${moved.ruler}`)
  await pick('Page size', 'Portrait')
  await pick('Page size', 'A4 (210')
  await settle()
  assert.equal((await sheet()).width, 794)
  assert.ok(await page.isVisible('aside li:has-text("two arrows")'))
})

await check('the JSON box is written when typing pauses, and is up to date before it is loaded', async () => {
  const boxed = () => page.evaluate(() => JSON.parse(document.getElementById('json').value))
  await page.evaluate(() => document.getElementById('editor').focus())
  await page.keyboard.type('pausing')
  await page.waitForTimeout(700)
  assert.deepEqual(await boxed(), await value())
  // pressed before the pause is over: the box catches up first, so what was just typed is not lost
  await page.keyboard.type('quick')
  await page.click('#load')
  await settle()
  assert.match(json(await value()), /quick/)
  assert.deepEqual(await boxed(), await value())
})

await check('no console / page errors', async () => {
  assert.deepEqual(errors, [])
})

await browser.close()
server.close()
rmSync(vendor, { recursive: true, force: true })
if (state.failures) {
  console.log(`\n${state.failures} failing`)
  process.exit(1)
}
console.log('\nelement demo browser checks passed')
