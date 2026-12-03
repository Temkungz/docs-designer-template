// Every fixture must load, paginate, edit and save without errors or data loss.
// Run: node tests/browser/fixtures.spec.mjs            (checks)
//      node tests/browser/fixtures.spec.mjs --update   (rewrites golden page counts for THIS font environment)
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch, newPage, root, pageInvariant } from './_shared/harness.mjs'

const update = process.argv.includes('--update')
const dir = join(root, 'tests/fixtures')
const goldenFile = join(dir, 'golden-pages.json')
const names = readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'golden-pages.json').map((f) => f.replace('.json', '')).sort()

const browser = await launch()
const { page, errors } = await newPage(browser)
let failures = 0
const check = async (name, fn) => {
  try {
    await fn()
    console.log('  ok  -', name)
  } catch (e) {
    failures++
    console.log('  FAIL-', name, '\n      ', e.message)
  }
}

// Page counts depend on the Thai font installed, so golden values are keyed by a font fingerprint
// (width of a fixed Thai string in the editor font). A different environment skips the golden check.
const fingerprint = await page.evaluate(() => {
  const c = document.createElement('canvas').getContext('2d')
  c.font = "16pt 'TH Sarabun New','THSarabunNew','Sarabun','Noto Sans Thai','Leelawadee UI',Tahoma,sans-serif"
  return Math.round(c.measureText('\u0e2a\u0e31\u0e0d\u0e0d\u0e32\u0e09\u0e1a\u0e31\u0e1a\u0e19\u0e35\u0e49\u0e17\u0e33\u0e02\u0e36\u0e49\u0e19\u0e23\u0e30\u0e2b\u0e27\u0e48\u0e32\u0e07\u0e04\u0e39\u0e48\u0e2a\u0e31\u0e0d\u0e0d\u0e32\u0e17\u0e31\u0e49\u0e07\u0e2a\u0e2d\u0e07\u0e1d\u0e48\u0e32\u0e22').width * 10)
})

const results = {}
for (const name of names) {
  const doc = JSON.parse(readFileSync(join(dir, `${name}.json`), 'utf8'))
  await check(`${name}: loads, paginates, round-trips`, async () => {
    const r = await page.evaluate((doc) => {
      window.ed?.destroy()
      window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc })
      window.ed.layoutNow()
      const first = window.ed.getValue()
      window.ed.setValue(first)
      const second = window.ed.getValue()
      return { pages: window.ed.getPageCount(), first, second, spacers: document.querySelectorAll('.ddt-pagebreak').length }
    }, doc)
    results[name] = r.pages
    assert.equal(r.spacers, r.pages - 1)
    assert.deepEqual(r.first, r.second, 'getValue -> setValue -> getValue must be stable')
    assert.equal(r.first.version, 'doc@1')
  })
}

await check('structure facts: empty=1 page, short=1 page, long docs span several pages', async () => {
  assert.equal(results.empty, 1)
  assert.equal(results.short, 1)
  assert.ok(results['long-thai'] >= 6, `long-thai pages=${results['long-thai']}`)
  assert.ok(results['long-paragraph'] >= 2, `long-paragraph pages=${results['long-paragraph']}`)
})

await check('unknown nodes survive load -> edit -> save byte for byte', async () => {
  const doc = JSON.parse(readFileSync(join(dir, 'unknown-nodes.json'), 'utf8'))
  const collect = (n, out = []) => {
    if (n.type && !['doc', 'paragraph', 'heading', 'text', 'bulletList', 'orderedList', 'listItem', 'table', 'tableRow', 'tableCell', 'tableHeader', 'blockquote'].includes(n.type)) out.push(n)
    ;(n.content || []).forEach((c) => collect(c, out))
    return out
  }
  const before = collect(doc.content)
  assert.ok(before.length >= 2, 'fixture should contain unknown nodes')
  const after = await page.evaluate((doc) => {
    window.ed?.destroy()
    window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc })
    window.ed.layoutNow()
    // edit: type at the very start
    window.ed.tiptap.commands.focus('start')
    window.ed.tiptap.commands.insertContent('\u0e41\u0e01\u0e49\u0e44\u0e02 ')
    return window.ed.getValue()
  }, doc)
  assert.deepEqual(collect(after.content), before)
})

for (const name of names) {
  await check(`${name}: stress x12 keeps every page break on a page top and nothing overflows`, async () => {
    const doc = JSON.parse(readFileSync(join(dir, `${name}.json`), 'utf8'))
    const body = doc.content.content || []
    doc.content.content = Array.from({ length: 12 }, () => JSON.parse(JSON.stringify(body))).flat()
    await page.evaluate((doc) => {
      window.ed?.destroy()
      window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc })
      window.ed.layoutNow()
    }, doc)
    const r = await page.evaluate(pageInvariant)
    assert.deepEqual(r.bad, [], 'spacers misaligned')
    assert.equal(r.overflow, 0, 'text overflowed a page bottom margin')
    assert.equal(r.spacers, r.pages - 1)
  })
}

await check('golden page counts (same font environment only)', async () => {
  if (update) {
    writeFileSync(goldenFile, JSON.stringify({ fingerprint, pages: results }, null, 2) + '\n')
    console.log('      golden updated')
    return
  }
  if (!existsSync(goldenFile)) {
    console.log('      (no golden file yet; run with --update)')
    return
  }
  const golden = JSON.parse(readFileSync(goldenFile, 'utf8'))
  if (golden.fingerprint !== fingerprint) {
    console.log(`      SKIP: different font environment (fingerprint ${fingerprint} != ${golden.fingerprint})`)
    return
  }
  assert.deepEqual(results, golden.pages)
})

await check('no page errors', async () => assert.deepEqual(errors, []))

await browser.close()
if (failures) {
  console.log(`\n${failures} failing`)
  process.exit(1)
}
console.log('\nfixture browser checks passed')
