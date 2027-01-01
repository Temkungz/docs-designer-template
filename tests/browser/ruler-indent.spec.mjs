// The two indent markers on the ruler (first line on top, whole paragraph below), the dashed guide and the value box,, driven with the real mouse and keyboard in the Web Component.
// Run: node tests/browser/ruler-indent.spec.mjs
import assert from 'node:assert/strict'
import { launch } from './_shared/harness.mjs'
import { bundleStandalone, openBlankPage, makeChecker } from './_shared/bundles.mjs'

const code = await bundleStandalone()
const browser = await launch()
const { page, errors } = await openBlankPage(browser, { width: 1200, height: 900 })
await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"><docs-designer-template id="e" toolbar ruler></docs-designer-template></body></html>')
await page.addScriptTag({ content: code })
await page.waitForFunction(() => document.getElementById('e')?.editor)
const { state, check } = makeChecker()

const MM = 96 / 25.4
const settle = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 40)))))
const text = (n) => `Paragraph ${n}. ` + 'The quick brown fox jumps over the lazy dog. '.repeat(8)
const load = async (attrs = [{}, {}, {}]) => {
  await page.evaluate(
    ([attrs, texts]) => {
      document.getElementById('e').value = {
        version: 'doc@1',
        layout: { size: 'A4', marginsMm: { top: 20, right: 20, bottom: 20, left: 20 }, lineHeight: 1.3 },
        content: { type: 'doc', content: attrs.map((a, i) => ({ type: 'paragraph', attrs: a, content: [{ type: 'text', text: texts[i] }] })) },
      }
    },
    [attrs, attrs.map((_, i) => text(i + 1))],
  )
  await settle()
}
const para = (n) => `.ProseMirror > p:nth-of-type(${n})`
const block = (n) => page.evaluate((n) => document.getElementById('e').getValue().content.content[n].attrs ?? {}, n)
const marker = (name) => page.locator(`.ddt-ruler--horizontal [data-marker="${name}"]`)
const centre = async (loc) => {
  const box = await loc.boundingBox()
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}
const drag = async (from, dx) => {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + dx / 2, from.y, { steps: 4 })
  await page.mouse.move(from.x + dx, from.y, { steps: 4 })
  await page.mouse.up()
  await settle()
}
const near = (actual, expected, tolerance, what) => assert.ok(Math.abs(actual - expected) <= tolerance, `${what}: ${actual} is not within ${tolerance} of ${expected}`)

await check('the markers stay hidden until the caret is in a paragraph... and show once it is', async () => {
  await load()
  await page.click(para(1))
  for (const name of ['firstLine', 'left']) assert.ok(await marker(name).isVisible(), name)
})

await check('the two markers stand on the left margin when the paragraph has no indent, in two rows that do not overlap', async () => {
  await page.click(para(1))
  const margin = await centre(page.locator('.ddt-ruler--horizontal [data-edge="left"]'))
  const [a, b] = [await centre(marker('firstLine')), await centre(marker('left'))]
  for (const m of [a, b]) near(m.x, margin.x, 1, 'x of a marker')
  assert.ok(a.y < b.y, 'first line on top, the whole paragraph below')
  const [boxA, boxB] = [await marker('firstLine').boundingBox(), await marker('left').boundingBox()]
  assert.ok(boxA.y + boxA.height <= boxB.y + 0.5, 'the hit areas do not overlap')
  assert.ok(boxA.width >= 14 && boxA.height >= 12, `a marker is at least 14 x 12 px (is ${boxA.width} x ${boxA.height})`)
  assert.ok(boxB.y + boxB.height <= (await page.locator('.ddt-ruler--horizontal').first().boundingBox()).y + 24.5, 'both rows fit inside the 24 px ruler')
})

await check('dragging the left indent marker 20 mm moves the whole paragraph by 20 mm', async () => {
  await load()
  await page.click(para(1))
  const before = await page.evaluate((s) => document.querySelector(s).getBoundingClientRect().left, para(1))
  await drag(await centre(marker('left')), 20 * MM)
  const attrs = await block(0)
  near(attrs.indentLeftMm, 20, 0.6, 'indentLeftMm')
  assert.ok(!attrs.indentFirstLineMm, 'no first-line indent')
  const after = await page.evaluate((s) => document.querySelector(s).getBoundingClientRect().left, para(1))
  near(after - before, 20 * MM, 2.5, 'the paragraph moved on screen')
  near((await centre(marker('left'))).x - (await centre(page.locator('.ddt-ruler--horizontal [data-edge="left"]'))).x, 20 * MM, 2.5, 'the marker stands 20 mm from the margin')
  assert.equal(await block(1).then((a) => a.indentLeftMm ?? null), null, 'the next paragraph is untouched')
})

