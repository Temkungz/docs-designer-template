// The React adapter in a real browser (React 19, StrictMode). Run: node tests/browser/react.spec.mjs
// A tiny app is bundled with esbuild; 'docs-designer-template/react' is aliased to src/react.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { browserName, chromiumPath, launch, makeDoc } from './_shared/harness.mjs'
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

await check('paper wider than the window: the top ruler follows sideways scrolling and the side ruler is not cut off', async () => {
  await page.evaluate(() => {
    window.__setRuler(true)
    window.__setRulerParts('both')
    window.__setEditable(true)
  })
  await settle()
  await page.setViewportSize({ width: 700, height: 900 })
  await page.evaluate(() => window.__handle.setLayout({ size: 'A3', orientation: 'landscape' }))
  await settle()
  const read = () => page.evaluate(() => {
    const left = (s) => Math.round(document.querySelector(s).getBoundingClientRect().left)
    return {
      paper: left('.ddt-paper'),
      ruler: left('.ddt-ruler--horizontal'),
      rail: left('.ddt-element-vrail'),
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      layout: window.__handle.getLayout(),
    }
  })
  const start = await read()
  assert.equal(start.layout.size, 'A3')
  assert.ok(Math.abs(start.paper - start.ruler) <= 1, `start: paper ${start.paper} ruler ${start.ruler}`)
  assert.ok(start.rail >= 0, `side ruler at ${start.rail}`)
  assert.equal(start.sideways, 0, 'the host page must not scroll sideways')
  await page.evaluate(() => (document.querySelector('.ddt-root').scrollLeft = 300))
  await settle()
  const moved = await read()
  assert.equal(moved.paper, start.paper - 300)
  assert.ok(Math.abs(moved.paper - moved.ruler) <= 1, `scrolled: paper ${moved.paper} ruler ${moved.ruler}`)
  // A change of size keeps the controlled value in step without rendering over and over.
  const before = await page.evaluate(() => window.__log.renders)
  await page.evaluate(() => window.__handle.setLayout({ size: 'custom', widthMm: 120, heightMm: 150 }))
  await settle()
  await page.evaluate(() => window.__handle.setLayout({ size: 'A4', orientation: 'portrait' }))
  await settle()
  await settle()
  const after = await read()
  assert.equal(after.layout.widthMm, undefined)
  assert.ok(Math.abs(after.paper - after.ruler) <= 1, `after A4: paper ${after.paper} ruler ${after.ruler}`)
  assert.ok((await page.evaluate(() => window.__log.renders)) - before < 8, 'rendering must settle')
  await page.setViewportSize({ width: 1100, height: 900 })
})

// Headless Chromium hides scrollbars, so this check has its own browser that shows them. They take room on Windows and Linux. macOS
// may draw overlay ones that take none (system setting, pointing device), so there the box gets a styled scrollbar, which takes room.
await check('a component box that scrolls itself: its scrollbar does not push the pages out from under the top ruler', async () => {
  if (browserName !== 'chromium') return console.log(`   (needs Chromium, running ${browserName}: not checked)`)
  const withBars = await chromium.launch({ executablePath: chromiumPath(), args: ['--no-sandbox'], ignoreDefaultArgs: ['--hide-scrollbars'] })
  try {
    const { page } = await openBlankPage(withBars)
    if (process.platform === 'darwin') await page.addStyleTag({ content: '.designer::-webkit-scrollbar { width: 15px; height: 15px }' })
    await page.addScriptTag({ content: await bundleReactApp(appSource) })
    await page.evaluate((d) => window.__mount(d), initial)
    const settled = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 40)))))
    await settled()
    await page.evaluate(() => {
      window.__setRuler(true)
      Object.assign(document.querySelector('.designer').style, { height: '400px', overflow: 'auto' })
    })
    const read = () => page.evaluate(() => {
      const box = document.querySelector('.designer')
      const left = (s) => document.querySelector(s).getBoundingClientRect().left
      return { bar: box.offsetWidth - box.clientWidth, off: left('.ddt-ruler--horizontal') - left('.ddt-paper') }
    })
    for (const parts of ['both', 'top']) {
      await page.evaluate((p) => window.__setRulerParts(p), parts)
      await settled()
      const s = await read()
      assert.ok(s.bar > 0, 'no scrollbar to test with')
      assert.ok(Math.abs(s.off) <= 1, `${parts}: ruler is ${s.off}px from the paper, scrollbar ${s.bar}px`)
    }
    // The scrollbar goes away again: so does the room kept for it.
    await page.evaluate(() => Object.assign(document.querySelector('.designer').style, { height: '', overflow: '' }))
    await settled()
    const free = await read()
    assert.equal(free.bar, 0)
    assert.ok(Math.abs(free.off) <= 1, `without scrollbar: ${free.off}px`)
    const widths = await page.evaluate(() => [document.querySelector('[data-ddt-react-ruler-area]').offsetWidth, document.querySelector('.designer').offsetWidth])
    assert.equal(widths[0], widths[1], 'no room is left free once the scrollbar is gone')
    // A box of its own width that also scrolls: the scrollbar and the width both count.
    await page.evaluate(() => Object.assign(document.querySelector('.designer').style, { height: '400px', overflow: 'auto', maxWidth: '900px', margin: '0 auto' }))
    await settled()
    const both = await read()
    assert.ok(both.bar > 0 && Math.abs(both.off) <= 1, `centred and scrolling: ruler is ${both.off}px from the paper, scrollbar ${both.bar}px`)
  } finally {
    await withBars.close()
  }
})

