// <docs-designer-template> in a real browser. Run: node tests/browser/element.spec.mjs
// The page loads the standalone bundle (same entry as dist/standalone/docs-designer-template.global.js) with a <script>.
import assert from 'node:assert/strict'
import { launch, makeDoc } from './_shared/harness.mjs'
import { bundleStandalone, openBlankPage, makeChecker } from './_shared/bundles.mjs'

const browser = await launch()
const { page, errors } = await openBlankPage(browser)
await page.addScriptTag({ content: await bundleStandalone() })
const { state, check } = makeChecker()

const settle = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 40)))))
const textOf = (v) => JSON.stringify(v.content)
const docA = makeDoc(['alpha text'])
const docB = makeDoc(['bravo text'])

await check('the standalone bundle registers the element and exposes window.DocsDesignerTemplate', async () => {
  const info = await page.evaluate(() => ({
    defined: Boolean(window.customElements.get('docs-designer-template')),
    api: Object.keys(window.DocsDesignerTemplate).includes('createDocumentEditor'),
    again: window.DocsDesignerTemplate.defineDocsDesignerTemplate() === window.customElements.get('docs-designer-template'),
  }))
  assert.deepEqual(info, { defined: true, api: true, again: true })
})

await check('value as a JS property (set before and after connecting)', async () => {
  const out = await page.evaluate(async (doc) => {
    const el = document.createElement('docs-designer-template')
    el.value = doc // before connected: queued
    document.getElementById('app').append(el)
    const afterConnect = el.getValue()
    el.value = { ...doc, content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'second' }] }] } }
    const result = { afterConnect, afterSet: el.getValue(), hasShadow: el.shadowRoot !== null, hasPm: Boolean(el.querySelector('.ProseMirror')) }
    el.remove()
    return result
  }, docA)
  assert.match(textOf(out.afterConnect), /alpha text/)
  assert.match(textOf(out.afterSet), /second/)
  assert.equal(out.hasShadow, false)
  assert.equal(out.hasPm, true)
})

await check('value as a JSON string attribute (markup and setAttribute)', async () => {
  const out = await page.evaluate(async (doc) => {
    const app = document.getElementById('app')
    app.innerHTML = `<docs-designer-template id="fromMarkup" value='${JSON.stringify(doc).replace(/'/g, '&#39;')}'></docs-designer-template>`
    const first = document.getElementById('fromMarkup').getValue()
    document.getElementById('fromMarkup').setAttribute('value', JSON.stringify({ ...doc, content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'changed by attribute' }] }] } }))
    const second = document.getElementById('fromMarkup').getValue()
    app.innerHTML = ''
    return { first, second }
  }, docA)
  assert.match(textOf(out.first), /alpha text/)
  assert.match(textOf(out.second), /changed by attribute/)
})

// Shared element for the next checks.
await page.evaluate((doc) => {
  const app = document.getElementById('app')
  app.innerHTML = ''
  const el = document.createElement('docs-designer-template')
  el.id = 'e1'
  el.value = doc
  window.events = { change: [], layoutchange: [], pageschange: [], ready: 0 }
  el.addEventListener('change', (e) => window.events.change.push({ detail: e.detail, bubbles: e.bubbles, composed: e.composed, equalsGetValue: JSON.stringify(e.detail) === JSON.stringify(el.getValue()) }))
  el.addEventListener('layoutchange', (e) => window.events.layoutchange.push(e.detail))
  el.addEventListener('pageschange', (e) => window.events.pageschange.push(e.detail))
  el.addEventListener('ready', () => window.events.ready++)
  app.append(el)
}, docA)
await settle()

await check('ready and pageschange fire after connect', async () => {
  const ev = await page.evaluate(() => window.events)
  assert.equal(ev.ready, 1)
  assert.ok(ev.pageschange.length >= 1 && ev.pageschange[0] === 1, JSON.stringify(ev.pageschange))
})

await check('typing with the keyboard fires change, detail equals getValue()', async () => {
  await page.evaluate(() => document.getElementById('e1').focus())
  await settle() // Tiptap focuses on the next animation frame
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' typed-by-keyboard', { delay: 5 })
  await settle()
  const out = await page.evaluate(() => ({ events: window.events.change, value: document.getElementById('e1').getValue() }))
  assert.ok(out.events.length >= 1)
  assert.ok(out.events.every((e) => e.bubbles && e.composed))
  assert.equal(out.events.at(-1).equalsGetValue, true)
  assert.deepEqual(out.events.at(-1).detail, out.value)
  assert.match(textOf(out.value), /alpha text typed-by-keyboard/)
})

await check('the change event bubbles to a listener on document', async () => {
  const n = await page.evaluate(async () => {
    let seen = 0
    const handler = () => seen++
    document.addEventListener('change', handler)
    document.getElementById('e1').editor.tiptap.commands.insertContent('!')
    document.removeEventListener('change', handler)
    return seen
  })
  assert.ok(n >= 1)
})

await check('mode="view" makes it non-editable; "edit" restores', async () => {
  await page.evaluate(() => (document.getElementById('e1').mode = 'view'))
  const info = await page.evaluate(() => {
    const el = document.getElementById('e1')
    return { attr: el.getAttribute('mode'), editable: el.querySelector('.ProseMirror').getAttribute('contenteditable'), prop: el.editable }
  })
  assert.deepEqual(info, { attr: 'view', editable: 'false', prop: false })
  const v1 = JSON.stringify(await page.evaluate(() => document.getElementById('e1').getValue()))
  await page.click('.ProseMirror', { position: { x: 120, y: 40 } })
  await page.keyboard.type('SHOULD-NOT-APPEAR')
  const v2 = JSON.stringify(await page.evaluate(() => document.getElementById('e1').getValue()))
  assert.equal(v2, v1)
  await page.evaluate(() => document.getElementById('e1').setAttribute('mode', 'edit'))
  const back = await page.evaluate(() => document.getElementById('e1').querySelector('.ProseMirror').getAttribute('contenteditable'))
  assert.equal(back, 'true')
})

