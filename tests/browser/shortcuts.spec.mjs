// Presses every shortcut of DEFAULT_SHORTCUTS with real key events and checks what it does. Run: node tests/browser/shortcuts.spec.mjs
//
// Three passes, in a fresh page each:
//   native     the real system the test runs on (Ctrl on Windows / Linux, Cmd on macOS);
//   mac        the page is told it is a Mac (navigator.platform = MacIntel), so the Cmd key is the one that must work;
//   windows    the page is told it is Windows, so the Ctrl key is the one that must work.
// The two forced passes make every key mapping testable on any machine; the CI matrix (ubuntu / windows / macos) adds the real ones.
// The keys are pressed inside the page, so a key the browser keeps for itself (Ctrl+Shift+J in Chrome opens the developer tools) is not seen here.
import assert from 'node:assert/strict'
import { bundleLibrary, launch, waitForFocus } from './_shared/harness.mjs'
import { makeChecker } from './_shared/bundles.mjs'

const code = await bundleLibrary()
const browser = await launch()
const { state, check } = makeChecker()
const PASSES = [
  { name: 'native', platform: null },
  { name: 'mac', platform: 'MacIntel' },
  { name: 'windows', platform: 'Win32' },
]

async function openPage(platform) {
  const context = await browser.newContext({ viewport: { width: 1100, height: 900 } })
  if (platform) await context.addInitScript(`Object.defineProperty(Navigator.prototype, 'platform', { get: () => ${JSON.stringify(platform)}, configurable: true })`)
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"><div id="app"></div></body></html>')
  await page.addScriptTag({ content: code })
  return { page, errors, context }
}

/** Presses `keys` written the Tiptap way (`Mod-Shift-z`) the way a person on this page's system would. */
async function press(page, keys, isMac) {
  const parts = keys.split('-')
  const main = parts.pop()
  const down = parts.map((m) => (m === 'Mod' ? (isMac ? 'Meta' : 'Control') : m))
  // down / up are not rewritten by the harness (press is), so a Windows page on a Mac host still gets the Control key.
  for (const m of down) await page.keyboard.down(m)
  await page.keyboard.press(main.length === 1 ? main : main)
  for (const m of [...down].reverse()) await page.keyboard.up(m)
}

const settle = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 20)))))

/** A fresh editor with one paragraph `hello world` (or the given blocks); the whole text is selected and focused. */
async function mount(page, blocks, selection = 'all') {
  await page.evaluate(([blocks, selection]) => {
    window.ed?.destroy()
    window.ed = DDT.createDocumentEditor({
      element: document.getElementById('app'),
      value: {
        version: 'doc@1',
        layout: { size: 'A4', marginsMm: { top: 20, right: 20, bottom: 20, left: 20 }, lineHeight: 1.3 },
        content: { type: 'doc', content: blocks ?? [{ type: 'paragraph', content: [{ type: 'text', text: 'hello world' }] }] },
      },
    })
    window.ed.layoutNow()
    window.ed.focus()
    // `all` is the browser's select-all (ProseMirror's AllSelection); `text` selects the text itself (a drag or Shift+arrows).
    if (selection === 'all') window.ed.tiptap.commands.selectAll()
    else window.ed.tiptap.commands.setTextSelection({ from: 1, to: window.ed.tiptap.state.doc.content.size - 1 })
  }, [blocks ?? null, selection])
  await waitForFocus(page)
  await settle(page)
}

const active = (page, name, attrs) => page.evaluate(([n, a]) => (a ? window.ed.tiptap.isActive(n, a) : window.ed.tiptap.isActive(n)), [name, attrs ?? null])
const json = (page) => page.evaluate(() => window.ed.getValue().content.content)

