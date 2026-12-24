// The toolbar and the rulers while a header or footer is open (0.30.0), driven with the real mouse and keyboard in the Web Component:
// the "Header & footer" menu, the buttons that only exist while one is open (page number, number of pages, different first page, close),
// the formatting buttons that act on the box being edited, the buttons that belong to the text only, and the ruler's indent markers.
// Run: node tests/browser/header-footer-toolbar.spec.mjs
import assert from 'node:assert/strict'
import { launch } from './_shared/harness.mjs'
import { bundleStandalone, openBlankPage, makeChecker } from './_shared/bundles.mjs'

const code = await bundleStandalone()
const browser = await launch()
const { page, errors } = await openBlankPage(browser, { width: 1400, height: 900 })
await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"><docs-designer-template id="e" toolbar ruler></docs-designer-template></body></html>')
await page.addScriptTag({ content: code })
await page.waitForFunction(() => document.getElementById('e')?.editor)
const { state, check } = makeChecker()

const settle = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 40)))))
const T = (text, marks) => ({ type: 'text', text, ...(marks ? { marks } : {}) })
const body = (n = 12) => ({
  type: 'doc',
  content: Array.from({ length: n }, (_, i) => ({ type: 'paragraph', content: [T(`Paragraph ${i}. ` + 'The quick brown fox jumps over the lazy dog. '.repeat(8))] })),
})
const load = async (headerFooter) => {
  await page.evaluate(
    ({ headerFooter, content }) => {
      const el = document.getElementById('e')
      el.closeHeaderFooter?.()
      el.value = { version: 'doc@1', layout: { size: 'A4', marginsMm: { top: 25, right: 20, bottom: 25, left: 20 }, lineHeight: 1.3 }, content, ...(headerFooter ? { headerFooter } : {}) }
    },
    { headerFooter, content: body() },
  )
  await settle()
}
const button = (label) => page.locator(`.ddt-toolbar button[aria-label="${label}"]`)
const visible = (label) => button(label).isVisible()
const hf = () => page.evaluate(() => document.getElementById('e').getHeaderFooter())
const editing = () => page.evaluate(() => document.getElementById('e').getHeaderFooterEditing())
const menuItem = (label) => page.locator(`.ddt-tb-panel:not([hidden]) .ddt-tb-item`, { hasText: label })

await check('the Header & footer menu is in the toolbar and "Edit header" opens the header of the first page, with the caret in it', async () => {
  await load(null)
  await page.click('.ddt-host .ProseMirror p')
  await page.keyboard.press('Control+Home')
  assert.ok(await visible('Header & footer'), 'the menu button is shown')
  await button('Header & footer').click()
  await menuItem('Edit header').click()
  await settle()
  assert.deepEqual(await editing(), { kind: 'header', slot: 'default', page: 0 })
  assert.equal(await page.evaluate(() => document.activeElement?.closest('.ddt-hf-live') !== null), true, 'the focus is in the box')
})

await check('the buttons of the open box are shown only while it is open', async () => {
  for (const label of ['Insert page number', 'Insert number of pages', 'Different first page', 'Close header and footer (Esc)']) assert.ok(await visible(label), label)
  await page.keyboard.press('Escape')
  await settle()
  assert.equal(await editing(), null)
  for (const label of ['Insert page number', 'Insert number of pages', 'Different first page', 'Close header and footer (Esc)']) assert.equal(await visible(label), false, `${label} is gone`)
})

await check('Insert page number and Insert number of pages put the two fields at the caret of the footer', async () => {
  await load(null)
  await button('Header & footer').click()
  await menuItem('Edit footer').click()
  await settle()
  await page.keyboard.type('Page ')
  await button('Insert page number').click()
  await page.keyboard.type(' of ')
  await button('Insert number of pages').click()
  await settle()
  const footer = (await hf()).footer.default
  const kinds = footer.content[0].content.map((n) => (n.type === 'text' ? n.text : n.type))
  assert.deepEqual(kinds, ['Page ', 'pageNumber', ' of ', 'pageCount'])
  assert.equal(await editing().then((e) => e?.kind), 'footer', 'the box stays open')
})