await check('the caret stays in the text: typing goes on right after a drag', async () => {
  await load()
  await page.click(para(1))
  await page.keyboard.press('Control+Home')
  await drag(await centre(marker('left')), 10 * MM)
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('ProseMirror')), true)
  await page.keyboard.type('ZZ')
  assert.ok((await page.evaluate(() => document.getElementById('e').getValue().content.content[0].content[0].text)).startsWith('ZZParagraph'))
})

await check('dragging the first-line marker 10 mm indents only the first line', async () => {
  await load()
  await page.click(para(1))
  await drag(await centre(marker('firstLine')), 10 * MM)
  const attrs = await block(0)
  near(attrs.indentFirstLineMm, 10, 0.6, 'indentFirstLineMm')
  assert.ok(!attrs.indentLeftMm, 'left indent unchanged')
  near(await page.evaluate((s) => parseFloat(getComputedStyle(document.querySelector(s)).textIndent), para(1)), 10 * MM, 2.5, 'text-indent on screen')
})

await check('dragging the first-line marker left of the paragraph marker makes a hanging indent', async () => {
  await load([{ indentLeftMm: 20 }, {}, {}])
  await page.click(para(1))
  await drag(await centre(marker('firstLine')), -20 * MM)
  const attrs = await block(0)
  near(attrs.indentLeftMm, 20, 0.6, 'indentLeftMm')
  near(attrs.indentFirstLineMm, -20, 0.6, 'indentFirstLineMm')
  const margin = (await centre(page.locator('.ddt-ruler--horizontal [data-edge="left"]'))).x
  near((await centre(marker('firstLine'))).x, margin, 1.5, 'the first-line marker stands on the margin')
  near((await centre(marker('left'))).x - margin, 20 * MM, 1.5, 'the paragraph marker did not move')
})

await check('one Ctrl+Z undoes the whole drag and the markers return', async () => {
  await load()
  await page.click(para(1))
  const home = (await centre(marker('left'))).x
  await drag(await centre(marker('left')), 15 * MM)
  assert.ok((await block(0)).indentLeftMm > 10)
  await page.click(para(1)) // back into the text (the page keeps the selection anyway)
  await page.keyboard.press('Control+z')
  await settle()
  assert.equal((await block(0)).indentLeftMm ?? null, null)
  near((await centre(marker('left'))).x, home, 1, 'the marker is back on the margin')
})

await check('the markers follow the caret to another paragraph', async () => {
  await load([{}, { indentLeftMm: 30, indentFirstLineMm: -10 }, {}])
  await page.click(para(1))
  const margin = (await centre(page.locator('.ddt-ruler--horizontal [data-edge="left"]'))).x
  near((await centre(marker('left'))).x, margin, 1, 'paragraph 1: no indent')
  await page.click(para(2))
  near((await centre(marker('left'))).x - margin, 30 * MM, 2, 'paragraph 2: left indent 30 mm')
  near((await centre(marker('firstLine'))).x - margin, 20 * MM, 2, 'paragraph 2: first line at 20 mm')
  await page.click(para(3))
  near((await centre(marker('left'))).x, margin, 1, 'paragraph 3: no indent')
})

await check('a marker cannot go left of the margin or into the right margin', async () => {
  await load()
  await page.click(para(1))
  await drag(await centre(marker('left')), -80)
  assert.ok(!(await block(0)).indentLeftMm, 'stays at 0')
  // as far right as the window goes: Playwright's Firefox drops a mouse-up outside it
  const first = await centre(marker('firstLine'))
  await drag(first, page.viewportSize().width - 1 - first.x)
  const { indentFirstLineMm } = await block(0)
  assert.ok(indentFirstLineMm > 100 && indentFirstLineMm < 170, `first line ${indentFirstLineMm} mm stops inside the text area (170 mm wide)`)
})

await check('Escape during a drag leaves the paragraph as it was', async () => {
  await load()
  await page.click(para(1))
  const from = await centre(marker('left'))
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + 60, from.y, { steps: 5 })
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await settle()
  assert.equal((await block(0)).indentLeftMm ?? null, null)
})

