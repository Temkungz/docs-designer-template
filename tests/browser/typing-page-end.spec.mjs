// Typing at the end of a page: which lines move to the next page, keystroke by keystroke, as a person sees it.
// Run: node tests/browser/typing-page-end.spec.mjs
import assert from 'node:assert/strict'
import { launch } from './_shared/harness.mjs'
import { bundleStandalone, openBlankPage, makeChecker } from './_shared/bundles.mjs'

const browser = await launch()
const { page, errors } = await openBlankPage(browser)
await page.addScriptTag({ content: await bundleStandalone() })
const { state, check } = makeChecker()

const p = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })
const heading = (text) => ({ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text }] })
const list = (text) => ({ type: 'bulletList', content: [{ type: 'listItem', content: [p(text)] }] })
const fillers = (n) => Array.from({ length: n }, (_, i) => p('filler ' + i))
const settle = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))))

/** Loads the blocks into a new editor and puts the caret at the end. */
async function open(blocks, layout = {}) {
  await page.evaluate(
    ({ blocks, layout }) => {
      const app = document.getElementById('app')
      app.textContent = ''
      const el = document.createElement('docs-designer-template')
      el.setAttribute('toolbar', '')
      app.append(el)
      el.value = { layout, content: { type: 'doc', content: blocks } }
    },
    { blocks, layout },
  )
  await settle()
  await page.click('.ProseMirror p >> nth=0')
  await page.evaluate(() => document.querySelector('docs-designer-template').editor.tiptap.commands.focus('end'))
  await settle()
}

/** The text of every visual line, grouped by page. */
const pages = () =>
  page.evaluate(() => {
    const pm = document.querySelector('.ProseMirror')
    const breaks = [...pm.querySelectorAll('.ddt-pagebreak')]
    const out = [[]]
    let top = null
    const walker = document.createTreeWalker(pm, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.parentElement.closest('.ddt-pagebreak')) continue
      const sheet = breaks.filter((b) => b.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING).length
      for (let i = 0; i < node.length; i++) {
        const range = document.createRange()
        range.setStart(node, i)
        range.setEnd(node, i + 1)
        const rect = range.getClientRects()[0]
        if (!rect || !rect.width) continue
        while (out.length <= sheet) out.push([])
        const lines = out[sheet]
        if (top === null || Math.abs(rect.top - top) > 5 || lines.length === 0) {
          lines.push('')
          top = rect.top
        }
        lines[lines.length - 1] += node.data[i]
      }
    }
    return out
  })

/** How many one-line paragraphs fill the first page. */
let perPage = 0
for (let n = 25; !perPage && n < 80; n++) {
  await open(fillers(n))
  if ((await pages()).length > 1) perPage = n - 1
}
assert.ok(perPage > 25, 'could not fill a page')

/** The start of each line of page 1: typing may lengthen a line, it must not change where the earlier ones begin. */
const starts = (lines) => lines.map((line) => line.slice(0, 8))

/** Types word by word until something is on page 2; returns page 1 as it was before that word, and both pages after it. */
async function typeToNextPage(word) {
  let before = await pages()
  assert.equal(before.length, 1, 'the page was already full')
  for (let i = 0; i < 120; i++) {
    await page.keyboard.type(word(i))
    await settle()
    const after = await pages()
    if (after.length > 1) return { before: before[0], after }
    before = after
  }
  throw new Error('typing never reached page 2')
}

const CASES = {
  'a one-line paragraph on the last line that wraps': { blocks: [...fillers(perPage - 1), p('start ')], word: (i) => `word${i} ` },
  'a long paragraph that ends on the last line': { blocks: [...fillers(perPage - 4), p('start ')], word: (i) => `word${i} ` },
  'Thai text without spaces': { blocks: [...fillers(perPage - 2), p('เริ่ม')], word: () => 'สัญญานี้ทำขึ้นระหว่างคู่สัญญา' },
  'a list item on the last line': { blocks: [...fillers(perPage - 1), list('start ')], word: (i) => `word${i} ` },
}

for (const [name, { blocks, word }] of Object.entries(CASES)) {
  await check(`widow control off, ${name}: only the new line goes to page 2`, async () => {
    await open(blocks, { widowControl: false })
    const { before, after } = await typeToNextPage(word)
    assert.deepEqual(starts(after[0]), starts(before))
    assert.equal(after[1].length, 1, JSON.stringify(after[1]))
  })
}

for (const key of ['Enter', 'Shift+Enter']) {
  await check(`widow control off, ${key} on the last line: only the new line goes to page 2`, async () => {
    await open([...fillers(perPage - 1), p('last line')], { widowControl: false })
    const before = (await pages())[0]
    await page.keyboard.press(key)
    await page.keyboard.type('NEW')
    await settle()
    assert.deepEqual(await pages(), [before, ['NEW']])
  })
}

// The default (like a word processor): a paragraph never keeps a single line on one side of a page break.
// The value is how many lines end up on page 2.
const MOVED = {
  'a one-line paragraph on the last line that wraps': 2,
  'a long paragraph that ends on the last line': 2,
  // Only two lines fit on page 1: taking one along would leave one alone, so all three move.
  'Thai text without spaces': 3,
  'a list item on the last line': 2,
}
for (const [name, moved] of Object.entries(MOVED)) {
  const { blocks, word } = CASES[name]
  await check(`by default, ${name}: ${moved} lines are on page 2, none is alone`, async () => {
    await open(blocks)
    const { after } = await typeToNextPage(word)
    assert.equal(after[1].length, moved, JSON.stringify(after[1]))
  })
}

await check('a heading is not cut in two: both of its lines move', async () => {
  await open([...fillers(perPage - 2), heading('start ')])
  const { after } = await typeToNextPage((i) => `word${i} `)
  assert.match(after[1][0], /^start /)
  assert.equal(after[1].length, 2)
})

await check('the toolbar switch starts ticked and turning it off leaves the earlier line on page 1', async () => {
  await open([...fillers(perPage - 1), p('start ')])
  const { after } = await typeToNextPage((i) => `word${i} `)
  assert.equal(after[1].length, 2)
  assert.match(after[1][0], /^start /)
  await page.getByRole('button', { name: 'Line spacing' }).click()
  const item = page.getByRole('menuitemcheckbox', { name: 'Prevent single lines at page breaks' })
  assert.equal(await item.getAttribute('aria-checked'), 'true')
  await item.click()
  await settle()
  const off = await pages()
  assert.equal(off[1].length, 1)
  assert.match(off[0].at(-1), /^start /)
})

assert.deepEqual(errors, [])
await browser.close()
if (state.failures) process.exit(1)
console.log('typing at a page end checks passed')