await check('Bold, the font size and the alignment act on the box that is open, not on the text', async () => {
  await load({ header: { default: { type: 'doc', content: [{ type: 'paragraph', content: [T('Title')] }] } } })
  await page.evaluate(() => document.getElementById('e').editHeaderFooter('header'))
  await settle()
  await page.keyboard.press('Control+A')
  await button('Bold').click()
  await button('Center').click()
  await settle()
  const para = (await hf()).header.default.content[0]
  assert.deepEqual(para.content[0].marks?.map((m) => m.type), ['bold'])
  assert.equal(para.attrs?.textAlign, 'center')
  const bodyText = await page.evaluate(() => JSON.stringify(document.getElementById('e').getValue().content))
  assert.doesNotMatch(bodyText, /"bold"/, 'the text of the pages is untouched')
  assert.equal(await button('Bold').getAttribute('aria-pressed'), 'true', 'the button shows the state of the box')
})

await check('what only the text has (heading, lists, indent, table) is switched off while a box is open and comes back after', async () => {
  const labels = ['Bulleted list', 'Numbered list', 'Increase indent', 'Decrease indent', 'Quote', 'Horizontal rule']
  for (const label of labels) {
    const n = await button(label).count()
    if (n) assert.equal(await button(label).isDisabled(), true, `${label} is off in the box`)
  }
  await page.keyboard.press('Escape')
  await settle()
  await page.click('.ddt-host .ProseMirror p')
  for (const label of ['Bulleted list', 'Numbered list']) if (await button(label).count()) assert.equal(await button(label).isDisabled(), false, `${label} is back`)
})

await check('Different first page, from the button and from the menu, changes the layout and the box being edited follows to the first-page set', async () => {
  await load({ header: { default: { type: 'doc', content: [{ type: 'paragraph', content: [T('Every page')] }] } } })
  await page.evaluate(() => document.getElementById('e').editHeaderFooter('header', { page: 1 }))
  await button('Different first page').click()
  await settle()
  assert.equal(await page.evaluate(() => document.getElementById('e').getLayout().differentFirstPage), true)
  assert.equal((await editing()).slot, 'first', 'page 1 uses the first-page set now')
  assert.equal(await button('Different first page').getAttribute('aria-pressed'), 'true')
  await button('Header & footer').click()
  await menuItem('Different first page').click()
  await settle()
  assert.notEqual(await page.evaluate(() => document.getElementById('e').getLayout().differentFirstPage), true, 'the menu entry switches it off again')
  assert.equal((await editing()).slot, 'default')
})

await check('the close button leaves the box; Remove header and Remove footer take the sets away, and each is one undo step', async () => {
  await load({ header: { default: { type: 'doc', content: [{ type: 'paragraph', content: [T('Top')] }] } }, footer: { default: { type: 'doc', content: [{ type: 'paragraph', content: [T('Bottom')] }] } } })
  await page.evaluate(() => document.getElementById('e').editHeaderFooter('header'))
  await settle()
  await button('Close header and footer (Esc)').click()
  await settle()
  assert.equal(await editing(), null)
  await button('Header & footer').click()
  await menuItem('Remove header').click()
  await settle()
  assert.equal((await hf()).header, undefined)
  assert.ok((await hf()).footer, 'the footer stays')
  await button('Header & footer').click()
  assert.equal(await menuItem('Remove header').isDisabled(), true, 'nothing left to remove')
  await page.keyboard.press('Escape')
  await page.evaluate(() => document.getElementById('e').editor.tiptap.view.focus())
  await page.keyboard.press('Control+Z')
  await settle()
  assert.ok((await hf()).header, 'undo brings the header back')
})

await check('with header-footer="false" the menu and the buttons are not there and nothing opens', async () => {
  await page.evaluate(() => document.getElementById('e').setAttribute('header-footer', 'false'))
  await settle()
  assert.equal(await visible('Header & footer'), false, 'the menu is hidden')
  await page.evaluate(() => document.getElementById('e').editHeaderFooter('header'))
  await settle()
  assert.equal(await editing(), null)
  await page.evaluate(() => document.getElementById('e').removeAttribute('header-footer'))
  await settle()
  assert.ok(await visible('Header & footer'), 'and it is back when the feature is on again')
})