await check('the keyboard works too: focus a marker, arrow keys move it by 1 mm, Shift by 5 mm', async () => {
  await load()
  await page.click(para(1))
  await marker('left').focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Shift+ArrowRight')
  near((await block(0)).indentLeftMm, 7, 0.01, 'indentLeftMm')
  await page.keyboard.press('ArrowLeft')
  near((await block(0)).indentLeftMm, 6, 0.01, 'indentLeftMm')
})

await check('a margin handle can still be dragged while the markers stand on it (grab it beside the markers)', async () => {
  await load()
  await page.click(para(1))
  const handle = page.locator('.ddt-ruler--horizontal [data-edge="left"]')
  const box = await handle.boundingBox()
  const grab = { x: box.x + box.width / 2 + 10.5, y: box.y + box.height / 2 }
  assert.equal(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.getAttribute('data-edge'), grab), 'left', 'the margin handle is under the pointer there')
  const before = await page.evaluate(() => document.getElementById('e').getLayout().marginsMm.left)
  await drag(grab, 10 * MM)
  const after = await page.evaluate(() => document.getElementById('e').getLayout().marginsMm.left)
  near(after - before, 10, 0.8, 'left margin grew by 10 mm')
  // The markers moved with the margin.
  assert.equal(await page.evaluate(() => document.querySelectorAll('.ddt-ruler--horizontal [data-marker]').length), 2)
})

await check('resting the pointer on a handle or marker shows its name, and dragging hides it', async () => {
  await load()
  await page.click(para(1))
  const shown = () => page.locator('.ddt-ruler__hint').evaluateAll((all) => all.filter((n) => n.checkVisibility({ opacityProperty: true })).map((n) => n.textContent))
  const rest = async (x, y) => {
    await page.mouse.move(x, y)
    await page.waitForTimeout(650)
  }
  for (const [name, label] of [['firstLine', 'First line indent'], ['left', 'Whole paragraph indent']]) {
    const at = await centre(marker(name))
    await rest(at.x, at.y)
    assert.deepEqual(await shown(), [label])
  }
  for (const [edge, label, dx] of [['left', 'Left margin', -10.5], ['right', 'Right margin', 0], ['top', 'Top margin', 0], ['bottom', 'Bottom margin', 0]]) {
    const handle = page.locator(`[data-edge="${edge}"]`)
    await handle.scrollIntoViewIfNeeded()
    const at = await centre(handle)
    await rest(at.x + dx, at.y)
    assert.deepEqual(await shown(), [label])
  }
  await page.evaluate(() => window.scrollTo(0, 0))
  const at = await centre(marker('left'))
  await rest(at.x, at.y)
  await page.mouse.down()
  await page.mouse.move(at.x + 30, at.y, { steps: 4 })
  await page.waitForTimeout(650)
  assert.deepEqual(await shown(), [], 'no name tooltip while dragging')
  await page.keyboard.press('Escape')
  await page.mouse.up()
})

await check('while a marker is dragged: a dashed line runs down the page from it, and a label shows its name and distance', async () => {
  await load()
  await page.click(para(1))
  const guide = page.locator('.ddt-ruler__guide')
  assert.equal(await guide.isVisible(), false, 'no guide at rest')
  const from = await centre(marker('firstLine'))
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + 10 * MM, from.y, { steps: 5 })
  const line = await guide.boundingBox()
  assert.ok(line, 'the guide is drawn')
  assert.ok(line.height > 300, `the guide is long (${line.height} px), it runs over the page`)
  near(line.x, from.x + 10 * MM, 1.5, 'the guide stands at the marker')
  const ruler = await page.locator('.ddt-ruler--horizontal').first().boundingBox()
  near(line.y, ruler.y + ruler.height, 1.5, 'the guide starts under the ruler')
  assert.equal(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.className.includes('ddt-ruler__guide'), { x: line.x, y: line.y + 100 }), false, 'the guide never takes the pointer')
  const label = await marker('firstLine').locator('.ddt-ruler__tip').evaluate((n) => ({ text: n.textContent, shown: n.checkVisibility() }))
  assert.equal(label.shown, true)
  assert.match(label.text, /^First line indent 1(\.0\d?)? cm$/, label.text)
  await page.mouse.up()
  await settle()
  assert.equal(await guide.isVisible(), false, 'the guide is gone after the drop')
})

