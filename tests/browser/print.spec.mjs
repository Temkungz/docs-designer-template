// @chromium-only (uses page.pdf, which Firefox and WebKit do not have)
// Print parity: the number of PDF pages must equal the on-screen page count, and page breaks must
// fall on the same text. Run: node tests/browser/print.spec.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { launch, newPage, makeDoc, thaiParagraph } from './_shared/harness.mjs'

const browser = await launch()
const { page } = await newPage(browser)
let failures = 0

async function sameBreakText(pdf, screenStarts) {
  const dir = mkdtempSync(join(tmpdir(), 'ddt-pdf-'))
  try {
    const f = join(dir, 'o.pdf')
    writeFileSync(f, pdf)
    const text = execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' })
    const pages = text.split('\f').filter((p, i, a) => i < a.length - 1 || p.trim())
    pages.forEach((p, i) => {
      const raw = p.replace(/\s+/g, '')
      // list markers ("4.", bullets) are printed in the PDF but are not part of the DOM text
      const stripped = raw.replace(/^(?:\d+\.|[•·▪●○-])/, '')
      const ok = [raw, stripped].some((g) => g.slice(0, 10) === screenStarts[i])
      assert.ok(ok, `page ${i + 1} starts with "${raw.slice(0, 10)}" in PDF but "${screenStarts[i]}" on screen`)
    })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function pdfPageCount(buf) {
  const text = buf.toString('latin1')
  return (text.match(/\/Type\s*\/Page(?![s\w])/g) || []).length
}

/** `paperMm`: the width and height every sheet of the PDF must have. */
async function parity(name, doc, paperMm) {
  try {
    await page.emulateMedia({ media: 'screen' })
    await page.evaluate((doc) => {
      window.ed?.destroy()
      window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc })
      window.ed.layoutNow()
    }, doc)
    const screenPages = await page.evaluate(() => window.ed.getPageCount())
    const screenStarts = await page.evaluate(() => {
      const norm = (t) => (t || '').replace(/\s+/g, '')
      const starts = []
      // page 1 starts with the first text of the editor; page n starts right after the n-1th spacer
      const pm = document.querySelector('.ProseMirror')
      starts.push(norm(pm.textContent).slice(0, 10))
      for (const sp of pm.querySelectorAll('.ddt-pagebreak')) {
        // The next 10 characters in document order, across blocks: a page may start with a short last line of a paragraph.
        const walker = document.createTreeWalker(pm, NodeFilter.SHOW_TEXT)
        let t = ''
        for (let n = walker.nextNode(); n && t.length < 10; n = walker.nextNode()) {
          if (!sp.contains(n) && sp.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING) t += norm(n.textContent)
        }
        starts.push(t.slice(0, 10))
      }
      return starts
    })
    await page.emulateMedia({ media: 'print' })
    // Give ResizeObserver / rAF time to run. The editor used to paginate again in print media (viewport wide paper, collapsed
    // spacers) and move the breaks, so the PDF got one page too many; before, this was a flake that failed about 1 run in 20.
    await page.waitForTimeout(100)
    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: false })
    const pdfPages = pdfPageCount(pdf)
    assert.equal(pdfPages, screenPages, `screen=${screenPages} pdf=${pdfPages}`)
    await sameBreakText(pdf, screenStarts)
    if (paperMm) {
      const boxes = [...pdf.toString('latin1').matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/g)]
      assert.ok(boxes.length > 0, 'no page box in the PDF')
      for (const [, width, height] of boxes) {
        const mm = [Number(width), Number(height)].map((pt) => (pt * 25.4) / 72)
        // Chromium rounds the sheet to whole device units, a fraction of a millimetre.
        assert.ok(Math.abs(mm[0] - paperMm[0]) < 0.5 && Math.abs(mm[1] - paperMm[1]) < 0.5, `sheet ${mm.map((v) => v.toFixed(1)).join(' x ')} mm, expected ${paperMm.join(' x ')}`)
      }
    }
    console.log(`  ok  - ${name} (${screenPages} pages)`)
  } catch (e) {
    failures++
    console.log('  FAIL-', name, '\n      ', e.message)
  }
}

await parity('short doc', makeDoc([thaiParagraph(0, 20)]))
await parity('10 long paragraphs', makeDoc(Array.from({ length: 10 }, (_, i) => thaiParagraph(i, 80))))
await parity('30 long paragraphs', makeDoc(Array.from({ length: 30 }, (_, i) => thaiParagraph(i, 80))))
await parity('narrow margins', makeDoc(Array.from({ length: 20 }, (_, i) => thaiParagraph(i, 90)), { marginsMm: { top: 12.7, right: 12.7, bottom: 12.7, left: 12.7 } }))
await parity('wide margins + 1.5 spacing', makeDoc(Array.from({ length: 12 }, (_, i) => thaiParagraph(i, 90)), { marginsMm: { top: 25.4, right: 50.8, bottom: 25.4, left: 50.8 }, lineHeight: 1.5 }))

// This mix leaves one line of a paragraph alone at the bottom of some pages and at the top of others.
await parity('single paragraph lines alone at page ends', makeDoc(Array.from({ length: 60 }, (_, i) => thaiParagraph(i, i % 2 ? 60 : 25)), { widowControl: false }))

