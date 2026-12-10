// The low-severity findings of the v0.8.0 test pass that need a real browser. Run: node tests/browser/audit-low.spec.mjs
import assert from 'node:assert/strict'
import { launch } from './_shared/harness.mjs'
import { bundleStandalone, openBlankPage, makeChecker } from './_shared/bundles.mjs'

const browser = await launch()
const { page, errors } = await openBlankPage(browser)
await page.addScriptTag({ content: await bundleStandalone() })
const { state, check } = makeChecker()
const settle = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))))

const p = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })
const doc = {
  version: 'doc@1',
  layout: { size: 'A4', marginsMm: { top: 25, right: 25, bottom: 25, left: 25 }, lineHeight: 1.3 },
  content: {
    type: 'doc',
    content: [
      p('plain paragraph'),
      ...[1, 2, 3, 4, 5, 6].map((level) => ({ type: 'heading', attrs: { level }, content: [{ type: 'text', text: `heading ${level}` }] })),
      { type: 'bulletList', content: [{ type: 'listItem', content: [p('in a list')] }] },
      { type: 'blockquote', content: [p('in a quote')] },
      { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [p('in a table')] }] }] },
    ],
  },
}

await page.evaluate((doc) => {
  const el = document.createElement('docs-designer-template')
  el.setAttribute('toolbar', '')
  el.setAttribute('ruler', '')
  document.getElementById('app').append(el)
  el.value = doc
  window.el = el
}, doc)
await settle()

const caretIn = async (text) => {
  await page.evaluate((text) => {
    const t = window.el.editor.tiptap
    let at = 0
    t.state.doc.descendants((node, pos) => {
      if (node.isText && node.text === text) at = pos + 1
    })
    t.chain().focus().setTextSelection(at).run()
  }, text)
  await settle()
}
const trigger = (label) => page.locator(`.ddt-toolbar button[aria-label="${label}"]`)
const focused = () => page.evaluate(() => document.activeElement.textContent.trim())