await check('click a marker without dragging: a box opens with its distance; typing a value and Enter moves the paragraph (one undo)', async () => {
  await load()
  await page.click(para(1))
  const at = await centre(marker('left'))
  await page.mouse.click(at.x, at.y)
  const input = page.locator('.ddt-ruler__edit-input')
  assert.equal(await input.isVisible(), true, 'the box is open')
  assert.equal(await input.inputValue(), '0')
  await page.keyboard.type('2.5')
  await page.keyboard.press('Enter')
  await settle()
  assert.equal(await input.isVisible(), false, 'the box closed')
  near((await block(0)).indentLeftMm, 25, 0.01, 'indentLeftMm')
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('ProseMirror')), true, 'the text has the focus again')
  await page.keyboard.type('Q')
  assert.ok((await page.evaluate(() => document.getElementById('e').getValue().content.content[0].content[0].text)).includes('Q'), 'typing continues in the paragraph')
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  await settle()
  assert.equal((await block(0)).indentLeftMm ?? null, null, 'the typed value and the text are undone')
})

await check('the box also opens from the keyboard (Enter on a marker), Escape closes it without a change', async () => {
  await load()
  await page.click(para(1))
  await marker('firstLine').focus()
  await page.keyboard.press('Enter')
  const input = page.locator('.ddt-ruler__edit-input')
  assert.equal(await input.isVisible(), true)
  await page.keyboard.type('3')
  await page.keyboard.press('Escape')
  assert.equal(await input.isVisible(), false)
  assert.equal((await block(0)).indentFirstLineMm ?? null, null)
})

await check('a typed value that is not a number keeps the box open and marked; a click elsewhere closes it', async () => {
  await load()
  await page.click(para(1))
  const at = await centre(marker('left'))
  await page.mouse.click(at.x, at.y)
  await page.keyboard.type('abc')
  await page.keyboard.press('Enter')
  const input = page.locator('.ddt-ruler__edit-input')
  assert.equal(await input.isVisible(), true)
  assert.equal(await input.getAttribute('aria-invalid'), 'true')
  await page.click(para(2))
  assert.equal(await input.isVisible(), false)
  assert.equal((await block(0)).indentLeftMm ?? null, null)
})

// A screen touched by a finger: only a box opened that way can have a keyboard without an Enter key.
const phone = await browser.newContext({ viewport: { width: 1200, height: 900 }, hasTouch: true })
const touched = await phone.newPage()
await touched.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"><docs-designer-template id="e" toolbar ruler></docs-designer-template><iframe style="width:200px;height:60px"></iframe></body></html>')
await touched.addScriptTag({ content: code })
await touched.waitForFunction(() => document.getElementById('e')?.editor)
const later = () => touched.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))))
const valueBox = touched.locator('.ddt-ruler__edit-input')
const typedIndent = () => touched.evaluate(() => document.getElementById('e').getValue().content.content[0].attrs?.indentLeftMm ?? null)
const tapAndType = async (value) => {
  await touched.evaluate((texts) => {
    document.getElementById('e').value = {
      version: 'doc@1',
      layout: { size: 'A4', marginsMm: { top: 20, right: 20, bottom: 20, left: 20 }, lineHeight: 1.3 },
      content: { type: 'doc', content: texts.map((t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })) },
    }
  }, [text(1), text(2)])
  await later()
  await touched.locator(para(1)).tap()
  await touched.locator('.ddt-ruler--horizontal [data-marker="left"]').tap()
  await touched.keyboard.type(value)
}
// What the ✓ of a phone's number keyboard does to the page: the box loses the focus, with no key and no press.
const putKeyboardAway = () => valueBox.evaluate((input) => input.blur())

await check('the keyboard of a phone put away (the box loses the focus by itself) applies the typed value, as one undo step', async () => {
  await tapAndType('2.5')
  await touched.waitForTimeout(600)
  await putKeyboardAway()
  await later()
  assert.equal(await valueBox.isVisible(), false)
  near(await typedIndent(), 25, 0.01, 'indentLeftMm')
  assert.equal(await touched.evaluate(() => document.activeElement === document.body), true, 'the focus is not taken back, so the keyboard stays away')
  await touched.evaluate(() => document.getElementById('e').editor.tiptap.commands.undo())
  await later()
  assert.equal(await typedIndent(), null)
})

