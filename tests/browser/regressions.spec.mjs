// Regressions found by the M5 review that need a real browser. Run: node tests/browser/regressions.spec.mjs
import assert from 'node:assert/strict'
import { launch, makeDoc, thaiParagraph, pageInvariant } from './_shared/harness.mjs'
import { bundleStandalone, openBlankPage } from './_shared/bundles.mjs'

const browser = await launch()
const { page, errors } = await openBlankPage(browser)
await page.addScriptTag({ content: await bundleStandalone() })
await page.evaluate(() => {
  window.DDT = window.DocsDesignerTemplate
})
let failures = 0
const check = async (name, fn) => {
  try {
    await fn()
    console.log('  ok  -', name)
  } catch (e) {
    failures++
    console.log('  FAIL-', name, '\n      ', e.message)
  }
}
const settle = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))))

await check('an editor created while display:none paginates by itself once it becomes visible', async () => {
  const doc = makeDoc(Array.from({ length: 80 }, (_, i) => thaiParagraph(i, 40)))
  await page.evaluate((doc) => {
    const app = document.getElementById('app')
    app.style.display = 'none'
    window.ed = DDT.createDocumentEditor({ element: app, value: doc })
  }, doc)
  await settle()
  assert.equal(await page.evaluate(() => window.ed.getPageCount()), 1, 'hidden: nothing to measure yet')
  await page.evaluate(() => {
    document.getElementById('app').style.display = ''
  })
  await settle()
  const pages = await page.evaluate(() => window.ed.getPageCount())
  assert.ok(pages > 3, `expected several pages after showing, got ${pages}`)
  const inv = await page.evaluate(pageInvariant)
  assert.deepEqual([inv.bad, inv.overflow], [[], 0], JSON.stringify(inv).slice(0, 300))
  await page.evaluate(() => window.ed.destroy())
})

await check('setValue is not undoable in the real browser either (Ctrl+Z keeps the loaded text)', async () => {
  await page.evaluate(() => {
    window.ed = DDT.createDocumentEditor({ element: document.getElementById('app') })
    window.ed.setValue({
      version: 'doc@1',
      layout: { size: 'A4', marginsMm: { top: 20, right: 20, bottom: 20, left: 20 }, lineHeight: 1.3 },
      content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'loaded text' }] }] },
    })
    window.ed.focus()
  })
  await page.keyboard.press('Control+z')
  await settle()
  assert.match(JSON.stringify(await page.evaluate(() => window.ed.getValue())), /loaded text/)
  await page.evaluate(() => window.ed.destroy())
})

await check('<docs-designer-template ruler> written BEFORE the script still shows the ruler (standalone)', async () => {
  const shown = await page.evaluate(async () => {
    const el = document.createElement('docs-designer-template')
    el.setAttribute('ruler', '')
    document.body.append(el)
    // registerRuler runs "late": simulate by clearing and registering again
    DDT.registerRuler(null)
    el.ruler = false
    el.ruler = true
    await new Promise((r) => setTimeout(r, 50))
    const before = el.querySelector('.ddt-ruler') !== null
    DDT.registerRuler(DDT.createRuler)
    await new Promise((r) => setTimeout(r, 50))
    const after = el.querySelector('.ddt-ruler') !== null
    el.remove()
    return { before, after }
  })
  assert.deepEqual(shown, { before: false, after: true })
})

await check('no page errors', async () => {
  assert.deepEqual(errors, [])
})

await browser.close()
if (failures) {
  console.log(`\n${failures} failing`)
  process.exit(1)
}
console.log('\nregressions browser checks passed')
