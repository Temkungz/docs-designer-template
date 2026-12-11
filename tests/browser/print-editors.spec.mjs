// @chromium-only (uses page.pdf, which Firefox and WebKit do not have)
// Several editors with different margins on one web page: each prints with its own margins, exactly as it prints alone, on its own sheets.
// Run: node tests/browser/print-editors.spec.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, makeDoc } from './_shared/harness.mjs'
import { bundleStandalone, openBlankPage, makeChecker } from './_shared/bundles.mjs'

const browser = await launch()
const standalone = await bundleStandalone()
const { state, check } = makeChecker()

const words = (tag, n) => `${tag} ` + Array.from({ length: n }, (_, i) => `lorem${i} ipsum${i} dolor sit amet`).join(' ')
const margins = (v) => ({ marginsMm: { top: v, right: v, bottom: v, left: v } })
const docOf = (tag, margin, paragraphs) => makeDoc(Array.from({ length: paragraphs }, (_, i) => words(`${tag}${i}`, 90)), margins(margin))
const NARROW = docOf('NARROW', 10, 9)
const WIDE = docOf('WIDE', 50, 6)
const SHORT = makeDoc(['SHORTONE only a line'], margins(30))

/** Prints a web page with one editor per entry of `editors` and returns the screen page counts and the PDF pages. */
async function printed(editors, between = '', beforePrint) {
  const { page, errors } = await openBlankPage(browser)
  await page.setContent(
    `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:8px"><header>HOSTHEADER</header>${editors
      .map(({ attrs = '' }, i) => `<div style="padding:30px"><docs-designer-template id="e${i}" ${attrs}></docs-designer-template></div>`)
      .join(between)}</body></html>`,
  )
  await page.addScriptTag({ content: standalone })
  const screen = await page.evaluate(
    (docs) =>
      docs.map((doc, i) => {
        const el = document.getElementById(`e${i}`)
        el.value = doc
        el.editor.layoutNow()
        return el.getPageCount()
      }),
    editors.map((e) => e.doc),
  )
  if (beforePrint) await page.evaluate(beforePrint)
  await page.emulateMedia({ media: 'print' })
  const pdf = await page.pdf({ preferCSSPageSize: true })
  assert.deepEqual(errors, [])
  await page.close()
  const dir = mkdtempSync(join(tmpdir(), 'ddt-peds-'))
  try {
    writeFileSync(join(dir, 'o.pdf'), pdf)
    const read = (args) => execFileSync('pdftotext', [...args, join(dir, 'o.pdf'), '-'], { encoding: 'utf8' })
    const pages = read(['-layout']).split('\f').filter((p, i, a) => i < a.length - 1 || p.trim())
    // The left edge of the text on every sheet, in mm: it is the left margin that was applied.
    const lefts = read(['-bbox'])
      .split('<page ')
      .slice(1)
      .map((sheet) => Math.round((Math.min(...[...sheet.matchAll(/<word xMin="([\d.]+)"[^>]*>(?!\d+<|\/<)/g)].map((m) => Number(m[1]))) * 25.4) / 72))
    return { screen, pages, lefts }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** Page text without the page number line. */
const NUMBER = /\d+ ?\/ ?\d+/
const body = (page) => page.replace(NUMBER, '').replace(/\s+/g, ' ').trim()

const alone = {}
for (const [name, doc] of Object.entries({ NARROW, WIDE, SHORT })) alone[name] = await printed([{ doc }])

await check('alone, each document prints as many sheets as the screen shows, with its own left margin', async () => {
  for (const [name, margin] of [['NARROW', 10], ['WIDE', 50], ['SHORT', 30]]) {
    const { screen, pages, lefts } = alone[name]
    assert.equal(pages.length, screen[0], `${name}: screen=${screen[0]} pdf=${pages.length}`)
    assert.deepEqual([...new Set(lefts)], [margin], `${name}: left margins ${lefts}`)
  }
  assert.ok(alone.NARROW.screen[0] > 1 && alone.WIDE.screen[0] > 1, 'the long documents must have several pages')
})

for (const order of [['NARROW', 'WIDE', 'SHORT'], ['SHORT', 'WIDE', 'NARROW']]) {
  await check(`${order.join(', ')} together: every sheet is the same as when its editor prints alone`, async () => {
    const together = await printed(order.map((name) => ({ doc: { NARROW, WIDE, SHORT }[name] })), '<p>BETWEEN</p>')
    assert.deepEqual(together.screen, order.map((name) => alone[name].screen[0]))
    assert.deepEqual(together.pages.map(body), order.flatMap((name) => alone[name].pages.map(body)))
    assert.deepEqual(together.lefts, order.flatMap((name) => alone[name].lefts))
  })
}

await check('editors with the same margins also start on their own sheet', async () => {
  const { screen, pages } = await printed([{ doc: SHORT }, { doc: SHORT }])
  assert.deepEqual(screen, [1, 1])
  assert.equal(pages.length, 2)
})

await check('page numbers are printed only on the sheets of the editor that shows them', async () => {
  for (const first of [true, false]) {
    const { pages } = await printed([{ doc: SHORT, attrs: first ? 'show-page-numbers' : '' }, { doc: SHORT, attrs: first ? '' : 'show-page-numbers' }])
    const numbered = pages.map((p) => NUMBER.test(p))
    assert.deepEqual(numbered, first ? [true, false] : [false, true], JSON.stringify(pages.map(body)))
  }
})

await check('each editor numbers its own pages from 1, like on screen', async () => {
  const together = await printed([{ doc: NARROW, attrs: 'show-page-numbers' }, { doc: WIDE, attrs: 'show-page-numbers' }, { doc: SHORT, attrs: 'show-page-numbers' }])
  const expected = together.screen.flatMap((total) => Array.from({ length: total }, (_, i) => `${i + 1}/${total}`))
  assert.deepEqual(together.pages.map((p) => p.match(NUMBER)?.[0].replaceAll(' ', '')), expected)
})

await check('an editor that is left alone on the web page counts with the browser again', async () => {
  const { pages, screen } = await printed([{ doc: SHORT, attrs: 'show-page-numbers' }, { doc: NARROW, attrs: 'show-page-numbers' }], '', () => document.getElementById('e0').remove())
  assert.deepEqual(pages.map((p) => p.match(NUMBER)?.[0].replaceAll(' ', '')), Array.from({ length: screen[1] }, (_, i) => `${i + 1}/${screen[1]}`))
})

await browser.close()
if (state.failures) {
  console.log(`\n${state.failures} failing`)
  process.exit(1)
}
console.log('\nseveral editors print checks passed')
