// The React adapter in a real browser (React 19, StrictMode). Run: node tests/browser/react.spec.mjs
// A tiny app is bundled with esbuild; 'docs-designer-template/react' is aliased to src/react.
import assert from 'node:assert/strict'
import { launch, makeDoc } from './_shared/harness.mjs'
import { bundleReactApp, openBlankPage, makeChecker } from './_shared/bundles.mjs'

const appSource = `
import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { DocsDesigner } from 'docs-designer-template/react'

const log = { change: 0, pages: [], layout: 0, renders: 0, ready: 0 }
window.__log = log
let root

function App({ initial }) {
  const [value, setValue] = useState(initial)
  const [editable, setEditable] = useState(true)
  const [ruler, setRuler] = useState(false)
  const [rulerParts, setRulerParts] = useState('both')
  log.renders++
  window.__setValue = setValue
  window.__setEditable = setEditable
  window.__setRuler = setRuler
  window.__setRulerParts = setRulerParts
  return (
    <div>
      <DocsDesigner
        ref={(h) => { window.__handle = h }}
        className="designer"
        style={{ minHeight: 300 }}
        value={value}
        editable={editable}
        ruler={ruler}
        rulerParts={rulerParts}
        onChange={(v) => { log.change++; setValue(v) }}
        onPagesChange={(n) => log.pages.push(n)}
        onLayoutChange={() => log.layout++}
        onReady={() => log.ready++}
      />
    </div>
  )
}

window.__mount = (initial) => {
  root = createRoot(document.getElementById('app'))
  root.render(<StrictMode><App initial={initial} /></StrictMode>)
}
window.__unmount = () => { root.unmount(); root = null }
`

const browser = await launch()
const { page, errors } = await openBlankPage(browser)
await page.addScriptTag({ content: await bundleReactApp(appSource) })
const { state, check } = makeChecker()
const settle = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 40)))))
const text = () => page.evaluate(() => document.querySelector('.ProseMirror').innerText.replace(/\n+/g, '\n').trim())

const initial = makeDoc(['0123456789'])
await page.evaluate((d) => window.__mount(d), initial)
await settle()

await check('mounts under StrictMode: one editor, one print style, className/style applied', async () => {
  const info = await page.evaluate(() => ({
    editors: document.querySelectorAll('.ProseMirror').length,
    roots: document.querySelectorAll('.ddt-root').length,
    print: document.querySelectorAll('style[data-ddt-print]').length,
    cls: document.querySelector('.designer') !== null,
    minH: document.querySelector('.designer').style.minHeight,
    ready: window.__log.ready,
    handle: typeof window.__handle?.getValue,
  }))
  assert.deepEqual(info, { editors: 1, roots: 1, print: 1, cls: true, minH: '300px', ready: info.ready, handle: 'function' })
  assert.ok(info.ready >= 1)
  assert.equal(await text(), '0123456789')
})

await check('typing fires onChange and the ref handle returns the same value', async () => {
  await page.evaluate(() => window.__handle.focus())
  await settle()
  await page.keyboard.press('Control+End')
  await page.keyboard.type('XY', { delay: 10 })
  await settle()
  const out = await page.evaluate(() => ({ change: window.__log.change, value: window.__handle.getValue() }))
  assert.ok(out.change >= 2)
  assert.match(JSON.stringify(out.value.content), /0123456789XY/)
})

await check('controlled value: typing in the MIDDLE keeps the caret (no jump to start/end)', async () => {
  await page.evaluate((d) => window.__setValue(d), makeDoc(['0123456789']))
  await settle()
  // put the caret after "01234" using the real selection, then type through the controlled echo
  await page.evaluate(() => {
    const p = document.querySelector('.ProseMirror p')
    const range = document.createRange()
    range.setStart(p.firstChild, 5)
    range.collapse(true)
    const sel = window.getSelection()
    sel.removeAllRanges()
    sel.addRange(range)
    document.querySelector('.ProseMirror').focus()
  })
  const renders0 = await page.evaluate(() => window.__log.renders)
  await page.keyboard.type('abc', { delay: 30 })
  await settle()
  assert.equal(await text(), '01234abc56789')
  const caret = await page.evaluate(() => window.getSelection().anchorOffset)
  assert.equal(caret, 8, 'caret must stay right after the typed text')
  const renders1 = await page.evaluate(() => window.__log.renders)
  assert.ok(renders1 > renders0, 'the parent really re-rendered with the echoed value')
})

await check('controlled value: a different value from outside replaces the content', async () => {
  await page.evaluate((d) => window.__setValue(d), makeDoc(['replaced from the parent']))
  await settle()
  assert.equal(await text(), 'replaced from the parent')
})

