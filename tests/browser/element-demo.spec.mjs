// Drives demo/html/index.html (the plain-HTML demo) like a user. Run: node tests/browser/element-demo.spec.mjs
// The page is served by demo/html/serve.mjs; the bundle it loads is built on the fly from src/standalone.ts.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { launch, root, makeDoc } from './_shared/harness.mjs'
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

await check('starts with the sample document, the JSON box mirrors getValue(), the page counter shows 1', async () => {
  const boxed = await page.evaluate(() => JSON.parse(document.getElementById('json').value))
  assert.deepEqual(boxed, await value())
  assert.equal(await page.textContent('#pages'), 'Pages: 1')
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
  await page.keyboard.press('Shift+Control+ArrowLeft')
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
