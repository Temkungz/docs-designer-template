// Opening a header or footer without pointing at it (the menu, `editHeaderFooter()`) brings it into view, clear of the sticky toolbar (0.33.6),
// while a double click on one that is on screen leaves the page where it is. Driven in the Web Component and in the React component.
// Run: node tests/browser/header-footer-reveal.spec.mjs
import assert from 'node:assert/strict'
import { launch } from './_shared/harness.mjs'
import { bundleReactApp, bundleStandalone, openBlankPage, makeChecker } from './_shared/bundles.mjs'

const code = await bundleStandalone()
const browser = await launch()
const { page, errors } = await openBlankPage(browser, { width: 1200, height: 700 })
await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"><docs-designer-template id="e" toolbar ruler></docs-designer-template></body></html>')
await page.addScriptTag({ content: code })
await page.waitForFunction(() => document.getElementById('e')?.editor)
const { state, check } = makeChecker()

const settle = (target = page) => target.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))))
const P = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })
const sample = () => ({
  version: 'doc@1',
  layout: { size: 'A4', marginsMm: { top: 25, right: 20, bottom: 25, left: 20 }, lineHeight: 1.3 },
  content: { type: 'doc', content: Array.from({ length: 40 }, (_, i) => P(`Paragraph ${i}. ` + 'The quick brown fox jumps over the lazy dog. '.repeat(8))) },
  headerFooter: { header: { default: { type: 'doc', content: [P('Header text')] } }, footer: { default: { type: 'doc', content: [P('Footer text')] } } },
})
const load = async () => {
  await page.evaluate((doc) => {
    const el = document.getElementById('e')
    el.closeHeaderFooter()
    el.value = doc
    window.scrollTo(0, 0)
  }, sample())
  await settle()
  await page.evaluate(() => window.scrollTo(0, 0))
}
const scrollY = () => page.evaluate(() => Math.round(window.scrollY))
const scrollTo = async (y) => {
  await page.evaluate((y) => window.scrollTo(0, y), y)
  await settle()
}
const choose = async (label) => {
  await page.locator('.ddt-toolbar button[aria-label="Header & footer"]').click()
  await page.locator('.ddt-tb-panel:not([hidden]) .ddt-tb-item', { hasText: label }).click()
  await settle()
}

/** What a reader sees of the open box of `kind`: its top and its bottom line are inside the window and nothing (the sticky toolbar) lies over them. */
const seen = (kind, target = page) =>
  target.evaluate((kind) => {
    const box = document.querySelector(`.ddt-hf-live[data-ddt-hf-live="${kind}"]`)
    if (!box) return 'the box is not open'
    const r = box.getBoundingClientRect()
    const x = Math.min(Math.max(r.left + r.width / 2, 2), document.documentElement.clientWidth - 2)
    for (const y of [r.top + 3, r.bottom - 3]) {
      if (y < 0 || y > window.innerHeight) return `outside the window (y ${Math.round(y)} of ${window.innerHeight})`
      const hit = document.elementFromPoint(x, y)
      if (!hit || !box.contains(hit)) return `covered at y ${Math.round(y)} by .${hit?.className}`
    }
    return 'seen'
  }, kind)
const focused = () => page.evaluate(() => document.activeElement?.closest('.ddt-hf-live')?.getAttribute('data-ddt-hf-live') ?? null)

await check('"Edit header" from the menu, scrolled down on page 1, brings the header into view below the toolbar, and what is typed is seen', async () => {
  await load()
  await page.click('.ddt-host .ProseMirror p')
  await scrollTo(600)
  await choose('Edit header')
  assert.equal(await focused(), 'header')
  assert.equal(await seen('header'), 'seen')
  await page.keyboard.type(' typed')
  await settle()
  assert.equal(await seen('header'), 'seen', 'after typing')
})

await check('"Edit footer" from the menu brings the footer into view, and what is typed is seen', async () => {
  await load()
  await page.click('.ddt-host .ProseMirror p')
  await choose('Edit footer')
  assert.equal(await focused(), 'footer')
  assert.equal(await seen('footer'), 'seen')
  await page.keyboard.type(' typed')
  await settle()
  assert.equal(await seen('footer'), 'seen', 'after typing')
})

await check('with the pair open, the other entry of the menu brings its side into view', async () => {
  await load()
  await page.click('.ddt-host .ProseMirror p')
  await choose('Edit header')
  await choose('Edit footer')
  assert.equal(await seen('footer'), 'seen')
  await choose('Edit header')
  assert.equal(await seen('header'), 'seen')
})