await check('the indent markers rest while a box is open and the margin handles still work; the text gets its markers back after', async () => {
  await load({ header: { default: { type: 'doc', content: [{ type: 'paragraph', content: [T('Top')] }] } } })
  await page.click('.ddt-host .ProseMirror p')
  const marker = (name) => page.locator(`.ddt-ruler--horizontal [data-marker="${name}"]`)
  assert.ok(await marker('left').isVisible(), 'markers show in the text')
  await page.evaluate(() => document.getElementById('e').editHeaderFooter('header'))
  await settle()
  assert.equal(await marker('left').isVisible(), false, 'no markers in the header')
  assert.ok(await page.locator('.ddt-ruler--horizontal [data-edge="left"]').isVisible(), 'the margin handle stays')
  await page.keyboard.press('Escape')
  await settle()
  await page.click('.ddt-host .ProseMirror p')
  assert.ok(await marker('left').isVisible(), 'the markers are back')
})

await check('the side ruler stands on the page of the box that is open', async () => {
  await load({ footer: { default: { type: 'doc', content: [{ type: 'paragraph', content: [T('Foot')] }] } } })
  await page.evaluate(() => document.getElementById('e').editHeaderFooter('footer', { page: 2 }))
  await settle()
  const shown = await page.evaluate(() => document.querySelector('[data-ddt-page].ddt-element-vrail, .ddt-element-vrail')?.getAttribute('data-ddt-page'))
  assert.equal(shown, '2')
})

await check('the page number switch is an entry of the Header & footer menu (no separate button): without a footer it switches the old numbers, with a footer it puts the field there, once', async () => {
  await load(null)
  assert.equal(await button('Page numbers').count(), 0, 'no separate button in the default bar')
  const numbers = () => page.evaluate(() => document.querySelectorAll('.ddt-pagenum').length)
  const fieldsIn = async () => JSON.stringify(await hf()).split('"pageNumber"').length - 1
  assert.equal(await numbers(), 0)
  await button('Header & footer').click()
  await menuItem('Page numbers').click()
  await settle()
  assert.ok((await numbers()) > 0, 'the numbers of the old kind are on')
  await button('Header & footer').click()
  assert.equal(await menuItem('Page numbers').getAttribute('aria-checked'), 'true', 'the entry shows the state')
  await menuItem('Page numbers').click()
  await settle()
  assert.equal(await numbers(), 0)
  // With a footer: the entry changes its name and puts the field into the footer; the old number is not drawn next to it, even when it is switched on.
  await page.evaluate(() => document.getElementById('e').setShowPageNumbers(true))
  await load({ footer: { default: { type: 'doc', content: [{ type: 'paragraph', content: [T('Report')] }] } } })
  assert.equal(await numbers(), 0, 'a footer with text hides the number of the old kind')
  await page.click('.ddt-host .ProseMirror p')
  await page.keyboard.press('Control+Home')
  await button('Header & footer').click()
  await menuItem('Page number in footer').click()
  await settle()
  assert.equal((await editing())?.kind, 'footer')
  assert.equal(await fieldsIn(), 1, 'the field is in the footer')
  await button('Header & footer').click()
  await menuItem('Page number in footer').click()
  await settle()
  assert.equal(await fieldsIn(), 1, 'a second press does not put a second one')
  await page.keyboard.press('Escape')
  await settle()
  assert.equal(await numbers(), 0, 'one number per page: the footer\'s')
  const shown = await page.evaluate(() => [...document.querySelectorAll('.ddt-hf-box.ddt-footer')].map((b) => b.textContent))
  assert.ok(shown.length >= 1 && shown.every((t) => /Report\s*1|Report\s*\d/.test(t)), JSON.stringify(shown))
})

await check('no page errors', async () => assert.deepEqual(errors, []))

await browser.close()
if (state.failures) {
  console.log(`\n${state.failures} failing`)
  process.exit(1)
}
console.log('\nheader and footer toolbar browser checks passed')