for (const pass of PASSES) {
  const { page, errors, context } = await openPage(pass.platform)
  const isMac = await page.evaluate(() => /Mac|iP(hone|[oa]d)/.test(navigator.platform))
  const shortcuts = await page.evaluate(() => DDT.DEFAULT_SHORTCUTS)
  const keysOf = (id) => {
    const s = shortcuts.find((x) => x.id === id)
    return s.keys
  }
  console.log(`\n--- ${pass.name} pass (navigator.platform says ${isMac ? 'a Mac, so the Cmd key' : 'not a Mac, so the Ctrl key'})`)
  if (pass.name === 'mac') assert.equal(isMac, true)
  if (pass.name === 'windows') assert.equal(isMac, false)

  await check(`${pass.name}: the library writes the keys for this page's system`, async () => {
    const label = await page.evaluate(() => DDT.shortcutLabel('bold'))
    assert.equal(label, isMac ? '⌘B' : 'Ctrl+B')
    const redo = await page.evaluate(() => DDT.shortcutLabel('redo'))
    assert.equal(redo, isMac ? '⇧⌘Z' : 'Ctrl+Y')
  })

  for (const mark of ['bold', 'italic', 'underline', 'strike', 'code']) {
    await check(`${pass.name}: ${keysOf(mark)} toggles ${mark} on the selection and off again`, async () => {
      await mount(page)
      await press(page, keysOf(mark), isMac)
      assert.equal(await active(page, mark), true, `${mark} should be on`)
      await press(page, keysOf(mark), isMac)
      assert.equal(await active(page, mark), false, `${mark} should be off again`)
    })
  }

  for (const [id, expected] of [['alignCenter', 'center'], ['alignRight', 'right'], ['alignDistribute', 'justify'], ['alignLeft', null]]) {
    await check(`${pass.name}: ${keysOf(id)} sets the alignment (${expected ?? 'left'})`, async () => {
      await mount(page, [{ type: 'paragraph', attrs: { textAlign: expected === null ? 'right' : null }, content: [{ type: 'text', text: 'hello world' }] }])
      await press(page, keysOf(id), isMac)
      const align = await page.evaluate(() => window.ed.tiptap.getAttributes('paragraph').textAlign ?? null)
      assert.equal(align, expected)
    })
  }

  for (let level = 1; level <= 6; level++) {
    await check(`${pass.name}: ${keysOf('heading' + level)} makes a heading ${level}`, async () => {
      await mount(page)
      await press(page, keysOf('heading' + level), isMac)
      assert.equal(await active(page, 'heading', { level }), true)
    })
  }

  for (const [id, node] of [['bulletList', 'bulletList'], ['orderedList', 'orderedList'], ['blockquote', 'blockquote']]) {
    await check(`${pass.name}: ${keysOf(id)} toggles ${node}`, async () => {
      await mount(page, null, 'text')
      await press(page, keysOf(id), isMac)
      assert.equal(await active(page, node), true)
      await press(page, keysOf(id), isMac)
      assert.equal(await active(page, node), false)
    })
  }

  await check(`${pass.name}: after select-all, a second press of the list / quote key turns it off again (as after a drag selection)`, async () => {
    for (const id of ['bulletList', 'orderedList', 'blockquote']) {
      await mount(page)
      await press(page, keysOf(id), isMac)
      assert.equal(await active(page, id), true, `${id} on after one press`)
      await press(page, keysOf(id), isMac)
      assert.equal(await active(page, id), false, `${id} still on after two presses`)
      assert.equal(await page.evaluate(() => window.ed.tiptap.getText()), 'hello world', 'the text is unchanged')
    }
  })

  await check(`${pass.name}: undo (${keysOf('undo')}) and both redo keys (Mod-y and Mod-Shift-z)`, async () => {
    for (const redoKeys of ['Mod-y', 'Mod-Shift-z']) {
      await mount(page, [{ type: 'paragraph' }])
      await page.evaluate(() => window.ed.tiptap.commands.focus('end'))
      await page.keyboard.type('abc')
      await press(page, keysOf('undo'), isMac)
      assert.equal(await page.evaluate(() => window.ed.tiptap.getText()), '', `undo with ${keysOf('undo')}`)
      await press(page, redoKeys, isMac)
      assert.equal(await page.evaluate(() => window.ed.tiptap.getText()), 'abc', `redo with ${redoKeys}`)
    }
  })

  await check(`${pass.name}: Tab inserts a tab and Shift-Tab takes it away`, async () => {
    await mount(page, [{ type: 'paragraph' }])
    await page.evaluate(() => window.ed.tiptap.commands.focus('end'))
    await page.keyboard.type('a')
    await press(page, keysOf('tab'), isMac)
    assert.equal(await page.evaluate(() => JSON.stringify(window.ed.getValue().content).includes('tabStop')), true)
    await press(page, keysOf('untab'), isMac)
    assert.equal(await page.evaluate(() => JSON.stringify(window.ed.getValue().content).includes('tabStop')), false)
  })

  await check(`${pass.name}: Tab and Shift-Tab inside a list move the item in and out`, async () => {
    await mount(page, [{ type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one' }] }] }, { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'two' }] }] }] }])
    await page.evaluate(() => window.ed.tiptap.commands.focus('end'))
    await press(page, 'Tab', isMac)
    const nested = (await json(page))[0].content[0].content.some((n) => n.type === 'bulletList')
    assert.equal(nested, true, 'the second item is nested in the first')
    await press(page, 'Shift-Tab', isMac)
    assert.equal((await json(page))[0].content.length, 2, 'two items on one level again')
  })

  // Keyboard trap (WCAG 2.1.2): Escape then Tab / Shift+Tab leaves the editor, in every pass.
  const withNeighbours = (page) =>
    page.evaluate(() => {
      for (const id of ['before', 'after']) document.getElementById(id)?.remove()
      const app = document.getElementById('app')
      const mk = (id) => Object.assign(document.createElement('input'), { id })
      app.before(mk('before'))
      app.after(mk('after'))
    })
  const activeId = (page) => page.evaluate(() => document.activeElement?.id || document.activeElement?.className || '')
  const hasTab = (page) => page.evaluate(() => JSON.stringify(window.ed.getValue().content).includes('tabStop'))

  await check(`${pass.name}: Escape then Tab leaves the editor forward, Escape then Shift-Tab backward; no tab is inserted`, async () => {
    await mount(page, [{ type: 'paragraph' }])
    await withNeighbours(page)
    await page.evaluate(() => window.ed.tiptap.commands.focus('end'))
    await settle(page)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Tab')
    assert.equal(await activeId(page), 'after', 'Tab went to the next field')
    assert.equal(await hasTab(page), false)
    await page.evaluate(() => window.ed.tiptap.commands.focus('end'))
    await settle(page)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Shift+Tab')
    assert.equal(await activeId(page), 'before', 'Shift+Tab went to the previous field')
  })

  await check(`${pass.name}: Escape only arms the next key: Escape, a letter, then Tab still inserts a tab`, async () => {
    await mount(page, [{ type: 'paragraph' }])
    await page.evaluate(() => window.ed.tiptap.commands.focus('end'))
    await settle(page)
    await page.keyboard.press('Escape')
    await page.keyboard.type('a')
    await page.keyboard.press('Tab')
    assert.equal(await hasTab(page), true, 'the tab was inserted')
    assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('ProseMirror')), true, 'focus stayed in the editor')
  })

  await check(`${pass.name}: Escape then Tab leaves the editor from inside a list (the item is not moved)`, async () => {
    await mount(page, [{ type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one' }] }] }, { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'two' }] }] }] }])
    await withNeighbours(page)
    await page.evaluate(() => window.ed.tiptap.commands.focus('end'))
    await settle(page)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Tab')
    assert.equal(await activeId(page), 'after')
    assert.equal((await json(page))[0].content.length, 2, 'still two items on one level')
  })

  await check(`${pass.name}: tabKey "focus": Tab and Shift-Tab move the focus out and insert nothing`, async () => {
    await page.evaluate(() => {
      window.ed?.destroy()
      window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), tabKey: 'focus' })
      window.ed.layoutNow()
    })
    await withNeighbours(page)
    await page.evaluate(() => window.ed.tiptap.commands.focus('end'))
    await settle(page)
    await page.keyboard.type('a')
    await page.keyboard.press('Tab')
    assert.equal(await activeId(page), 'after')
    assert.equal(await hasTab(page), false)
    await page.evaluate(() => window.ed.tiptap.commands.focus('end'))
    await settle(page)
    await page.keyboard.press('Shift+Tab')
    assert.equal(await activeId(page), 'before')
  })

  await check(`${pass.name}: Shift-Enter makes a line break inside the paragraph`, async () => {
    await mount(page, [{ type: 'paragraph' }])
    await page.evaluate(() => window.ed.tiptap.commands.focus('end'))
    await page.keyboard.type('a')
    await press(page, keysOf('lineBreak'), isMac)
    await page.keyboard.type('b')
    const blocks = await json(page)
    assert.equal(blocks.length, 1, 'still one paragraph')
    assert.ok(blocks[0].content.some((n) => n.type === 'hardBreak'))
  })

  // Only on the real system: a browser forced to look like another system keeps its own native keys (Chromium on Linux bolds on Ctrl+B by itself).
  if (pass.name === 'native') await check(`native: the other system's modifier does NOT do the formatting (no accidental double binding)`, async () => {
    await mount(page)
    const wrong = isMac ? 'Control' : 'Meta'
    await page.keyboard.down(wrong)
    await page.keyboard.press('b')
    await page.keyboard.up(wrong)
    assert.equal(await active(page, 'bold'), false)
  })

  await check(`${pass.name}: every shortcut in the list was pressed by a test above`, async () => {
    // A new entry in DEFAULT_SHORTCUTS needs a test here, so the table in the docs cannot promise a key nobody tried.
    const tested = new Set(['bold', 'italic', 'underline', 'strike', 'code', 'alignLeft', 'alignCenter', 'alignRight', 'alignDistribute', 'heading1', 'heading2', 'heading3', 'heading4', 'heading5', 'heading6', 'bulletList', 'orderedList', 'blockquote', 'undo', 'redo', 'tab', 'untab', 'lineBreak'])
    assert.deepEqual(shortcuts.map((s) => s.id).filter((id) => !tested.has(id)), [])
  })

  await check(`${pass.name}: no page errors`, async () => assert.deepEqual(errors, []))
  await context.close()
}

await browser.close()
if (state.failures) {
  console.log(`\n${state.failures} failing`)
  process.exit(1)
}
console.log('\nshortcut browser checks passed')