await check('editHeaderFooter() with a page brings that page into view', async () => {
  await load()
  await page.evaluate(() => document.getElementById('e').editHeaderFooter('header', { page: 3 }))
  await settle()
  assert.equal(await seen('header'), 'seen')
})

await check('a double click on a header that is on screen does not move the page', async () => {
  await load()
  await scrollTo(60)
  const before = await scrollY()
  const box = await page.locator('.ddt-hf-box[data-ddt-hf="header"][data-ddt-page="1"]').boundingBox()
  await page.mouse.dblclick(box.x + 20, box.y + box.height / 2)
  await settle()
  assert.equal(await focused(), 'header')
  assert.equal(await scrollY(), before)
})

for (const [name, width, height] of [
  ['a phone held upright', 430, 750],
  ['a phone held sideways', 844, 390],
]) {
  await check(`${name} (${width} x ${height}, the toolbar in several rows): both entries bring their side into view`, async () => {
    await page.setViewportSize({ width, height })
    await load()
    await page.click('.ddt-host .ProseMirror p')
    await scrollTo(600)
    await choose('Edit header')
    assert.equal(await seen('header'), 'seen')
    await choose('Edit footer')
    assert.equal(await seen('footer'), 'seen')
    await page.setViewportSize({ width: 1200, height: 700 })
  })
}

// A phone with little height: the toolbar (several rows of finger-sized buttons) and the ruler reach past the middle of the window.
const shortScreen = async ({ width, height }, scroller = '') => {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: !scroller, isMobile: !scroller })
  const target = await context.newPage()
  await target.setContent(
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0"><docs-designer-template id="e" toolbar ruler style="${scroller}"></docs-designer-template></body></html>`,
  )
  await target.addScriptTag({ content: code })
  await target.waitForFunction(() => document.getElementById('e')?.editor)
  await target.evaluate((doc) => (document.getElementById('e').value = doc), sample())
  await settle(target)
  return { context, target }
}
/** Both entries of the menu, scrolled down and back at the top: the box of the side is seen, and still is after typing. */
const bothSeen = async (target) => {
  await target.locator('.ddt-host .ProseMirror p').first().click()
  for (const [label, kind] of [
    ['Edit header', 'header'],
    ['Edit footer', 'footer'],
    ['Edit header', 'header'],
  ]) {
    await target.locator('.ddt-toolbar button[aria-label="Header & footer"]').click()
    await target.locator('.ddt-tb-panel:not([hidden]) .ddt-tb-item', { hasText: label }).click()
    await settle(target)
    assert.equal(await seen(kind, target), 'seen', label)
    await target.keyboard.type('x')
    await settle(target)
    assert.equal(await seen(kind, target), 'seen', `${label}, after typing`)
  }
}

for (const [width, height] of [
  [375, 553],
  [360, 640],
  [320, 568],
  [667, 325],
  [568, 320],
]) {
  await check(`a short touch screen (${width} x ${height}): the box is not left under the toolbar`, async () => {
    const { context, target } = await shortScreen({ width, height })
    await target.evaluate(() => window.scrollTo(0, 600))
    await bothSeen(target)
    await context.close()
  })
}

await check('the element as a small scroll box of its own (420 x 400 px): the box is not left under the toolbar', async () => {
  const { context, target } = await shortScreen({ width: 1200, height: 700 }, 'display:block;width:420px;height:400px;overflow:auto')
  await target.evaluate(() => (document.getElementById('e').scrollTop = 600))
  await bothSeen(target)
  await context.close()
})

await check('the React component does the same (a ref call, with a toolbar of the page that stays on screen)', async () => {
  const react = await openBlankPage(browser, { width: 1200, height: 700 })
  await react.page.addScriptTag({
    content: await bundleReactApp(`
      import { createElement, createRef } from 'react'
      import { createRoot } from 'react-dom/client'
      import { DocsDesigner } from 'docs-designer-template/react'
      window.ref = createRef()
      createRoot(document.getElementById('app')).render(createElement(DocsDesigner, { ref: window.ref, value: ${JSON.stringify(sample())} }))
    `),
  })
  await react.page.waitForFunction(() => window.ref?.current?.editor)
  await settle(react.page)
  await react.page.evaluate(() => window.scrollTo(0, 600))
  await react.page.evaluate(() => window.ref.current.editHeaderFooter('header', { page: 1 }))
  await settle(react.page)
  assert.equal(await seen('header', react.page), 'seen')
  assert.deepEqual(react.errors, [])
  await react.page.close()
})

await check('no errors in the page', () => assert.deepEqual(errors, []))
await browser.close()
process.exit(state.failures ? 1 : 0)
