// The toolbar and the ruler of the Web Component stay at the top while the pages scroll. The caret that typing, the arrow keys, Backspace or
// undo move is not left under them (0.33.7), and a caret that is in view does not make the page move.
// Run: node tests/browser/caret-under-toolbar.spec.mjs
import assert from 'node:assert/strict'
import { launch } from './_shared/harness.mjs'
import { bundleStandalone, openBlankPage, makeChecker } from './_shared/bundles.mjs'

const code = await bundleStandalone()
const browser = await launch()
const { state, check } = makeChecker()

const P = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })
const sample = () => ({
  version: 'doc@1',
  layout: { size: 'A4', marginsMm: { top: 25, right: 20, bottom: 25, left: 20 }, lineHeight: 1.3 },
  content: { type: 'doc', content: Array.from({ length: 40 }, (_, i) => P(`Paragraph ${i}. ` + 'The quick brown fox jumps over the lazy dog. '.repeat(3))) },
  headerFooter: { header: { default: { type: 'doc', content: [P('Header text')] } }, footer: { default: { type: 'doc', content: [P('Footer text')] } } },
})

const settle = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))))
/** Longer than the time after which the editor looks at the caret once more (300 ms). */
const lastLook = (page) => page.waitForTimeout(450)

/** A page with the element in it. `before` is markup above the element, `css` page styles, `open`/`close` markup around it, `touch` a phone. */
const mount = async ({ width = 1200, height = 700, before = '<div style="height:120px">page header</div>', css = '', attrs = 'toolbar ruler', open = '', close = '', touch = false } = {}) => {
  // A phone is a context of its own (a finger instead of a mouse); its windows close with it.
  const context = touch ? await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true }) : null
  const { page, errors } = await openBlankPage(context ? { newPage: () => context.newPage() } : browser, { width, height })
  await page.setContent(
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0}${css}</style></head><body>${before}${open}<docs-designer-template id="e" ${attrs}></docs-designer-template>${close}<div style="height:1500px"></div></body></html>`,
  )
  await page.addScriptTag({ content: code })
  await page.waitForFunction(() => document.getElementById('e')?.editor)
  await page.evaluate((doc) => (document.getElementById('e').value = doc), sample())
  await settle(page)
  return { page, errors }
}

/** Where the caret of the editor that is in use stands, against the strip of the toolbar, and whether anything lies over it. */
const caret = (page) =>
  page.evaluate(() => {
    const view = document.getElementById('e').editor.getActiveEditor().view
    const c = view.coordsAtPos(view.state.selection.head, 1)
    const strip = document.querySelector('.ddt-element-chrome').getBoundingClientRect()
    const over = [c.top + 2, c.bottom - 2].map((y) => {
      const hit = document.elementFromPoint(c.left + 1, y)
      return !!hit && view.dom.contains(hit)
    })
    return { top: c.top, bottom: c.bottom, strip: strip.bottom, stripTop: strip.top, seen: over.every(Boolean), head: view.state.selection.head }
  })
const assertClear = async (page, label) => {
  const c = await caret(page)
  assert.ok(c.seen, `${label}: the caret (${Math.round(c.top)}..${Math.round(c.bottom)}) is hidden, the toolbar ends at ${Math.round(c.strip)}`)
}
const scrollY = (page) => page.evaluate(() => Math.round(window.scrollY))
/** Puts the caret in paragraph `n` and returns. */
const caretIn = async (page, n) => {
  await page.locator('.ddt-host .ProseMirror p').nth(n).click()
  await settle(page)
}
/** Scrolls so that the top of the caret is `y` px down the window. */
const scrollCaretTo = async (page, y, box = null) => {
  // After the editor's last look at the caret, or it would take back what is scrolled here.
  await lastLook(page)
  const c = await caret(page)
  await page.evaluate(([d, box]) => (box ? document.querySelector(box) : window).scrollBy(0, d), [c.top - y, box])
  await settle(page)
}
const key = async (page, name, times = 1) => {
  for (let i = 0; i < times; i++) await page.keyboard.press(name)
  await settle(page)
}

await check('typing with the caret under the toolbar brings it out, and only once', async () => {
  const { page, errors } = await mount()
  await caretIn(page, 12)
  await scrollCaretTo(page, 30)
  assert.equal((await caret(page)).seen, false, 'the set-up: the caret starts under the toolbar')
  await page.keyboard.type('x')
  await settle(page)
  await assertClear(page, 'after typing')
  const y = await scrollY(page)
  await page.keyboard.type('yz')
  await settle(page)
  assert.equal(await scrollY(page), y, 'more typing on the same line does not move the page')
  assert.deepEqual(errors, [])
  await page.close()
})

await check('the arrow key keeps the caret in view on the way up', async () => {
  const { page } = await mount()
  await page.evaluate(() => window.scrollTo(0, 900))
  await settle(page)
  await page.mouse.click(600, 420)
  await settle(page)
  for (let i = 0; i < 30; i++) {
    await key(page, 'ArrowUp')
    await assertClear(page, `ArrowUp ${i + 1}`)
  }
  await page.close()
})

await check('Shift and the arrow key keep the moving end of a selection in view', async () => {
  const { page } = await mount()
  await caretIn(page, 12)
  await scrollCaretTo(page, 200)
  for (let i = 0; i < 8; i++) {
    await key(page, 'Shift+ArrowUp')
    await assertClear(page, `Shift+ArrowUp ${i + 1}`)
  }
  await page.close()
})

await check('Backspace and undo far up the page bring the caret out from under the toolbar', async () => {
  const { page } = await mount()
  await caretIn(page, 12)
  await page.keyboard.type('typed ')
  await scrollCaretTo(page, 20)
  await key(page, 'Backspace')
  await assertClear(page, 'Backspace')
  await scrollCaretTo(page, -400)
  await key(page, process.platform === 'darwin' ? 'Meta+z' : 'Control+z')
  await assertClear(page, 'undo of a change that was scrolled away')
  await page.close()
})

for (const touch of [false, true]) await check(`Backspace at the top of a page takes the line to the page before: the caret does not end up above the toolbar${touch ? ' (touch screen)' : ''}`, async () => {
  const { page, errors } = await mount(touch ? { before: '', touch, width: 1024, height: 768 } : { before: '' })
  await page.evaluate(
    (content) => (document.getElementById('e').value = { version: 'doc@1', layout: { size: 'A4', marginsMm: { top: 25, right: 20, bottom: 25, left: 20 }, lineHeight: 1.3 }, content: { type: 'doc', content } }),
    Array.from({ length: 120 }, (_, i) => P(`Line ${i}`)),
  )
  await settle(page)
  // The first paragraph that stands a page gap below the one before it is the first of page 2.
  const first = await page.evaluate(() => {
    const ps = [...document.querySelectorAll('.ddt-host .ProseMirror p')]
    return ps.findIndex((p, i) => i > 0 && p.getBoundingClientRect().top - ps[i - 1].getBoundingClientRect().top > 80)
  })
  assert.ok(first > 0, 'the set-up: the document has a second page')
  for (const y of [135, 300]) {
    // At the very start of the line: a click at its left edge (the Home key scrolls the whole page on a Mac).
    await page.locator('.ddt-host .ProseMirror p').nth(first).click({ position: { x: 1, y: 8 } })
    await settle(page)
    const at = await page.evaluate((i) => {
      const view = document.getElementById('e').editor.tiptap.view
      return view.state.selection.head === view.posAtDOM(view.dom.querySelectorAll('p')[i], 0)
    }, first)
    assert.ok(at, 'the set-up: the caret is at the start of the first line of page 2')
    await scrollCaretTo(page, y)
    await key(page, 'Backspace')
    await lastLook(page)
    await assertClear(page, `Backspace with the caret ${y} px down`)
    await key(page, 'Enter')
    await lastLook(page)
    await assertClear(page, 'and Enter')
  }
  assert.deepEqual(errors, [])
  await page.close()
})

await check('a caret that is in view does not move the page: a click, typing, the arrow keys', async () => {
  const { page } = await mount()
  await caretIn(page, 12)
  await scrollCaretTo(page, 300)
  const y = await scrollY(page)
  await page.mouse.click(600, 300)
  await settle(page)
  await page.keyboard.type('abc')
  await key(page, 'ArrowLeft', 2)
  await key(page, 'ArrowDown')
  assert.equal(await scrollY(page), y)
  await page.close()
})

await check('at the top of the document nothing moves', async () => {
  const { page } = await mount({ before: '' })
  await caretIn(page, 0)
  await page.keyboard.type('abc')
  await key(page, 'ArrowUp', 3)
  assert.equal(await scrollY(page), 0)
  await page.close()
})

await check('a short window: typing settles and the page does not jump back and forth', async () => {
  const { page } = await mount({ width: 844, height: 230, before: '' })
  await caretIn(page, 12)
  await page.keyboard.type('a')
  await settle(page)
  const seen = []
  for (let i = 0; i < 10; i++) {
    await page.keyboard.type('b')
    await settle(page)
    seen.push(await scrollY(page))
  }
  assert.ok(Math.max(...seen) - Math.min(...seen) <= 40, `scrollY while typing on one line: ${seen.join(' ')}`)
  await page.close()
})

await check('a window too short for a line below the toolbar is left to the editor', async () => {
  const { page, errors } = await mount({ width: 844, height: 130, before: '' })
  await page.evaluate(() => document.getElementById('e').editor.tiptap.commands.focus(500))
  await settle(page)
  const seen = []
  for (let i = 0; i < 6; i++) {
    await page.keyboard.type('b')
    await settle(page)
    seen.push(await scrollY(page))
  }
  assert.ok(Math.max(...seen) - Math.min(...seen) <= 40, `scrollY while typing: ${seen.join(' ')}`)
  assert.deepEqual(errors, [])
  await page.close()
})

await check('a page header of 64 px that the toolbar stands below: the caret comes out under both', async () => {
  const { page } = await mount({
    before: '<div style="position:fixed;top:0;left:0;right:0;height:64px;background:#333;z-index:9"></div><div style="height:64px"></div>',
    css: '.ddt-element-chrome{top:64px !important}',
  })
  await caretIn(page, 12)
  await scrollCaretTo(page, 10)
  await page.keyboard.type('x')
  await settle(page)
  await assertClear(page, 'after typing')
  await page.close()
})

await check('a page that scrolls smoothly: the caret still comes out', async () => {
  const { page } = await mount({ css: 'html{scroll-behavior:smooth}' })
  await caretIn(page, 12)
  await page.evaluate(() => new Promise((r) => setTimeout(r, 600)))
  const c = await caret(page)
  await page.evaluate((d) => window.scrollBy({ top: d, behavior: 'instant' }), c.top - 30)
  await settle(page)
  await page.keyboard.type('x')
  await page.evaluate(() => new Promise((r) => setTimeout(r, 900)))
  await assertClear(page, 'after typing')
  await page.close()
})

await check('the element as a scroll box of its own', async () => {
  const { page } = await mount({ before: '', css: '#e{display:block;height:500px;overflow:auto}' })
  await caretIn(page, 12)
  await scrollCaretTo(page, 30, '#e')
  assert.equal((await caret(page)).seen, false, 'the set-up: the caret starts under the toolbar')
  await page.keyboard.type('x')
  await settle(page)
  await assertClear(page, 'after typing')
  assert.equal(await scrollY(page), 0, 'the page itself stays')
  for (let i = 0; i < 12; i++) {
    await key(page, 'ArrowUp')
    await assertClear(page, `ArrowUp ${i + 1}`)
  }
  await page.close()
})

await check('the element inside a scroll box of the page', async () => {
  const { page } = await mount({ before: '', css: '#box{height:500px;overflow:auto}', open: '<div id="box">', close: '</div>' })
  await caretIn(page, 12)
  await scrollCaretTo(page, 30, '#box')
  await page.keyboard.type('x')
  await settle(page)
  await assertClear(page, 'after typing')
  assert.equal(await scrollY(page), 0, 'the page itself stays')
  await page.close()
})

await check('only the pages scroll inside the component (the toolbar is outside that box): nothing is added', async () => {
  const { page } = await mount({ before: '', css: '.ddt-element-body{height:450px;overflow:auto}' })
  await caretIn(page, 12)
  await scrollCaretTo(page, 250, '.ddt-element-body')
  const inner = () => page.evaluate(() => document.querySelector('.ddt-element-body').scrollTop)
  const before = await inner()
  await page.keyboard.type('x')
  await settle(page)
  assert.equal(await inner(), before)
  assert.equal(await scrollY(page), 0)
  await page.close()
})

await check('typing in a header that is half under the toolbar brings its caret out', async () => {
  const { page, errors } = await mount()
  await caretIn(page, 0)
  await page.evaluate(() => document.getElementById('e').editHeaderFooter('header', { page: 1 }))
  await settle(page)
  await scrollCaretTo(page, 40)
  assert.equal((await caret(page)).seen, false, 'the set-up: the caret starts under the toolbar')
  await page.keyboard.type('x')
  await settle(page)
  await assertClear(page, 'after typing in the header')
  assert.deepEqual(errors, [])
  await page.close()
})

await check('it still works after the editor changed its own settings, and after it was built again', async () => {
  const { page } = await mount()
  for (const change of ['spell', 'rebuild']) {
    await page.evaluate((change) => {
      const el = document.getElementById('e')
      if (change === 'spell') el.spellCheck = true
      else el.extensions = []
    }, change)
    await settle(page)
    await caretIn(page, 12)
    await scrollCaretTo(page, 30)
    await page.keyboard.type('x')
    await settle(page)
    await assertClear(page, `after ${change}`)
  }
  await page.close()
})

await check('a toolbar that does not stay on screen (position: static), and no toolbar at all: the page is not moved for it', async () => {
  for (const options of [{ css: '.ddt-element-chrome{position:static !important}' }, { attrs: '' }]) {
    const { page, errors } = await mount(options)
    await caretIn(page, 12)
    await scrollCaretTo(page, 30)
    const y = await scrollY(page)
    await page.keyboard.type('x')
    await settle(page)
    assert.equal(await scrollY(page), y)
    assert.deepEqual(errors, [])
    await page.close()
  }
})

await check('on a touch screen a page that settles a moment after a keystroke does not leave the caret under the toolbar', async () => {
  const { page, errors } = await mount({ touch: true, width: 420, height: 800 })
  assert.equal(await page.evaluate(() => window.matchMedia('(pointer: coarse)').matches), true, 'the set-up: a finger')
  await caretIn(page, 6)
  await scrollCaretTo(page, 500)
  const bar = (await caret(page)).strip
  await page.keyboard.type('x')
  // The page is moved by a script after the keystroke (as Safari on a phone does), so that the line is half under the toolbar.
  await page.evaluate((y) => new Promise((done) => setTimeout(() => {
    const view = document.getElementById('e').editor.getActiveEditor().view
    window.scrollBy(0, view.coordsAtPos(view.state.selection.head, 1).top - y)
    done()
  }, 40)), bar - 30)
  await lastLook(page)
  await assertClear(page, 'on a touch screen')
  assert.deepEqual(errors, [])
  await page.close()
})

await check('on a touch screen a strip that the scroll itself moves down (Safari on a phone) does not stay over the caret', async () => {
  const { page } = await mount({ touch: true, width: 420, height: 800 })
  await caretIn(page, 6)
  await scrollCaretTo(page, 40)
  // As Safari does with its keyboard open: the editor's scroll puts the visible part of the page back, and the strip is 46 px lower than it was.
  await page.evaluate(() => {
    const scrollBy = window.scrollBy.bind(window)
    window.scrollBy = (...args) => {
      window.scrollBy = scrollBy
      scrollBy(...args)
      document.querySelector('.ddt-element-chrome').style.top = '46px'
    }
  })
  await page.keyboard.type('x')
  await page.waitForTimeout(1100)
  await assertClear(page, 'after the strip has moved')
  await page.close()
})

await check('on a touch screen someone who types without a pause sees the caret too', async () => {
  const { page } = await mount({ touch: true, width: 420, height: 800 })
  await caretIn(page, 6)
  await scrollCaretTo(page, 40)
  const typing = page.keyboard.type('x'.repeat(20), { delay: 100 })
  await page.waitForTimeout(900)
  await assertClear(page, 'after about 9 keys, still typing')
  await typing
  await page.close()
})

await check('on a touch screen the caret is brought out from under the toolbar once the page has come to rest, and no further than needed', async () => {
  const { page } = await mount({ touch: true, width: 420, height: 800 })
  await caretIn(page, 6)
  await scrollCaretTo(page, 40)
  assert.equal((await caret(page)).seen, false, 'the set-up: the caret starts under the toolbar')
  await page.keyboard.type('x')
  await lastLook(page)
  await assertClear(page, 'after typing')
  const c = await caret(page)
  assert.ok(c.top - c.strip < 30, `the caret is just below the toolbar, not far down: ${Math.round(c.top - c.strip)} px`)
  await page.close()
})

await check('a page that the person scrolls right after a keystroke stays where they put it, far away or just so that the line is under the toolbar', async () => {
  for (const touch of [false, true]) {
    for (const far of [false, true]) {
      const { page } = await mount(touch ? { touch, width: 420, height: 800 } : {})
      await caretIn(page, 6)
      await scrollCaretTo(page, 500)
      const c = await caret(page)
      // The made-up finger lands within some 20 px of where it is sent, so "a little" is well past the edge of the toolbar.
      const distance = Math.round(far ? 2500 : c.top - c.strip + 30)
      await page.keyboard.type('x')
      await page.waitForTimeout(40)
      if (touch) {
        const cdp = await page.context().newCDPSession(page)
        await cdp.send('Input.synthesizeScrollGesture', { x: 200, y: 600, yDistance: -distance, gestureSourceType: 'touch', speed: 4000, preventFling: true })
      } else {
        await page.mouse.move(600, 500)
        await page.mouse.wheel(0, distance)
      }
      await page.waitForTimeout(150)
      const y = await scrollY(page)
      const label = `${touch ? 'a finger' : 'a wheel'}, ${far ? 'far away' : 'a little'}`
      assert.equal((await caret(page)).seen, false, `the set-up (${label}): the caret is out of sight`)
      await lastLook(page)
      assert.equal(await scrollY(page), y, label)
      await page.close()
    }
  }
})

await check('the mouse near the toolbar: a click, a double click, a triple click and a drag take what is under the pointer, and the page stays', async () => {
  const { page, errors } = await mount()
  await caretIn(page, 12)
  const strip = (await caret(page)).strip
  const line = page.locator('.ddt-host .ProseMirror p').nth(12)
  // The first line of the paragraph starts just above the end of the strip: its lower half is what can be pointed at.
  await page.evaluate((d) => window.scrollBy(0, d), (await line.boundingBox()).y - (strip - 10))
  await settle(page)
  const box = await line.boundingBox()
  const x = box.x + 60
  const y = strip + 2
  const selected = () => page.evaluate(() => window.getSelection().toString())
  for (const clickCount of [1, 2, 3]) {
    const before = await scrollY(page)
    await page.mouse.click(x, y, { clickCount })
    await settle(page)
    assert.equal(await scrollY(page), before, `click ${clickCount} times`)
    if (clickCount === 2) assert.match(await selected(), /^\w+\s?$/, 'the word under the pointer')
    if (clickCount === 3) assert.match(await selected(), /^Paragraph 12\./, 'the paragraph under the pointer')
    await page.waitForTimeout(600)
  }
  await page.mouse.move(x, 500)
  await page.mouse.down()
  const before = await scrollY(page)
  await page.mouse.move(x, y, { steps: 5 })
  for (let i = 1; i <= 12; i++) await page.mouse.move(x + i * 20, y)
  await page.mouse.up()
  await settle(page)
  assert.equal(await scrollY(page), before, 'a drag along the edge of the toolbar')
  assert.deepEqual(errors, [])
  await page.close()
})

await check("a scroll that the page's own code takes back right away is left as that code wants it", async () => {
  const { page } = await mount()
  await caretIn(page, 3)
  await page.evaluate(() => window.scrollTo(0, 2000))
  await page.evaluate(() => {
    const y = window.scrollY
    const { view } = document.getElementById('e').editor.tiptap
    view.dispatch(view.state.tr.insertText('remote ').scrollIntoView())
    window.scrollTo(0, y)
  })
  await lastLook(page)
  assert.equal(await scrollY(page), 2000)
  await page.close()
})

await check('a footer that is opened right after the text asked for a scroll stays in view', async () => {
  const { page } = await mount()
  await caretIn(page, 0)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.evaluate(() => {
    const element = document.getElementById('e')
    const { view } = element.editor.tiptap
    view.dispatch(view.state.tr.scrollIntoView())
    element.editor.editHeaderFooter('footer', { page: 2 })
  })
  await lastLook(page)
  const box = await page.locator('.ddt-hf-live[data-ddt-hf-live="footer"]').boundingBox()
  assert.ok(box.y > 0 && box.y < 700, `the footer is in the window: ${Math.round(box.y)}`)
  await page.close()
})

await check("a toolbar that the page's styles keep at the bottom of the window covers nothing above it: the page is not moved", async () => {
  for (const css of ['.ddt-element-chrome{position:fixed !important;top:auto !important;bottom:34px;left:0;right:0}', '.ddt-element-chrome{top:auto !important;bottom:34px !important}']) {
    for (const size of [{}, { touch: true, width: 390, height: 844 }, { width: 844, height: 300 }]) {
      const { page } = await mount({ css, ...size })
      await caretIn(page, 12)
      await scrollCaretTo(page, 100)
      const y = await scrollY(page)
      for (let i = 0; i < 3; i++) {
        await page.keyboard.type('x')
        await lastLook(page)
      }
      assert.ok(Math.abs((await scrollY(page)) - y) <= 40, `${size.touch ? 'phone' : size.height ? 'short window' : 'desktop'}: the page went from ${y} to ${await scrollY(page)}`)
      await page.close()
    }
  }
})

await check('the body as the box that scrolls (an app layout), and a scroll box of another component that holds the element: the caret comes out', async () => {
  const appBody = 'html{height:100%;overflow:hidden}body{height:100%;overflow:auto}'
  for (const slotted of [false, true]) {
    const { page, errors } = await mount(slotted ? { open: '<div id="shell">', close: '</div>' } : { css: appBody })
    if (slotted)
      await page.evaluate(() => {
        document.getElementById('shell').attachShadow({ mode: 'open' }).innerHTML = '<div id="pane" style="height:100vh;overflow:auto"><slot></slot></div>'
      })
    await settle(page)
    await caretIn(page, 12)
    await page.evaluate((slotted) => {
      const view = document.getElementById('e').editor.tiptap.view
      const box = slotted ? document.getElementById('shell').shadowRoot.getElementById('pane') : document.body
      box.scrollBy(0, view.coordsAtPos(view.state.selection.head, 1).top - 30)
    }, slotted)
    await lastLook(page)
    assert.equal((await caret(page)).seen, false, `the set-up (${slotted ? 'slot' : 'body'}): the caret starts under the toolbar`)
    await key(page, 'ArrowUp')
    await assertClear(page, slotted ? 'in a slot' : 'the body scrolls')
    assert.deepEqual(errors, [])
    await page.close()
  }
})

await check('Shift and the arrow keys over table cells: the cell the selection has reached is not left under the toolbar', async () => {
  const { page, errors } = await mount()
  const cell = (text) => ({ type: 'tableCell', content: Array.from({ length: 4 }, (_, i) => P(`${text} line ${i}`)) })
  const table = { type: 'table', content: Array.from({ length: 16 }, (_, r) => ({ type: 'tableRow', content: [cell(`row ${r}`), cell('b')] })) }
  await page.evaluate((doc) => (document.getElementById('e').value = doc), { ...sample(), content: { type: 'doc', content: [table, P('after')] } })
  await settle(page)
  await page.locator('.ddt-host .ProseMirror td p').filter({ hasText: 'row 9 line 0' }).click()
  await settle(page)
  await scrollCaretTo(page, 140)
  for (let i = 1; i <= 4; i++) {
    await key(page, 'Shift+ArrowUp')
    const at = await page.evaluate(() => {
      const view = document.getElementById('e').editor.tiptap.view
      const head = view.state.selection.$headCell
      const box = head && view.nodeDOM(head.pos).getBoundingClientRect()
      return { cells: !!head, top: box?.top, bottom: box?.bottom, strip: document.querySelector('.ddt-element-chrome').getBoundingClientRect().bottom }
    })
    assert.ok(at.cells, 'the set-up: cells are selected')
    // All of a low cell, the lower 150 px of a tall one (a row that runs over a page break is tall).
    const shown = Math.max(at.top, at.bottom - 150)
    assert.ok(shown >= at.strip - 1, `press ${i}: the cell is at ${Math.round(at.top)}..${Math.round(at.bottom)}, the toolbar ends at ${Math.round(at.strip)}`)
  }
  assert.deepEqual(errors, [])
  await page.close()
})

/** A document with paragraphs around one table of `rows` rows; every cell has `lines` lines. */
const tableDoc = (rows, lines, before = 6) => {
  const cell = (text) => ({ type: 'tableCell', content: Array.from({ length: lines }, (_, i) => P(`${text} line ${i}`)) })
  const table = { type: 'table', content: Array.from({ length: rows }, (_, r) => ({ type: 'tableRow', content: [cell(`row ${r}`), cell('b')] })) }
  const text = (name, count) => Array.from({ length: count }, (_, i) => P(`${name} ${i}`))
  return { ...sample(), content: { type: 'doc', content: [...text('before', before), table, ...text('after', 40)] } }
}
const useDoc = async (page, doc) => {
  await page.evaluate((doc) => (document.getElementById('e').value = doc), doc)
  await settle(page)
}
const cellLine = (page, text) => page.locator('.ddt-host .ProseMirror td p').filter({ hasText: new RegExp(`^${text}$`) }).first()

await check('table cells selected in a page that is scrolled sideways: the cell still comes out', async () => {
  const { page, errors } = await mount({ width: 500 })
  await useDoc(page, tableDoc(16, 2))
  await cellLine(page, 'row 9 line 0').click()
  await settle(page)
  await scrollCaretTo(page, 125)
  // Sideways until the left edge of the cell is left of the window.
  await page.evaluate(() => {
    const view = document.getElementById('e').editor.tiptap.view
    document.querySelector('.ddt-root').scrollLeft += view.domAtPos(view.state.selection.head).node.parentElement.closest('td').getBoundingClientRect().left + 20
  })
  await key(page, 'Shift+ArrowUp')
  await lastLook(page)
  const at = await page.evaluate(() => {
    const view = document.getElementById('e').editor.tiptap.view
    const box = view.nodeDOM(view.state.selection.$headCell.pos).getBoundingClientRect()
    return { left: box.left, top: box.top, strip: document.querySelector('.ddt-element-chrome').getBoundingClientRect() }
  })
  assert.ok(at.left < at.strip.left, `the set-up: the cell starts left of the toolbar (${Math.round(at.left)})`)
  assert.ok(at.top >= at.strip.bottom - 1, `the cell starts at ${Math.round(at.top)}, the toolbar ends at ${Math.round(at.strip.bottom)}`)
  assert.deepEqual(errors, [])
  await page.close()
})

await check('a tall table cell whose end is already in view does not make the page jump to its start', async () => {
  const { page, errors } = await mount()
  await useDoc(page, tableDoc(1, 14, 10))
  await cellLine(page, 'row 0 line 13').click()
  await page.keyboard.press('End')
  await settle(page)
  await scrollCaretTo(page, 250)
  const y = await scrollY(page)
  await key(page, 'Shift+ArrowRight')
  await lastLook(page)
  assert.ok(await page.evaluate(() => !!document.getElementById('e').editor.tiptap.view.state.selection.$headCell), 'the set-up: cells are selected')
  assert.equal(await scrollY(page), y)
  assert.deepEqual(errors, [])
  await page.close()
})

await check('a tall picture selected with the arrow key: all of it is brought out from under the toolbar', async () => {
  // Stands in for a picture: a selectable block of its own, made 400 px high.
  const { page, errors } = await mount({ css: '[data-unknown-block]{display:block;height:400px !important}' })
  const text = (name, count) => Array.from({ length: count }, (_, i) => P(`${name} ${i}`))
  await useDoc(page, { ...sample(), content: { type: 'doc', content: [...text('before', 6), { type: 'picture' }, ...text('after', 30)] } })
  await page.locator('.ddt-host .ProseMirror p', { hasText: 'after 0' }).click()
  await page.keyboard.press('Home')
  await settle(page)
  await scrollCaretTo(page, 510)
  await key(page, 'ArrowUp')
  await lastLook(page)
  const at = await page.evaluate(() => {
    const view = document.getElementById('e').editor.tiptap.view
    const { selection } = view.state
    const box = selection.node && view.nodeDOM(selection.from).getBoundingClientRect()
    return { top: box?.top, bottom: box?.bottom, strip: document.querySelector('.ddt-element-chrome').getBoundingClientRect().bottom }
  })
  assert.ok(at.top !== undefined, 'the set-up: the picture is selected')
  assert.ok(at.top >= at.strip - 1, `the picture is at ${Math.round(at.top)}..${Math.round(at.bottom)}, the toolbar ends at ${Math.round(at.strip)}`)
  assert.deepEqual(errors, [])
  await page.close()
})

await check('a tall table cell in a window that has less than 150 px of room under the toolbar: as much of it as fits is shown', async () => {
  const { page, errors } = await mount({ width: 844, height: 230, before: '' })
  const cell = (name, lines) => ({ type: 'tableCell', content: Array.from({ length: lines }, (_, i) => P(`${name} line ${i}`)) })
  const table = { type: 'table', content: [{ type: 'tableRow', content: [cell('tall', 10), cell('b', 1)] }, { type: 'tableRow', content: [cell('low', 1), cell('c', 1)] }] }
  const text = (name, count) => Array.from({ length: count }, (_, i) => P(`${name} ${i}`))
  await useDoc(page, { ...sample(), content: { type: 'doc', content: [...text('before', 6), table, ...text('after', 30)] } })
  await cellLine(page, 'low line 0').click()
  await settle(page)
  await scrollCaretTo(page, 145)
  await key(page, 'Shift+ArrowUp')
  await lastLook(page)
  const at = await page.evaluate(() => {
    const view = document.getElementById('e').editor.tiptap.view
    const head = view.state.selection.$headCell
    const box = head && view.nodeDOM(head.pos).getBoundingClientRect()
    return { top: box?.top, bottom: box?.bottom, strip: document.querySelector('.ddt-element-chrome').getBoundingClientRect().bottom }
  })
  assert.ok(at.bottom - at.top > 200, 'the set-up: the tall cell is selected')
  const shown = Math.min(at.bottom, 230) - Math.max(at.top, at.strip)
  assert.ok(shown >= 100, `${Math.round(shown)} px of the cell are shown (${Math.round(at.top)}..${Math.round(at.bottom)}, the toolbar ends at ${Math.round(at.strip)})`)
  assert.deepEqual(errors, [])
  await page.close()
})

await check('a scroll box of the page that starts above the window: the caret comes out just below the toolbar, not further', async () => {
  const { page, errors } = await mount({ open: '<div id="box">', close: '</div>', css: '#box{height:230px;overflow:auto}', before: '<div style="height:100px"></div>' })
  await caretIn(page, 12)
  await page.evaluate(() => window.scrollTo(0, 200))
  await settle(page)
  await scrollCaretTo(page, 14, '#box')
  assert.equal((await caret(page)).seen, false, 'the set-up: the caret starts under the toolbar')
  await page.keyboard.type('x')
  await lastLook(page)
  const c = await caret(page)
  assert.ok(c.stripTop < 0, 'the set-up: the toolbar stands at the top of the box, above the window')
  assert.ok(c.top >= c.strip - 1 && c.top <= c.strip + 10, `the caret is at ${Math.round(c.top)}, the toolbar ends at ${Math.round(c.strip)}`)
  assert.deepEqual(errors, [])
  await page.close()
})

await check('a zoomed element whose toolbar stays below a header of the page: the caret comes out', async () => {
  const nav = '<div style="position:fixed;top:0;left:0;right:0;height:64px;background:#333;z-index:9"></div><div style="height:64px"></div>'
  const { page, errors } = await mount({ before: nav, css: '.ddt-element-chrome{top:64px !important}#e{zoom:.5;display:block}' })
  await caretIn(page, 12)
  await scrollCaretTo(page, 45)
  assert.equal((await caret(page)).seen, false, 'the set-up: the caret starts under the header or the toolbar')
  await page.keyboard.type('x')
  await lastLook(page)
  await assertClear(page, 'after typing')
  const c = await caret(page)
  assert.ok(c.top <= c.strip + 10, `just below the toolbar, not further: the caret is at ${Math.round(c.top)}, the toolbar ends at ${Math.round(c.strip)}`)
  assert.deepEqual(errors, [])
  await page.close()
})

await check('a page or a box that scrolls smoothly: the key that fetches a caret from far above leaves it below the toolbar', async () => {
  for (const [label, css, box] of [
    ['the page', 'html{scroll-behavior:smooth}', null],
    ['the element with its own height', '#e{display:block;height:500px;overflow:auto;scroll-behavior:smooth}', '#e'],
  ]) {
    const { page, errors } = await mount({ css })
    await caretIn(page, 12)
    await lastLook(page)
    // Far above the window, at once (a plain scrollBy would be smooth here too).
    const top = (await caret(page)).top
    await page.evaluate(([d, box]) => (box ? document.querySelector(box) : window).scrollBy({ top: d, behavior: 'instant' }), [top + 600, box])
    await settle(page)
    assert.ok((await caret(page)).bottom < 0, `the set-up (${label}): the caret is above the window`)
    await page.keyboard.type('x')
    await page.waitForTimeout(1500)
    await assertClear(page, label)
    assert.deepEqual(errors, [])
    await page.close()
  }
})

await check('a window with only just room for a line under the toolbar: the whole line is shown there', async () => {
  const { page, errors } = await mount({ width: 844, height: 145, before: '' })
  await page.evaluate(() => document.getElementById('e').editor.tiptap.commands.focus(500))
  await settle(page)
  await scrollCaretTo(page, 100)
  await page.keyboard.type('x')
  await lastLook(page)
  const c = await caret(page)
  assert.ok(c.top >= c.strip && c.bottom <= 145, `the caret is at ${Math.round(c.top)}..${Math.round(c.bottom)}, the toolbar ends at ${Math.round(c.strip)}, the window at 145`)
  assert.deepEqual(errors, [])
  await page.close()
})

await check('where the element ends and takes the toolbar partly off the window, one move is enough', async () => {
  for (const size of [{}, { touch: true, width: 390, height: 844 }]) {
    const { page } = await mount(size)
    await page.locator('.ddt-host .ProseMirror p').last().click()
    await settle(page)
    await scrollCaretTo(page, 10)
    // The editor's own moves ask for an instant scroll with an object; ProseMirror's pass two numbers.
    await page.evaluate(() => {
      const scrollBy = window.scrollBy
      window.moves = 0
      window.scrollBy = (...args) => {
        if (typeof args[0] === 'object') window.moves++
        return scrollBy.apply(window, args)
      }
    })
    await page.keyboard.type('x')
    await page.waitForTimeout(1100)
    const name = size.touch ? 'phone' : 'desktop'
    await assertClear(page, name)
    assert.equal(await page.evaluate(() => window.moves), 1, `${name}: the caret is brought out in one move, not in steps`)
    await page.close()
  }
})

await check('a scroll box that a zoom or a transform makes smaller: one keystroke is enough', async () => {
  for (const [css, open, close] of [
    ['#e{zoom:.5;height:600px;overflow:auto;display:block}', '', ''],
    ['#shell{transform:scale(.6);transform-origin:0 0}#pane{height:600px;overflow:auto}', '<div id="shell"><div id="pane">', '</div></div>'],
  ]) {
    const { page } = await mount({ css, open, close, before: '' })
    await caretIn(page, 12)
    await page.evaluate(() => {
      const view = document.getElementById('e').editor.tiptap.view
      const box = document.getElementById('pane') ?? document.getElementById('e')
      const scale = box.getBoundingClientRect().height / box.offsetHeight
      box.scrollBy(0, (view.coordsAtPos(view.state.selection.head, 1).top - 10) / scale)
    })
    await lastLook(page)
    assert.equal((await caret(page)).seen, false, 'the set-up: the caret starts under the toolbar')
    await key(page, 'ArrowUp')
    await assertClear(page, css.slice(0, 20))
    await page.close()
  }
})

/** "Page number in footer" from the toolbar menu. */
const pageNumberEntry = async (page) => {
  await page.locator('.ddt-toolbar button[aria-label="Header & footer"]').click()
  await page.locator('.ddt-tb-panel:not([hidden]) .ddt-tb-item', { hasText: 'Page number in footer' }).click()
  await settle(page)
}
/** The footer as it is stored: its text with `#` for each page number field. */
const footerText = (page) =>
  page.evaluate(() => {
    const read = (node) => (node.type === 'pageNumber' ? '#' : node.type === 'text' ? node.text : (node.content ?? []).map(read).join(''))
    return read(document.getElementById('e').editor.getHeaderFooter().footer.default)
  })

