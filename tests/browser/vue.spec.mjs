// The Vue adapter in a real browser (Vue 3). Run: node tests/browser/vue.spec.mjs
// A tiny app is bundled with esbuild; 'docs-designer-template/vue' is aliased to src/vue.
import assert from 'node:assert/strict'
import { launch, makeDoc } from './_shared/harness.mjs'
import { bundleVueApp, openBlankPage, makeChecker } from './_shared/bundles.mjs'

const appSource = `
import { createApp, createSSRApp, h, nextTick, reactive, ref } from 'vue'
import { DocsDesigner } from 'docs-designer-template/vue'

const log = { change: 0, pages: [], modes: [], ready: 0, warnings: [] }
window.__log = log
let app

const build = (create, initial, extra) => {
  const state = reactive({ value: initial, editable: true, ruler: false, rulerParts: 'both', toolbar: false, ...extra })
  const handle = ref(null)
  window.__state = state
  window.__handle = () => handle.value
  const instance = create({
    render: () => h(DocsDesigner, {
      ...state,
      ref: handle,
      class: 'designer',
      style: { minHeight: '300px' },
      onChange: () => log.change++,
      'onUpdate:value': (value) => (state.value = value),
      onPagesChange: (n) => log.pages.push(n),
      onModeChange: (mode) => log.modes.push(mode),
      onReady: () => log.ready++,
    }),
  })
  instance.config.warnHandler = (message) => log.warnings.push(message)
  return instance
}

window.__mount = (initial, extra) => {
  app = build(createApp, initial, extra)
  app.mount('#app')
}
// The server renders only the empty box, so this is what a Nuxt page holds before the client takes over.
window.__hydrate = (initial) => {
  document.getElementById('app').innerHTML = '<div class="designer" style="min-height:300px;" data-ddt-vue=""></div>'
  app = build(createSSRApp, initial)
  app.mount('#app')
}
window.__unmount = () => { app.unmount(); app = null }
window.__tick = () => nextTick()
`

const browser = await launch()
const { page, errors } = await openBlankPage(browser)
await page.addScriptTag({ content: await bundleVueApp(appSource) })
const { state, check } = makeChecker()
const settle = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 40)))))
const text = () => page.evaluate(() => document.querySelector('.ProseMirror').innerText.replace(/\n+/g, '\n').trim())
const set = async (patch) => {
  await page.evaluate((p) => Object.assign(window.__state, p), patch)
  await settle()
}

await page.evaluate((d) => window.__mount(d), makeDoc(['0123456789']))
await settle()

await check('mounts: one editor, one print style, class and style on the box, ready once', async () => {
  const info = await page.evaluate(() => ({
    editors: document.querySelectorAll('.ProseMirror').length,
    print: document.querySelectorAll('style[data-ddt-print]').length,
    minH: document.querySelector('.designer').style.minHeight,
    ready: window.__log.ready,
  }))
  assert.deepEqual(info, { editors: 1, print: 1, minH: '300px', ready: 1 })
  assert.equal(await text(), '0123456789')
})

await check('v-model:value: typing in the MIDDLE emits change and keeps the caret', async () => {
  await page.evaluate(() => window.__handle().focus())
  await settle()
  await page.evaluate(() => {
    const p = document.querySelector('.ProseMirror p')
    const range = document.createRange()
    range.setStart(p.firstChild, 5)
    range.collapse(true)
    const sel = window.getSelection()
    sel.removeAllRanges()
    sel.addRange(range)
  })
  await settle()
  await page.keyboard.type('abc', { delay: 30 })
  await settle()
  assert.equal(await text(), '01234abc56789')
  assert.equal(await page.evaluate(() => window.getSelection().anchorOffset), 8)
  const out = await page.evaluate(() => ({ change: window.__log.change, value: window.__state.value }))
  assert.equal(out.change, 3)
  assert.match(JSON.stringify(out.value.content), /01234abc56789/)
})

await check('a different value from outside replaces the content; editable toggles contenteditable', async () => {
  await set({ value: makeDoc(['replaced from the parent']) })
  assert.equal(await text(), 'replaced from the parent')
  await set({ editable: false })
  assert.equal(await page.evaluate(() => document.querySelector('.ProseMirror').getAttribute('contenteditable')), 'false')
  await set({ editable: true })
  assert.equal(await page.evaluate(() => document.querySelector('.ProseMirror').getAttribute('contenteditable')), 'true')
})

await check('pagesChange reports the page count', async () => {
  const long = makeDoc(Array.from({ length: 60 }, (_, i) => `paragraph ${i} ` + 'words that wrap over several lines '.repeat(12)))
  await set({ value: long })
  await page.evaluate(() => window.__handle().editor.layoutNow())
  await settle()
  const out = await page.evaluate(() => ({ pages: window.__log.pages, count: window.__handle().getPageCount() }))
  assert.ok(out.count >= 3)
  assert.equal(out.pages.at(-1), out.count)
})

await check('ruler and rulerParts', async () => {
  const count = () => page.evaluate(() => [document.querySelectorAll('.ddt-ruler--horizontal').length, document.querySelectorAll('.ddt-element-vrail .ddt-ruler--vertical').length])
  assert.deepEqual(await count(), [0, 0])
  await set({ ruler: true })
  assert.deepEqual(await count(), [1, 1])
  await set({ rulerParts: 'top' })
  assert.deepEqual(await count(), [1, 0])
  await set({ ruler: false, rulerParts: 'both' })
  assert.deepEqual(await count(), [0, 0])
})

await check('toolbar: a typed paper width is not reported as a document change; the view switch emits modeChange', async () => {
  await set({ value: makeDoc(['short']), toolbar: true })
  const before = await page.evaluate(() => window.__log.change)
  await page.click('button[aria-label="Page size"]')
  await page.getByText('Custom\u2026').last().click()
  const width = page.locator('.ddt-tb-field input').first()
  await width.fill('180')
  await width.press('Enter')
  await settle()
  const out = await page.evaluate(() => ({ change: window.__log.change, size: window.__handle().getLayout().size, value: window.__state.value }))
  assert.equal(out.size, 'custom')
  assert.equal(out.change, before, 'the native change of the number field must not reach the component')
  assert.ok(out.value && out.value.content, 'the model keeps a document')
  await page.click('button[aria-label="View (read only)"]')
  await settle()
  assert.deepEqual(await page.evaluate(() => window.__log.modes), ['view'])
})

await check('unmount removes the editor and its print styles', async () => {
  await page.evaluate(() => window.__unmount())
  await settle()
  const info = await page.evaluate(() => ({
    pm: document.querySelectorAll('.ProseMirror').length,
    print: document.querySelectorAll('style[data-ddt-print]').length,
    app: document.getElementById('app').innerHTML,
  }))
  assert.deepEqual(info, { pm: 0, print: 0, app: '' })
})

await check('takes over server rendered markup without a hydration warning', async () => {
  await page.evaluate((d) => window.__hydrate(d), makeDoc(['hydrated']))
  await settle()
  assert.equal(await text(), 'hydrated')
  assert.deepEqual(await page.evaluate(() => window.__log.warnings), [])
  await page.evaluate(() => window.__unmount())
})

await check('no console / page errors', async () => {
  assert.deepEqual(errors, [])
})

await browser.close()
if (state.failures) {
  console.log(`\n${state.failures} failing`)
  process.exit(1)
}
console.log('\nvue browser checks passed')