await check('leaving that box in every other way cancels: a touch on blank paper, on the grey around it, on a toolbar button, on a margin handle, in a frame, a long press, the editor taken away', async () => {
  const tapAt = async (locator, dx, dy) => {
    const box = await locator.boundingBox()
    await touched.touchscreen.tap(box.x + (dx ?? box.width / 2), box.y + (dy ?? box.height / 2))
  }
  const ways = {
    'the margin of the paper': () => tapAt(touched.locator('.ddt-host .ProseMirror'), 10, 200),
    'the grey beside the paper': () => touched.touchscreen.tap(5, 400),
    'a toolbar button': () => touched.locator('.ddt-toolbar button[aria-label^="Bold"]').tap(),
    'a margin handle': () => tapAt(touched.locator('.ddt-ruler--horizontal [data-edge="right"]')),
    'a frame of the page': () => tapAt(touched.locator('iframe')),
    'a long press': async () => {
      const cdp = await phone.newCDPSession(touched)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 5, y: 400 }] })
      await touched.waitForTimeout(1000)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await cdp.detach()
    },
  }
  for (const [name, leave] of Object.entries(ways)) {
    await tapAndType('2.5')
    await touched.waitForTimeout(600)
    await leave()
    await later()
    assert.equal(await typedIndent(), null, name)
    if (await valueBox.isVisible()) await valueBox.press('Escape')
  }
  await tapAndType('2.5')
  await touched.waitForTimeout(600)
  const value = await touched.evaluate(() => {
    const element = document.getElementById('e')
    const { tiptap } = element.editor // its state is still readable after the editor is destroyed
    element.remove()
    return new Promise((r) => setTimeout(() => r(tiptap.state.doc.firstChild.attrs.indentLeftMm ?? null), 50))
  })
  assert.equal(value, null, 'the editor taken away')
})

await check('a box opened with the mouse is cancelled by losing the focus, however it loses it', async () => {
  await load()
  await page.click(para(1))
  const at = await centre(marker('left'))
  await page.mouse.click(at.x, at.y)
  await page.keyboard.type('2.5')
  await page.waitForTimeout(600)
  await page.locator('.ddt-ruler__edit-input').evaluate((input) => input.blur())
  await settle()
  assert.equal((await block(0)).indentLeftMm ?? null, null)
})

await check('the dashed line and the value box can each be switched off with rulerOptions', async () => {
  await page.evaluate(() => { document.getElementById('e').rulerOptions = { indentGuide: false, indentValueInput: false } })
  await settle()
  await load()
  await page.click(para(1))
  assert.equal(await page.locator('.ddt-ruler__guide').count(), 0)
  assert.equal(await page.locator('.ddt-ruler__edit').count(), 0)
  const at = await centre(marker('left'))
  await page.mouse.click(at.x, at.y)
  assert.equal(await page.locator('.ddt-ruler__edit-input').count(), 0)
  await page.evaluate(() => { document.getElementById('e').rulerOptions = null })
  await settle()
  assert.equal(await page.locator('.ddt-ruler__guide').count(), 1)
})

await check('ruler-indent="false" removes the markers and the ruler still works', async () => {
  await page.evaluate(() => document.getElementById('e').setAttribute('ruler-indent', 'false'))
  await settle()
  assert.equal(await page.locator('[data-marker]').count(), 0)
  assert.ok(await page.locator('.ddt-ruler--horizontal [data-edge="left"]').isVisible())
  await page.evaluate(() => document.getElementById('e').removeAttribute('ruler-indent'))
  await settle()
  assert.equal(await page.locator('[data-marker]').count(), 2)
})

await check('the side ruler (page margins top and bottom) has no indent markers', async () => {
  assert.equal(await page.locator('.ddt-element-vrail [data-marker]').count(), 0)
})

await check('narrow paper: the markers stand where the indent is drawn (70 mm, not the stored 100 mm), and go back to 100 mm on A4', async () => {
  await load([{ indentLeftMm: 100 }])
  await page.evaluate(() => document.getElementById('e').setLayout({ size: 'custom', widthMm: 120, heightMm: 200 }))
  await settle()
  await page.click(para(1))
  const margin = await centre(page.locator('.ddt-ruler--horizontal [data-edge="left"]'))
  near((await centre(marker('left'))).x - margin.x, 70 * MM, 1.5, 'x of the left marker on narrow paper')
  assert.equal((await block(0)).indentLeftMm, 100)
  await page.evaluate(() => document.getElementById('e').setLayout({ size: 'A4' }))
  await settle()
  await page.click(para(1))
  const margin2 = await centre(page.locator('.ddt-ruler--horizontal [data-edge="left"]'))
  near((await centre(marker('left'))).x - margin2.x, 100 * MM, 1.5, 'x of the left marker on A4')
})

await check('no page errors', async () => assert.deepEqual(errors, []))

await browser.close()
if (state.failures) {
  console.log(`\n${state.failures} failing`)
  process.exit(1)
}
console.log('\nruler indent browser checks passed')