await check('B1: headings are graded, none smaller than body text, and each size has a CSS property', async () => {
  const sizes = () =>
    page.evaluate(() => ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'].map((tag) => parseFloat(getComputedStyle(document.querySelector(`.ProseMirror > ${tag}`)).fontSize)))
  const [body, ...headings] = await sizes()
  for (let i = 1; i < headings.length; i++) assert.ok(headings[i] < headings[i - 1], `H${i + 1} (${headings[i]}) is not smaller than H${i} (${headings[i - 1]})`)
  assert.ok(headings[5] >= body - 0.01, `H6 (${headings[5]}) is smaller than body text (${body})`)
  const margins = await page.evaluate(() => [4, 5, 6].map((n) => getComputedStyle(document.querySelector(`.ProseMirror > h${n}`)).marginTop))
  assert.deepEqual(margins, ['0px', '0px', '0px'], 'H4-H6 keep the browser margins')
  await page.evaluate(() => {
    for (let n = 1; n <= 6; n++) window.el.style.setProperty(`--ddt-h${n}-size`, '40px')
  })
  assert.deepEqual((await sizes()).slice(1), Array(6).fill(40))
  await page.evaluate(() => window.el.removeAttribute('style'))
})

await check('B3: pressing Increase indent again and again keeps the paragraph on the paper', async () => {
  await caretIn('plain paragraph')
  for (let i = 0; i < 20; i++) await trigger('Increase indent').click()
  await settle()
  const seen = await page.evaluate(() => {
    const block = document.querySelector('.ProseMirror > p').getBoundingClientRect()
    return { left: window.el.getParagraphIndent().leftMm, width: block.width }
  })
  assert.equal(seen.left, 150, '160 mm of text area minus 10 mm of room for text')
  assert.ok(seen.width > 30, `the paragraph is ${seen.width}px wide`)
  await page.evaluate(() => window.el.editor.tiptap.commands.unsetParagraphIndent())
})

await check('B5: the indent markers are hidden in lists, quotes and tables, and come back in a plain paragraph', async () => {
  const hidden = () => page.evaluate(() => [...document.querySelectorAll('.ddt-ruler__indent')].map((n) => n.hidden))
  await caretIn('plain paragraph')
  assert.deepEqual(await hidden(), [false, false])
  for (const text of ['in a list', 'in a quote', 'in a table']) {
    await caretIn(text)
    assert.deepEqual(await hidden(), [true, true], `markers shown ${text}`)
    await caretIn('plain paragraph')
    assert.deepEqual(await hidden(), [false, false], `markers did not come back after ${text}`)
  }
})

await check('B9: ArrowUp in a menu opened with the mouse goes to the last entry', async () => {
  await caretIn('plain paragraph')
  await trigger('Font size').click()
  await page.keyboard.press('ArrowUp')
  const last = await page.evaluate(() => {
    const items = [...document.activeElement.closest('[role="menu"]').querySelectorAll('.ddt-tb-item:not(:disabled)')]
    return items.indexOf(document.activeElement) === items.length - 1
  })
  assert.ok(last, `focus is on "${await focused()}"`)
  await page.keyboard.press('Escape')
})

await check('B12: Enter or Space on a menu button moves the focus into the menu', async () => {
  for (const key of ['Enter', 'Space']) {
    await trigger('Font size').focus()
    await page.keyboard.press(key)
    const first = await page.evaluate(() => document.activeElement === document.activeElement.closest('[role="menu"]')?.querySelector('.ddt-tb-item:not(:disabled)'))
    assert.ok(first, `${key}: focus did not move to the first entry`)
    await page.keyboard.press('Escape')
  }
})

await check('B12: a menu closes when the focus leaves it, and stays open while moving inside it', async () => {
  const open = () => page.evaluate(() => [...document.querySelectorAll('.ddt-tb-panel')].filter((n) => !n.hidden).length)
  await trigger('Page margins').click()
  await page.getByRole('menuitemradio', { name: 'Custom' }).click()
  assert.equal(await open(), 1)
  await page.keyboard.press('Tab')
  assert.equal(await open(), 1, 'Tab from one margin field to the next closed the menu')
  await page.locator('.ddt-tb-panel:not([hidden]) .ddt-tb-field span').first().click()
  assert.equal(await open(), 1, 'a click on a field caption closed the menu')
  await page.evaluate(() => {
    const outside = document.createElement('input')
    outside.id = 'outside'
    document.body.append(outside)
  })
  await page.locator('.ddt-tb-panel:not([hidden]) input').last().focus()
  await page.keyboard.press('Tab')
  assert.equal(await open(), 0, 'the menu is still open')
  await page.evaluate(() => document.getElementById('outside').remove())
})

await check('B12: the editor textbox has a name and says it is multiline, also after view / edit and spell check changes', async () => {
  const attrs = () => page.evaluate(() => ['role', 'aria-label', 'aria-multiline'].map((n) => document.querySelector('.ProseMirror').getAttribute(n)))
  assert.deepEqual(await attrs(), ['textbox', 'Document editor', 'true'])
  await page.evaluate(() => {
    window.el.mode = 'view'
    window.el.mode = 'edit'
    window.el.setSpellcheck(true)
    window.el.setSpellcheck(false)
  })
  assert.deepEqual(await attrs(), ['textbox', 'Document editor', 'true'])
  await page.evaluate(() => window.el.setAttribute('editor-label', 'เนื้อหาสัญญา'))
  await settle()
  assert.deepEqual(await attrs(), ['textbox', 'เนื้อหาสัญญา', 'true'])
})

await check('B10: a custom field shows the value in use after Enter or after leaving it', async () => {
  const field = () => page.locator('.ddt-tb-panel:not([hidden]) input').first()
  // Leave no menu open from the check above (a second click would close it).
  await page.keyboard.press('Escape')
  await trigger('Page margins').click()
  await page.getByRole('menuitemradio', { name: 'Custom' }).click()
  await field().fill('999')
  await field().press('Enter')
  assert.equal(await field().inputValue(), '60')
  await field().fill('')
  await page.locator('.ddt-tb-panel:not([hidden]) input').nth(1).focus()
  assert.equal(await field().inputValue(), '60', 'an emptied field does not show the margin in use')
  await page.keyboard.press('Escape')
})

await check('B14: layoutchange fires only when the layout changes', async () => {
  const fired = await page.evaluate(() => {
    let n = 0
    window.el.addEventListener('layoutchange', () => n++)
    window.el.setLayout({ lineHeight: 1.5 })
    window.el.setLayout({ lineHeight: 1.5 })
    window.el.setLayout({ marginsMm: window.el.getLayout().marginsMm })
    return n
  })
  assert.equal(fired, 1)
})

await check('no page errors', async () => {
  assert.deepEqual(errors, [])
})

await browser.close()
if (state.failures) {
  console.log(`\n${state.failures} failing`)
  process.exit(1)
}
console.log('\naudit-low browser checks passed')