await check('editable prop toggles contenteditable', async () => {
  await page.evaluate(() => window.__setEditable(false))
  await settle()
  assert.equal(await page.evaluate(() => document.querySelector('.ProseMirror').getAttribute('contenteditable')), 'false')
  await page.evaluate(() => window.__setEditable(true))
  await settle()
  assert.equal(await page.evaluate(() => document.querySelector('.ProseMirror').getAttribute('contenteditable')), 'true')
})

await check('onPagesChange reports the page count', async () => {
  const long = makeDoc(Array.from({ length: 60 }, (_, i) => `\u0e22\u0e48\u0e2d\u0e2b\u0e19\u0e49\u0e32\u0e17\u0e35\u0e48 ${i} ` + '\u0e02\u0e49\u0e2d\u0e04\u0e27\u0e32\u0e21\u0e17\u0e14\u0e2a\u0e2d\u0e1a\u0e01\u0e32\u0e23\u0e41\u0e1a\u0e48\u0e07\u0e2b\u0e19\u0e49\u0e32 '.repeat(12)))
  await page.evaluate((d) => window.__setValue(d), long)
  await settle()
  await page.evaluate(() => window.__handle.editor.layoutNow())
  await settle()
  const out = await page.evaluate(() => ({ pages: window.__log.pages, count: window.__handle.getPageCount() }))
  assert.ok(out.count >= 3)
  assert.equal(out.pages.at(-1), out.count)
})

await check('ruler prop: top ruler as wide as the page, side ruler as tall as a page, rulerParts and view mode switch them', async () => {
  const measure = () =>
    page.evaluate(() => {
      const top = document.querySelector('.ddt-ruler--horizontal')
      const rail = document.querySelector('.ddt-paper > .ddt-element-vrail .ddt-ruler--vertical')
      const paper = document.querySelector('.ddt-paper')
      return {
        top: top ? Math.round(top.getBoundingClientRect().width) : null,
        side: rail ? Math.round(rail.getBoundingClientRect().height) : null,
        paperWidth: paper ? Math.round(paper.getBoundingClientRect().width) : null,
      }
    })
  assert.deepEqual(await measure(), { top: null, side: null, paperWidth: (await measure()).paperWidth })
  await page.evaluate(() => window.__setRuler(true))
  await settle()
  const both = await measure()
  assert.ok(Math.abs(both.top - both.paperWidth) <= 2, `top ruler ${both.top} vs paper ${both.paperWidth}`)
  assert.ok(Math.abs(both.side - 1123) <= 2, `side ruler ${both.side}`)
  await page.evaluate(() => window.__setRulerParts('top'))
  await settle()
  assert.equal((await measure()).side, null)
  assert.notEqual((await measure()).top, null)
  await page.evaluate(() => window.__setRulerParts('side'))
  await settle()
  assert.equal((await measure()).top, null)
  assert.notEqual((await measure()).side, null)
  await page.evaluate(() => window.__setRulerParts('both'))
  await page.evaluate(() => window.__setEditable(false))
  await settle()
  assert.deepEqual(await page.evaluate(() => document.querySelectorAll('.ddt-ruler, .ddt-element-vrail').length), 0)
  await page.evaluate(() => window.__setEditable(true))
  await settle()
  const before = await page.evaluate(() => window.__handle.getLayout().marginsMm.top)
  await page.focus('.ddt-element-vrail [aria-label="Top margin"]')
  await page.keyboard.press('ArrowDown')
  await settle()
  assert.ok((await page.evaluate(() => window.__handle.getLayout().marginsMm.top)) > before)
  await page.evaluate(() => window.__setRuler(false))
  await settle()
  assert.equal(await page.evaluate(() => document.querySelectorAll('.ddt-ruler, .ddt-element-vrail').length), 0)
})

await check('unmount removes the editor DOM and the <style data-ddt-print> from <head>', async () => {
  await page.evaluate(() => window.__unmount())
  await settle()
  const info = await page.evaluate(() => ({
    pm: document.querySelectorAll('.ProseMirror').length,
    root: document.querySelectorAll('.ddt-root').length,
    print: document.querySelectorAll('style[data-ddt-print]').length,
    app: document.getElementById('app').innerHTML,
  }))
  assert.deepEqual(info, { pm: 0, root: 0, print: 0, app: '' })
})

await check('mount again after unmount works (no leftovers)', async () => {
  await page.evaluate((d) => window.__mount(d), makeDoc(['again']))
  await settle()
  assert.equal(await text(), 'again')
  assert.equal(await page.evaluate(() => document.querySelectorAll('style[data-ddt-print]').length), 1)
  await page.evaluate(() => window.__unmount())
  await settle()
  assert.equal(await page.evaluate(() => document.querySelectorAll('style[data-ddt-print]').length), 0)
})

await check('no console / page errors', async () => {
  assert.deepEqual(errors, [])
})

await browser.close()
if (state.failures) {
  console.log(`\n${state.failures} failing`)
  process.exit(1)
}
console.log('\nreact browser checks passed')
