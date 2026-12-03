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

await check('bold / italic / underline buttons mark the selected text', async () => {
  await page.click('.ProseMirror p')
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' marks')
  await page.keyboard.press('Shift+Control+ArrowLeft')
  for (const cmd of ['bold', 'italic', 'underline']) await page.click(`[data-cmd="${cmd}"]`)
  await settle()
  const v = json(await value())
  for (const mark of ['bold', 'italic', 'underline']) assert.match(v, new RegExp(`"type":"${mark}"`))
  assert.equal(await page.getAttribute('[data-cmd="bold"]', 'aria-pressed'), 'true')
})

await check('align buttons exist and center the paragraph (when the extension is present)', async () => {
  const visible = await page.isVisible('[data-align="center"]')
  if (!visible) return console.log('  (setTextAlign not available: buttons hidden, skipped)')
  await page.click('[data-align="center"]')
  await settle()
  assert.match(json(await value()), /"textAlign":"center"/)
})

await check('lists, table, undo and redo', async () => {
  await page.click('[data-cmd="bulletList"]')
  assert.match(json(await value()), /bulletList/)
  await page.click('#undo')
  assert.doesNotMatch(json(await value()), /bulletList/)
  await page.click('#redo')
  assert.match(json(await value()), /bulletList/)
  await page.click('[data-cmd="orderedList"]')
  await page.click('#insert-table')
  const v = json(await value())
  assert.equal((v.match(/"type":"tableRow"/g) ?? []).length, 3)
  assert.equal((v.match(/"type":"tableCell"|"type":"tableHeader"/g) ?? []).length, 9)
})

await check('margin presets and line spacing change the layout and refresh the JSON box', async () => {
  await page.selectOption('#margins', 'narrow')
  await page.selectOption('#spacing', '1.5')
  await settle()
  const layout = (await value()).layout
  assert.equal(layout.marginsMm.left, 12.7)
  assert.equal(layout.lineHeight, 1.5)
  const boxed = await page.evaluate(() => JSON.parse(document.getElementById('json').value))
  assert.equal(boxed.layout.marginsMm.left, 12.7)
  await page.selectOption('#margins', 'wide')
  assert.equal((await value()).layout.marginsMm.left, 50.8)
})

await check('the page counter follows a long document', async () => {
  const long = makeDoc(Array.from({ length: 70 }, (_, i) => `\u0e22\u0e48\u0e2d\u0e2b\u0e19\u0e49\u0e32\u0e17\u0e35\u0e48 ${i} ` + '\u0e02\u0e49\u0e2d\u0e04\u0e27\u0e32\u0e21\u0e17\u0e14\u0e2a\u0e2d\u0e1a\u0e01\u0e32\u0e23\u0e41\u0e1a\u0e48\u0e07\u0e2b\u0e19\u0e49\u0e32 '.repeat(12)))
  await page.evaluate((d) => (document.getElementById('editor').value = d), long)
  await page.evaluate(() => document.getElementById('editor').editor.layoutNow())
  await settle()
  const n = Number((await page.textContent('#pages')).replace(/\D/g, ''))
  assert.ok(n >= 3, `pages=${n}`)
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

await check('mode toggle switches to view (not editable) and back', async () => {
  await page.click('#toggle-mode')
  assert.equal(await page.getAttribute('#editor', 'mode'), 'view')
  assert.equal(await page.getAttribute('.ProseMirror', 'contenteditable'), 'false')
  assert.equal(await page.textContent('#toggle-mode'), 'Mode: view')
  await page.click('#toggle-mode')
  assert.equal(await page.getAttribute('.ProseMirror', 'contenteditable'), 'true')
})

await check('the ruler (attribute `ruler`) is rendered above the paper', async () => {
  assert.ok(await page.evaluate(() => document.querySelector('#editor .ddt-ruler') !== null))
})

await check('no console / page errors', async () => {
  assert.deepEqual(errors, [])
})

await page.screenshot({ path: join(root, 'tests/browser/__screens__/element-demo-html.png') })
await browser.close()
server.close()
rmSync(vendor, { recursive: true, force: true })
if (state.failures) {
  console.log(`\n${state.failures} failing`)
  process.exit(1)
}
console.log('\nelement demo browser checks passed')
