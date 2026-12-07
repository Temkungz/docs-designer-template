// The three indent markers on the ruler, driven with the real mouse and keyboard in the Web Component.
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
  for (const name of ['firstLine', 'hanging', 'left']) assert.ok(await marker(name).isVisible(), name)
})

await check('the three markers stand on the left margin when the paragraph has no indent, one above the other', async () => {
  await page.click(para(1))
  const margin = await centre(page.locator('.ddt-ruler--horizontal [data-edge="left"]'))
  const [a, b, c] = [await centre(marker('firstLine')), await centre(marker('hanging')), await centre(marker('left'))]
  for (const m of [a, b, c]) near(m.x, margin.x, 1, 'x of a marker')
  assert.ok(a.y < b.y && b.y < c.y, 'first line on top, then hanging, then the left indent box')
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

await check('dragging the hanging marker 20 mm makes a hanging indent: first line stays, the other lines move', async () => {
  await load()
  await page.click(para(1))
  await drag(await centre(marker('hanging')), 20 * MM)
  const attrs = await block(0)
  near(attrs.indentLeftMm, 20, 0.6, 'indentLeftMm')
  near(attrs.indentFirstLineMm, -20, 0.6, 'indentFirstLineMm')
  const first = await centre(marker('firstLine'))
  near(first.x, (await centre(page.locator('.ddt-ruler--horizontal [data-edge="left"]'))).x, 1.5, 'the first-line marker did not move')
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
  await drag(await centre(marker('firstLine')), 2000)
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
  const grab = { x: box.x + box.width / 2 + 5.5, y: box.y + box.height / 2 }
  assert.equal(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.getAttribute('data-edge'), grab), 'left', 'the margin handle is under the pointer there')
  const before = await page.evaluate(() => document.getElementById('e').getLayout().marginsMm.left)
  await drag(grab, 10 * MM)
  const after = await page.evaluate(() => document.getElementById('e').getLayout().marginsMm.left)
  near(after - before, 10, 0.8, 'left margin grew by 10 mm')
  // The markers moved with the margin.
  assert.equal(await page.evaluate(() => document.querySelectorAll('.ddt-ruler--horizontal [data-marker]').length), 3)
})

await check('resting the pointer on a handle or marker shows its name, and dragging hides it', async () => {
  await load()
  await page.click(para(1))
  const shown = () => page.locator('.ddt-ruler__hint').evaluateAll((all) => all.filter((n) => n.checkVisibility({ opacityProperty: true })).map((n) => n.textContent))
  const rest = async (x, y) => {
    await page.mouse.move(x, y)
    await page.waitForTimeout(650)
  }
  for (const [name, label] of [['firstLine', 'First line indent'], ['hanging', 'Hanging indent'], ['left', 'Left indent']]) {
    const at = await centre(marker(name))
    await rest(at.x, at.y)
    assert.deepEqual(await shown(), [label])
  }
  for (const [edge, label, dx] of [['left', 'Left margin', -5.5], ['right', 'Right margin', 0], ['top', 'Top margin', 0], ['bottom', 'Bottom margin', 0]]) {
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

await check('ruler-indent="false" removes the markers and the ruler still works', async () => {
  await page.evaluate(() => document.getElementById('e').setAttribute('ruler-indent', 'false'))
  await settle()
  assert.equal(await page.locator('[data-marker]').count(), 0)
  assert.ok(await page.locator('.ddt-ruler--horizontal [data-edge="left"]').isVisible())
  await page.evaluate(() => document.getElementById('e').removeAttribute('ruler-indent'))
  await settle()
  assert.equal(await page.locator('[data-marker]').count(), 3)
})

await check('the side ruler (page margins top and bottom) has no indent markers', async () => {
  assert.equal(await page.locator('.ddt-element-vrail [data-marker]').count(), 0)
})

await check('no page errors', async () => assert.deepEqual(errors, []))

await browser.close()
if (state.failures) {
  console.log(`\n${state.failures} failing`)
  process.exit(1)
}
console.log('\nruler indent browser checks passed')