await check('the top ruler stays over the pages whatever style the component box gets (width, max-width, padding, margin, border, place)', async () => {
  await page.evaluate(() => {
    window.__setRuler(true)
    window.__setEditable(true)
    const style = document.createElement('style')
    style.textContent = '.moved-right{margin-left:70px;width:850px}'
    document.head.appendChild(style)
  })
  const cases = [
    ['no style', {}],
    ['width', { width: '800px' }],
    ['max-width, centred', { maxWidth: '800px', margin: '0 auto' }],
    ['padding left', { paddingLeft: '80px' }],
    ['padding right', { paddingRight: '120px' }],
    ['margin left', { marginLeft: '60px' }],
    ['padding and border', { padding: '20px', border: '10px solid #ccc' }],
    ['border-box width with padding', { width: '900px', boxSizing: 'border-box', paddingLeft: '100px' }],
    ['narrower than the paper', { maxWidth: '600px' }],
    ['centred by a flex column', { width: '900px' }, { display: 'flex', flexDirection: 'column', alignItems: 'center' }],
    ['at the end of a flex column', { width: '850px' }, { display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }],
    ['right-to-left page, paper wider than its room', { width: '800px' }, { direction: 'rtl' }],
    // Only the place changes, not a size.
    ['moved without a new size', { width: '850px', marginLeft: '0px' }],
    ['moved without a new size, second step', { width: '850px', marginLeft: '90px' }],
  ]
  const offset = () => page.evaluate(() => {
    const left = (s) => document.querySelector(s).getBoundingClientRect().left
    return left('.ddt-ruler--horizontal') - left('.ddt-paper')
  })
  const apply = (box, wrap) => page.evaluate(([box, wrap]) => {
    const designer = document.querySelector('.designer')
    designer.setAttribute('style', 'min-height: 300px')
    designer.parentElement.removeAttribute('style')
    Object.assign(designer.style, box)
    Object.assign(designer.parentElement.style, wrap)
  }, [box, wrap])
  const expectOver = async (name) => {
    await settle()
    const off = await offset()
    assert.ok(Math.abs(off) <= 1, `${name}: ruler is ${off}px from the paper`)
  }
  for (const parts of ['both', 'top']) {
    await page.evaluate((p) => window.__setRulerParts(p), parts)
    for (const [name, box, wrap = {}] of cases) {
      await apply(box, wrap)
      await expectOver(`${parts}, ${name}`)
      if (await page.evaluate(() => {
        const pages = document.querySelector('.ddt-root')
        if (pages.scrollWidth <= pages.clientWidth) return false
        pages.scrollLeft = 150
        return true
      })) {
        await expectOver(`${parts}, ${name}, scrolled sideways`)
        await page.evaluate(() => (document.querySelector('.ddt-root').scrollLeft = 0))
      }
    }
    await apply({}, {})
    await page.evaluate(() => document.querySelector('.designer').classList.add('moved-right'))
    await expectOver(`${parts}, styled by a class`)
    await page.evaluate(() => document.querySelector('.designer').classList.remove('moved-right'))
    await expectOver(`${parts}, class taken away`)
  }
  await apply({}, {})
})

await check('the top ruler never holds a flex parent wider than the pages need: the component shrinks when its neighbour grows', async () => {
  await page.evaluate(() => {
    const app = document.getElementById('app')
    app.style.display = 'flex'
    app.firstElementChild.style.flex = '1'
    const side = document.createElement('div')
    side.id = 'side'
    app.appendChild(side)
    document.querySelector('.designer').style.maxWidth = '1000px'
    document.querySelector('.designer').style.margin = '0 auto'
  })
  await settle()
  await page.evaluate(() => (document.getElementById('side').style.cssText = 'flex:none;width:250px'))
  await settle()
  await settle()
  const state = await page.evaluate(() => {
    const left = (s) => document.querySelector(s).getBoundingClientRect().left
    return { box: document.querySelector('.designer').offsetWidth, off: left('.ddt-ruler--horizontal') - left('.ddt-paper') }
  })
  assert.equal(state.box, 850)
  assert.ok(Math.abs(state.off) <= 1, `ruler is ${state.off}px from the paper`)
  await page.evaluate(() => {
    document.getElementById('side').remove()
    const app = document.getElementById('app')
    app.removeAttribute('style')
    app.firstElementChild.removeAttribute('style')
    document.querySelector('.designer').setAttribute('style', 'min-height: 300px')
  })
  await settle()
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
