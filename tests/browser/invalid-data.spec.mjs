// Data the editor cannot use as it is, on every way in, in a real browser. Run: node tests/browser/invalid-data.spec.mjs
import assert from 'node:assert/strict'
import { launch } from './_shared/harness.mjs'
import { bundleStandalone, openBlankPage, makeChecker } from './_shared/bundles.mjs'

const browser = await launch()
const { page, errors } = await openBlankPage(browser)
const warnings = []
page.on('console', (m) => {
  if (m.type() === 'warning') warnings.push(m.text())
})
await page.addScriptTag({ content: await bundleStandalone() })
const { state, check } = makeChecker()

const text = (t) => ({ type: 'text', text: t })
const p = (t) => ({ type: 'paragraph', content: [text(t)] })
const wrap = (...content) => ({ content: { type: 'doc', content } })
const KEEP = wrap(p('KEEP'))
const CASES = {
  'paragraph inside a paragraph': { value: wrap(p('first'), { type: 'paragraph', content: [p('inner')] }), texts: ['first', 'inner'], code: 'repaired' },
  'text outside a paragraph': { value: wrap(p('first'), text('loose')), texts: ['first', 'loose'], code: 'repaired' },
  'list item outside a list': { value: wrap(p('first'), { type: 'listItem', content: [p('item')] }), texts: ['first', 'item'], code: 'repaired' },
  'node without a type': { value: wrap(p('first'), { content: [] }), texts: ['first'], code: 'repaired' },
  'layout out of range': { value: { ...wrap(p('first')), layout: { size: 'B9', marginsMm: { top: -5 }, lineHeight: 99 } }, texts: ['first'], code: 'repaired' },
  'a string': { value: 'oops', texts: [], code: 'rejected' },
  'content that is a string': { value: { version: 'doc@1', content: 'oops' }, texts: [], code: 'rejected' },
}
const WAYS = ['property before it is in the page', 'attribute before it is in the page', 'property', 'attribute']

/** Loads `value` the given way into a new element and returns what came out. */
const load = (value, way) =>
  page.evaluate(
    async ({ value, way, KEEP }) => {
      const app = document.getElementById('app')
      app.textContent = ''
      const el = document.createElement('docs-designer-template')
      el.setAttribute('toolbar', '')
      el.setAttribute('ruler', '')
      const reports = []
      el.addEventListener('invaliddata', (e) => reports.push(e.detail))
      let threw = ''
      const before = way.includes('before')
      if (!before) {
        app.append(el)
        el.value = KEEP
      }
      try {
        if (way.startsWith('property')) el.value = value
        else el.setAttribute('value', JSON.stringify(value))
      } catch (e) {
        threw = e.name
      }
      if (before) app.append(el)
      await new Promise((r) => setTimeout(r, 40))
      let valid = true
      try {
        el.editor.tiptap.state.doc.check()
      } catch {
        valid = false
      }
      window.el = el
      return { threw, valid, reports, saved: JSON.stringify(el.getValue()) }
    },
    { value, way, KEEP },
  )

for (const [name, { value, texts, code }] of Object.entries(CASES)) {
  await check(`${name}: every way in gives a valid editor, one report, and loses no text`, async () => {
    for (const way of WAYS) {
      errors.length = 0
      warnings.length = 0
      const result = await load(value, way)
      const at = `${way}: ${JSON.stringify(result.reports)}`
      assert.ok(result.valid, `${at} (the editor document is invalid)`)
      assert.equal(result.reports.length, 1, `${at} (reports)`)
      assert.equal(result.reports[0].code, code, at)
      for (const t of texts) assert.ok(result.saved.includes(`"${t}"`), `${way}: "${t}" is gone from ${result.saved}`)
      // A value with no document in it: the current one stays; the property says so by throwing, an attribute cannot.
      const keeps = code === 'rejected' && !way.includes('before')
      if (keeps) assert.ok(result.saved.includes('KEEP'), `${way}: the document was replaced`)
      assert.equal(result.threw, keeps && way === 'property' ? 'InvalidDataError' : '', `${way}: threw`)
      assert.equal(warnings.filter((w) => w.includes('invalid data')).length, 1, `${way}: console warnings`)
      assert.deepEqual(errors, [], `${way}: page errors`)
    }
  })
}

await check('a document with a locked block can still be edited, and the block is saved as it came', async () => {
  errors.length = 0
  await load(CASES['list item outside a list'].value, 'property before it is in the page')
  await page.click('.ProseMirror > p:first-child')
  await page.keyboard.press('End')
  await page.keyboard.type(' edited')
  await page.keyboard.press('Enter')
  await page.keyboard.type('more')
  const saved = await page.evaluate(() => window.el.getValue().content.content)
  assert.ok(JSON.stringify(saved).includes('first edited'), JSON.stringify(saved))
  assert.deepEqual(saved.find((n) => n.type === 'listItem'), { type: 'listItem', content: [p('item')] })
  assert.deepEqual(errors, [])
})

await check('the margin fields and the ruler never cause a report', async () => {
  await load(KEEP, 'property before it is in the page')
  await page.evaluate(() => {
    window.reports = []
    window.el.addEventListener('invaliddata', (e) => window.reports.push(e.detail))
  })
  await page.click('.ddt-toolbar button[aria-label="Page margins"]')
  await page.getByRole('menuitemradio', { name: 'Custom' }).click()
  const field = page.locator('.ddt-tb-panel:not([hidden]) .ddt-tb-field input').first()
  await field.fill('999')
  await field.fill('1')
  await page.keyboard.press('Escape')
  for (const handle of await page.locator('.ddt-element-ruler [role="slider"]').all()) {
    await handle.focus()
    await page.keyboard.press('Home')
    await page.keyboard.press('End')
  }
  assert.equal(await page.evaluate(() => window.el.getLayout().marginsMm.top >= 5), true)
  assert.ok((await page.locator('.ddt-element-ruler [role="slider"]').count()) > 0, 'no ruler handle was tried')
  assert.deepEqual(await page.evaluate(() => window.reports), [])
})

await browser.close()
if (state.failures) process.exit(1)
console.log('\ninvalid data browser checks passed')
