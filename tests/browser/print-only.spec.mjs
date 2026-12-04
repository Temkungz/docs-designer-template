// @chromium-only (uses page.pdf, which Firefox and WebKit do not have)
// "Print only the pages": a host page with a header, a side panel and a framed card around the editor must print as the A4 pages alone.
// The pages must also break exactly like on screen (no frame padding or border may push them down). Run: node tests/browser/print-only.spec.mjs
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
const doc = makeDoc([words('DOCSTART', 120), ...Array.from({ length: 5 }, (_, i) => words(`PARA${i + 2}`, 120))])

// A page that looks like a real application: header, sidebar, a framed card with padding and a clipping border, a footer panel.
const hostHtml = (attrs) => `
  <header style="padding:12px 24px;background:#eee">HOSTHEADER Pages: <span id="pages">1</span></header>
  <div style="display:flex;gap:16px;padding:16px">
    <nav style="width:200px">SIDEPANEL menu</nav>
    <main style="flex:1;min-width:0;max-width:900px">
      <div style="border:2px solid #888;border-radius:8px;padding:20px;margin:10px;overflow:hidden;box-shadow:0 2px 8px #0004">
        <docs-designer-template id="ed" toolbar ruler ${attrs}></docs-designer-template>
      </div>
      <section style="border:1px solid #ccc;padding:12px">HOSTFOOTER Save JSON <button>Load JSON</button></section>
    </main>
  </div>`

async function printed(attrs) {
  const { page } = await openBlankPage(browser)
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:8px;font-family:sans-serif">${hostHtml(attrs)}</body></html>`)
  await page.addScriptTag({ content: standalone })
  await page.evaluate((d) => {
    const el = document.getElementById('ed')
    el.value = d
  }, doc)
  await page.waitForFunction(() => document.getElementById('ed')?.getPageCount?.() > 1)
  await page.evaluate(() => document.getElementById('ed').editor.layoutNow?.())
  const screenPages = await page.evaluate(() => document.getElementById('ed').getPageCount())
  await page.emulateMedia({ media: 'print' })
  const pdf = await page.pdf({ preferCSSPageSize: true })
  await page.close()
  const dir = mkdtempSync(join(tmpdir(), 'ddt-ponly-'))
  try {
    writeFileSync(join(dir, 'o.pdf'), pdf)
    const text = execFileSync('pdftotext', ['-layout', join(dir, 'o.pdf'), '-'], { encoding: 'utf8' })
    const pages = text.split('\f').filter((p, i, a) => i < a.length - 1 || p.trim())
    return { screenPages, pages }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

await check('by default only the pages print: no header, side panel, toolbar, ruler or footer panel', async () => {
  const { screenPages, pages } = await printed('')
  const all = pages.join('\n')
  for (const stray of ['HOSTHEADER', 'SIDEPANEL', 'HOSTFOOTER', 'Load JSON', 'Default']) assert.ok(!all.includes(stray), `"${stray}" was printed`)
  assert.ok(pages[0].replace(/\s+/g, ' ').trim().startsWith('DOCSTART'), `page 1 starts with "${pages[0].trim().slice(0, 30)}"`)
  assert.equal(pages.length, screenPages, `screen=${screenPages} pdf=${pages.length}`)
})

await check('print-only="false" leaves the host page in the print (the pages still break like on screen)', async () => {
  const { pages } = await printed('print-only="false"')
  const all = pages.join('\n')
  for (const kept of ['HOSTHEADER', 'SIDEPANEL', 'HOSTFOOTER']) assert.ok(all.includes(kept), `"${kept}" is missing from the print`)
})

await check('two editors on one page both print, in document order, and nothing else does', async () => {
  const { page } = await openBlankPage(browser)
  await page.setContent(
    `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:8px"><header>HOSTHEADER</header>
      <div style="padding:30px"><docs-designer-template id="a"></docs-designer-template></div><p>BETWEEN</p>
      <div style="padding:30px"><docs-designer-template id="b"></docs-designer-template></div></body></html>`,
  )
  await page.addScriptTag({ content: standalone })
  await page.evaluate(([a, b]) => {
    document.getElementById('a').value = a
    document.getElementById('b').value = b
  }, [makeDoc(['FIRSTEDITOR short']), makeDoc(['SECONDEDITOR short'])])
  await page.emulateMedia({ media: 'print' })
  const pdf = await page.pdf({ preferCSSPageSize: true })
  await page.close()
  const dir = mkdtempSync(join(tmpdir(), 'ddt-ponly2-'))
  try {
    writeFileSync(join(dir, 'o.pdf'), pdf)
    const text = execFileSync('pdftotext', ['-layout', join(dir, 'o.pdf'), '-'], { encoding: 'utf8' })
    assert.ok(text.indexOf('FIRSTEDITOR') >= 0 && text.indexOf('FIRSTEDITOR') < text.indexOf('SECONDEDITOR'))
    assert.ok(!text.includes('HOSTHEADER') && !text.includes('BETWEEN'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

await check('the screen is not touched: on screen the host page, toolbar and frame are all still visible', async () => {
  const { page } = await openBlankPage(browser)
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:8px">${hostHtml('')}</body></html>`)
  await page.addScriptTag({ content: standalone })
  await page.evaluate((d) => (document.getElementById('ed').value = d), doc)
  const visible = await page.evaluate(() => {
    const shown = (sel) => {
      const e = document.querySelector(sel)
      return Boolean(e) && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0
    }
    return ['header', 'nav', 'section', '.ddt-element-chrome', '.ddt-paper'].map(shown)
  })
  await page.close()
  assert.deepEqual(visible, [true, true, true, true, true])
})

await browser.close()
if (state.failures) {
  console.log(`\n${state.failures} failing`)
  process.exit(1)
}
console.log('\nprint-only checks passed')