await check('"Page number in footer" with the footer already open and scrolled away goes back to it, and puts the number at the caret', async () => {
  const { page, errors } = await mount()
  await caretIn(page, 0)
  await page.evaluate(() => document.getElementById('e').editHeaderFooter('footer', { page: 1 }))
  await settle(page)
  // The caret in the middle of the text of the footer.
  await key(page, 'ArrowLeft', 4)
  for (const where of [0, 3000]) {
    await page.evaluate((y) => window.scrollTo(0, y), where)
    await settle(page)
    await pageNumberEntry(page)
    await assertClear(page, `from scrollY ${where}`)
  }
  assert.equal(await footerText(page), 'Footer #text', 'one number, at the caret')
  await page.keyboard.type('x')
  await settle(page)
  assert.equal(await footerText(page), 'Footer #xtext', 'the caret stays behind the number')
  assert.deepEqual(errors, [])
  await page.close()
})

await check('"Page number in footer" with a footer that is open, in view and has a number: nothing moves and nothing is added', async () => {
  const { page } = await mount()
  await caretIn(page, 0)
  await pageNumberEntry(page)
  await page.evaluate(() => window.scrollBy(0, 0))
  await settle(page)
  const before = { text: await footerText(page), head: (await caret(page)).head, y: await scrollY(page) }
  await pageNumberEntry(page)
  assert.deepEqual({ text: await footerText(page), head: (await caret(page)).head, y: await scrollY(page) }, before)
  await page.close()
})

await browser.close()
process.exit(state.failures ? 1 : 0)