const long = Array.from({ length: 24 }, (_, i) => thaiParagraph(i, 80))
const papers = [
  [{ size: 'A4' }, [210, 297]],
  [{ size: 'A4', orientation: 'landscape' }, [297, 210]],
  [{ size: 'A5' }, [148, 210]],
  [{ size: 'A3' }, [297, 420]],
  [{ size: 'A3', orientation: 'landscape' }, [420, 297]],
  [{ size: 'Letter' }, [215.9, 279.4]],
  [{ size: 'Legal', orientation: 'landscape' }, [355.6, 215.9]],
  [{ size: 'custom', widthMm: 120, heightMm: 200 }, [120, 200]],
  [{ size: 'custom', widthMm: 160, heightMm: 240, orientation: 'landscape' }, [240, 160]],
]
for (const [layout, mm] of papers) await parity(`paper ${Object.values(layout).join(' ')}`, makeDoc(long, layout), mm)

import { readdirSync, readFileSync } from 'node:fs'
const fdir = fileURLToPath(new URL('../fixtures/', import.meta.url)) // not .pathname: a folder name with a space would become %20
for (const f of readdirSync(fdir).filter((f) => f.endsWith('.json') && f !== 'golden-pages.json').sort()) {
  const doc = JSON.parse(readFileSync(fdir + f, 'utf8'))
  doc.content.content = Array.from({ length: 6 }, () => JSON.parse(JSON.stringify(doc.content.content || []))).flat()
  await parity(`fixture ${f.replace('.json', '')} x6`, doc)
}

// Page numbers (when switched on) are printed at the foot of every page as "n / N".
try {
  await page.emulateMedia({ media: 'screen' })
  await page.evaluate((doc) => {
    window.ed?.destroy()
    window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc, showPageNumbers: true })
    window.ed.layoutNow()
  }, makeDoc(Array.from({ length: 12 }, (_, i) => thaiParagraph(i, 80))))
  const total = await page.evaluate(() => window.ed.getPageCount())
  await page.emulateMedia({ media: 'print' })
  const dir = mkdtempSync(join(tmpdir(), 'ddt-pn-'))
  writeFileSync(join(dir, 'o.pdf'), await page.pdf({ preferCSSPageSize: true }))
  const text = execFileSync('pdftotext', ['-layout', join(dir, 'o.pdf'), '-'], { encoding: 'utf8' })
  rmSync(dir, { recursive: true, force: true })
  const pages = text.split('\f').filter((p) => p.trim())
  assert.equal(pages.length, total)
  pages.forEach((p, i) => assert.match(p.replace(/\s+/g, ''), new RegExp(`${i + 1}/${total}$`), `page ${i + 1} ends with "${i + 1} / ${total}"`))
  console.log(`  ok  - page numbers are printed as "n / N" (${total} pages)`)
} catch (e) {
  failures++
  console.log('  FAIL- page numbers in the PDF\n      ', e.message)
}

// A table as wide as the page keeps its right line inside the printable area: one pixel narrower in print, the same on screen; a table
// in a cell is not touched (it is not at the edge). The pages and lines of the text stay the ones of the screen (parity above).
try {
  const cell = (t, tag = 'tableCell') => ({ type: tag, content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] })
  const row = (...c) => ({ type: 'tableRow', content: c })
  const inner = { type: 'table', content: [row(cell('in1'), cell('in2'))] }
  const doc = makeDoc([
    { type: 'table', content: [row(cell('a', 'tableHeader'), cell('b', 'tableHeader')), row(cell('1'), cell('2'))] },
    { type: 'table', content: [row({ type: 'tableCell', content: [inner, { type: 'paragraph' }] }, cell('x'))] },
  ])
  await page.emulateMedia({ media: 'screen' })
  await page.evaluate((doc) => {
    window.ed?.destroy()
    window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc })
    window.ed.layoutNow()
  }, doc)
  const widths = () =>
    page.evaluate(() => {
      const pm = document.querySelector('.ProseMirror')
      const cs = getComputedStyle(pm)
      const content = pm.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
      const top = [...pm.querySelectorAll(':scope>table')].map((t) => t.getBoundingClientRect().width)
      const nested = pm.querySelector('td table')
      const td = nested.closest('td')
      const tcs = getComputedStyle(td)
      return { content, top, nested: nested.getBoundingClientRect().width, cellContent: td.clientWidth - parseFloat(tcs.paddingLeft) - parseFloat(tcs.paddingRight) }
    })
  const screen = await widths()
  await page.emulateMedia({ media: 'print' })
  await page.waitForTimeout(100)
  const printed = await widths()
  await page.emulateMedia({ media: 'screen' })
  for (const w of screen.top) assert.ok(Math.abs(w - screen.content) < 0.5, `on screen a table is as wide as the page (${w} of ${screen.content})`)
  for (const w of printed.top) assert.ok(Math.abs(w - (printed.content - 1)) < 0.5, `in print a table is 1px narrower than the page (${w} of ${printed.content})`)
  assert.ok(Math.abs(printed.nested - printed.cellContent) < 0.5, `a table in a cell keeps the width of its cell in print (${printed.nested} of ${printed.cellContent})`)
  console.log('  ok  - a table as wide as the page is 1px narrower in print (its right line stays inside)')
} catch (e) {
  failures++
  console.log('  FAIL- table right line inside the printable area\n      ', e.message)
}

await browser.close()
if (failures) {
  console.log(`\n${failures} failing`)
  process.exit(1)
}
console.log('\nprint parity checks passed')