await check('setLayout fires layoutchange and changes the page layout', async () => {
  const out = await page.evaluate(() => {
    const el = document.getElementById('e1')
    el.setLayout({ marginsMm: { left: 30 }, lineHeight: 1.5 })
    return { events: window.events.layoutchange.length, layout: el.getLayout(), prop: el.layout.lineHeight }
  })
  assert.equal(out.events, 1)
  assert.equal(out.layout.marginsMm.left, 30)
  assert.equal(out.layout.marginsMm.top, 20)
  assert.equal(out.prop, 1.5)
})

await check('disconnect destroys the editor, reconnect recreates it with the same content', async () => {
  const out = await page.evaluate(() => {
    const el = document.getElementById('e1')
    const before = el.getValue()
    const printStyles = () => document.querySelectorAll('style[data-ddt-print]').length
    const withEditor = printStyles()
    el.remove()
    const detached = { editor: el.editor, pm: el.querySelector('.ProseMirror'), styles: printStyles(), value: el.value }
    document.getElementById('app').append(el)
    return { before, withEditor, detached, after: el.getValue(), editorBack: el.editor !== null, layout: el.getLayout() }
  })
  assert.equal(out.withEditor, 1)
  assert.equal(out.detached.editor, null)
  assert.equal(out.detached.pm, null)
  assert.equal(out.detached.styles, 0)
  assert.deepEqual(out.after.content, out.before.content)
  assert.equal(out.after.layout.marginsMm.left, 30)
  assert.equal(out.editorBack, true)
})

await check('two elements on one page do not interfere', async () => {
  const out = await page.evaluate(async (docB) => {
    const app = document.getElementById('app')
    const a = document.getElementById('e1')
    const b = document.createElement('docs-designer-template')
    b.id = 'e2'
    b.value = docB
    b.setAttribute('show-page-numbers', 'false')
    app.append(b)
    a.setAttribute('show-page-numbers', '')
    const beforeA = JSON.stringify(a.getValue())
    b.editor.tiptap.chain().focus('end').insertContent(' only-in-b').run()
    b.setLayout({ marginsMm: { top: 40 } })
    return {
      aUnchanged: JSON.stringify(a.getValue()) === beforeA,
      aTop: a.getLayout().marginsMm.top,
      bTop: b.getLayout().marginsMm.top,
      bText: JSON.stringify(b.getValue().content),
      aNums: a.querySelectorAll('.ddt-pagenum').length,
      bNums: b.querySelectorAll('.ddt-pagenum').length,
      printStyles: document.querySelectorAll('style[data-ddt-print]').length,
      ids: [...document.querySelectorAll('[data-ddt-id]')].map((n) => n.getAttribute('data-ddt-id')),
    }
  }, docB)
  assert.equal(out.aUnchanged, true)
  assert.equal(out.aTop, 20)
  assert.equal(out.bTop, 40)
  assert.match(out.bText, /bravo text only-in-b/)
  assert.ok(out.aNums > 0 && out.bNums === 0)
  assert.equal(out.printStyles, 2)
  assert.equal(new Set(out.ids).size, 2)
  await page.evaluate(() => document.getElementById('e2').remove())
})

await check('a long document reports several pages through pageschange / getPageCount', async () => {
  const long = makeDoc(Array.from({ length: 80 }, (_, i) => `\u0e22\u0e48\u0e2d\u0e2b\u0e19\u0e49\u0e32\u0e17\u0e35\u0e48 ${i} ` + '\u0e02\u0e49\u0e2d\u0e04\u0e27\u0e32\u0e21\u0e17\u0e14\u0e2a\u0e2d\u0e1a\u0e01\u0e32\u0e23\u0e41\u0e1a\u0e48\u0e07\u0e2b\u0e19\u0e49\u0e32 '.repeat(12)))
  const out = await page.evaluate(async (long) => {
    const el = document.getElementById('e1')
    const seen = []
    el.addEventListener('pageschange', (e) => seen.push(e.detail))
    el.value = long
    el.editor.layoutNow()
    return { seen, count: el.getPageCount() }
  }, long)
  assert.ok(out.count >= 3, `pages=${out.count}`)
  assert.ok(out.seen.includes(out.count))
})

await check('the `ruler` attribute shows the ruler (standalone build wires it); mode=view hides it', async () => {
  const out = await page.evaluate(async () => {
    const el = document.createElement('docs-designer-template')
    document.getElementById('app').append(el)
    el.setAttribute('ruler', '')
    const host = el.querySelector('.ddt-element-ruler')
    const shown = getComputedStyle(host).display !== 'none' && host.children.length > 0
    el.mode = 'view'
    const hidden = getComputedStyle(host).display === 'none'
    el.remove()
    return { shown, hidden }
  })
  assert.deepEqual(out, { shown: true, hidden: true })
})

await check('the element is display:block and lays out under the page width', async () => {
  const d = await page.evaluate(() => getComputedStyle(document.getElementById('e1')).display)
  assert.equal(d, 'block')
})

await check('no console / page errors', async () => {
  assert.deepEqual(errors, [])
})

await browser.close()
if (state.failures) {
  console.log(`\n${state.failures} failing`)
  process.exit(1)
}
console.log('\nelement browser checks passed')
