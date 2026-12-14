// QA: copy/cut across page breaks (clipboard must be free of spacer artefacts), tables at page boundaries, printing after edits.
// Run: node tests/browser/qa/clipboard-print.spec.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createQa, longDoc, makeDoc, latinDoc, thaiParagraph } from './_qa.mjs'

const q = await createQa('clipboard-print')
const { page, check, chromiumCheck, knownDefect, settle, mount, invariantTol, focusEditor, caret } = q

await page.evaluate(() => {
  window.__clip = null
  for (const t of ['copy', 'cut'])
    document.addEventListener(t, (e) => {
      window.__clip = { type: t, html: e.clipboardData.getData('text/html'), text: e.clipboardData.getData('text/plain'), prevented: e.defaultPrevented }
    })
})
const breaks = () =>
  page.evaluate(() => {
    const view = window.ed.tiptap.view
    return [...view.dom.querySelectorAll('.ddt-pagebreak')].map((s) => {
      const wrap = s.closest('.ddt-pb-line')
      if (wrap) return { kind: 'line', pos: view.posAtDOM(wrap.parentNode, [...wrap.parentNode.childNodes].indexOf(wrap)) }
      if (s.tagName === 'TR') return { kind: 'row', pos: view.posAtDOM(s.parentNode, [...s.parentNode.childNodes].indexOf(s)) }
      const n = s.nextElementSibling
      return { kind: 'block', pos: n ? view.posAtDOM(n, 0) - 1 : -1 }
    })
  })
const select = (from, to) => page.evaluate(([f, t]) => window.ed.tiptap.commands.setTextSelection({ from: f, to: t }), [from, to])
const ZW = /[​‌‍﻿]/
const assertCleanClip = (clip, label) => {
  assert.ok(clip, label + ': no copy event captured')
  assert.ok(!ZW.test(clip.text), label + ': text/plain contains zero-width chars')
  assert.ok(!ZW.test(clip.html), label + ': text/html contains zero-width chars')
  assert.ok(!/ddt-pagebreak|ddt-pb-|data-ddt-page/.test(clip.html), label + ': text/html contains spacer markup')
}
async function copyRange(from, to, key = 'Control+c') {
  await focusEditor()
  await select(from, to)
  await page.evaluate(() => (window.__clip = null))
  await page.keyboard.press(key)
  await page.waitForTimeout(80)
  return page.evaluate(() => window.__clip)
}
const pmText = (from, to, sep = '\n\n') => page.evaluate(([f, t, sep]) => window.ed.tiptap.state.doc.textBetween(f, t, sep), [from, to, sep])

await check('copy across an in-paragraph page break: text/plain + text/html have no ZWSP / spacer markup and equal the document text', async () => {
  await mount(latinDoc(14, 14))
  const bs = (await breaks()).filter((b) => b.kind === 'line')
  for (const b of bs.slice(0, 5)) {
    const clip = await copyRange(b.pos - 30, b.pos + 30)
    assertCleanClip(clip, `break@${b.pos}`)
    assert.equal(clip.text, await pmText(b.pos - 30, b.pos + 30), 'copied text differs from document text')
    assert.equal(clip.text.length, 60)
  }
})

await check('copy across a block-kind page break (paragraph boundary): clean, paragraphs separated like the document', async () => {
  await mount(makeDoc(Array.from({ length: 90 }, (_, i) => `\u0e22\u0e48\u0e2d\u0e2b\u0e19\u0e49\u0e32\u0e2a\u0e31\u0e49\u0e19 ${i}`)))
  const bs = (await breaks()).filter((b) => b.kind === 'block')
  assert.ok(bs.length >= 1)
  const b = bs[0]
  const clip = await copyRange(b.pos - 10, b.pos + 12)
  assertCleanClip(clip, 'block')
  assert.equal(clip.text, await pmText(b.pos - 10, b.pos + 12))
  assert.ok(!/\n\n\n/.test(clip.text), 'extra blank lines in clipboard text (spacer?)')
  assert.equal((clip.html.match(/<p/g) || []).length, 2)
})

await check('select-all + copy of a 12-page doc: clipboard text == document text (no ZWSP, no extra blank lines), html has no spacers', async () => {
  await mount(longDoc(24, 80))
  await focusEditor()
  await page.evaluate(() => (window.__clip = null))
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Control+c')
  await page.waitForTimeout(100)
  const clip = await page.evaluate(() => window.__clip)
  assertCleanClip(clip, 'select all')
  const full = await page.evaluate(() => window.ed.tiptap.state.doc.textBetween(0, window.ed.tiptap.state.doc.content.size, '\n\n'))
  assert.equal(clip.text, full)
  assert.equal((clip.html.match(/<p[ >]/g) || []).length, 24)
})

await check('copy then paste elsewhere (real Ctrl+C / Ctrl+V, falls back to synthetic paste): pasted text equals the source, no ZWSP in getValue, layout valid', async () => {
  await mount(latinDoc(14, 14))
  const bs = (await breaks()).filter((b) => b.kind === 'line')
  const b = bs[1]
  const clip = await copyRange(b.pos - 200, b.pos + 200)
  assertCleanClip(clip, 'copy')
  const src = clip.text
  // paste at the very start
  await focusEditor()
  await page.evaluate(() => window.ed.tiptap.commands.focus('start'))
  const before = await page.evaluate(() => window.ed.tiptap.state.doc.textContent.length)
  await page.keyboard.press('Control+v')
  await page.waitForTimeout(150)
  let after = await page.evaluate(() => window.ed.tiptap.state.doc.textContent.length)
  let how = 'real Ctrl+V'
  if (after === before) {
    how = 'synthetic paste event'
    await page.evaluate((clip) => {
      const dt = new DataTransfer()
      dt.setData('text/html', clip.html)
      dt.setData('text/plain', clip.text)
      const ev = new ClipboardEvent('paste', { bubbles: true, cancelable: true })
      Object.defineProperty(ev, 'clipboardData', { value: dt }) // Firefox ignores the clipboardData constructor option
      window.ed.tiptap.view.dom.dispatchEvent(ev)
    }, clip)
    after = await page.evaluate(() => window.ed.tiptap.state.doc.textContent.length)
  }
  console.log(`      (paste via ${how}: +${after - before} chars, source ${src.length})`)
  assert.equal(after - before, src.length, 'pasted length != copied length')
  assert.ok(await page.evaluate((s) => window.ed.tiptap.state.doc.textContent.startsWith(s.replace(/\n+/g, '')), src))
  const json = JSON.stringify(await page.evaluate(() => window.ed.getValue()))
  assert.ok(!ZW.test(json), 'ZWSP in getValue after paste')
  await settle()
  const r = await invariantTol()
  assert.deepEqual(r.bad, [])
  assert.equal(r.overflow, 0)
})

await check('cut across a page break removes exactly the selection, clipboard clean, undo restores, layout valid', async () => {
  await mount(latinDoc(14, 14))
  const b = (await breaks()).filter((x) => x.kind === 'line')[0]
  const original = await page.evaluate(() => JSON.stringify(window.ed.getValue().content))
  const sizeBefore = await page.evaluate(() => window.ed.tiptap.state.doc.content.size)
  const clip = await copyRange(b.pos - 40, b.pos + 40, 'Control+x')
  assertCleanClip(clip, 'cut')
  assert.equal(clip.type, 'cut')
  assert.equal(await page.evaluate(() => window.ed.tiptap.state.doc.content.size), sizeBefore - 80)
  await settle()
  const r = await invariantTol()
  assert.deepEqual(r.bad, [])
  await page.keyboard.press('Control+z')
  await settle()
  assert.equal(await page.evaluate(() => JSON.stringify(window.ed.getValue().content)), original)
})

await check('native DOM selection string (window.getSelection().toString(), used by browser find/accessibility/other consumers) contains no zero-width spacer characters', async () => {
  await mount(latinDoc(14, 14))
  const b = (await breaks()).filter((x) => x.kind === 'line')[0]
  await focusEditor()
  await select(b.pos - 30, b.pos + 30)
  await page.waitForTimeout(50)
  const s = await page.evaluate(() => window.getSelection().toString())
  assert.ok(!ZW.test(s), `DOM selection string contains ${(s.match(/[​]/g) || []).length} ZWSP (length ${s.length} for a 60 char selection)`)
})

// ---------- tables ----------
const tableDoc = (rows, cellWords = 6) => ({
  version: 'doc@1',
  layout: { size: 'A4', marginsMm: { top: 20, right: 20, bottom: 20, left: 20 }, lineHeight: 1.3 },
  content: {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: '\u0e01\u0e48\u0e2d\u0e19\u0e15\u0e32\u0e23\u0e32\u0e07' }] },
      {
        type: 'table',
        content: Array.from({ length: rows }, (_, r) => ({
          type: 'tableRow',
          content: [0, 1].map((c) => ({
            type: 'tableCell',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: `r${r}c${c} ` + '\u0e02\u0e49\u0e2d\u0e04\u0e27\u0e32\u0e21 '.repeat(cellWords) }] }],
          })),
        })),
      },
      { type: 'paragraph', content: [{ type: 'text', text: '\u0e2b\u0e25\u0e31\u0e07\u0e15\u0e32\u0e23\u0e32\u0e07' }] },
    ],
  },
})
const rowCount = () => page.evaluate(() => window.ed.getValue().content.content.find((n) => n.type === 'table').content.length)
const caretRowIndex = () =>
  page.evaluate(() => {
    const { $from } = window.ed.tiptap.state.selection
    for (let d = $from.depth; d > 0; d--) if ($from.node(d).type.name === 'tableRow') return $from.index(d - 1)
    return -1
  })
const rowStartPos = (idx) =>
  page.evaluate((idx) => {
    const doc = window.ed.tiptap.state.doc
    let res = -1
    doc.descendants((n, pos) => {
      if (n.type.name === 'table') {
        let p = pos + 1
        n.forEach((row, _o, i) => {
          if (i === idx) res = p + 2 + 1 // inside first paragraph of first cell of row idx
          p += row.nodeSize
        })
        return false
      }
    })
    return res
  }, idx)

await check('80-row table paginates between rows (row spacers); invariant holds; no spacer rows in getValue', async () => {
  await mount(tableDoc(80))
  const r = await invariantTol()
  assert.deepEqual(r.bad, [])
  assert.equal(r.overflow, 0)
  assert.ok(r.pages >= 3)
  assert.equal(await rowCount(), 80)
  const kinds = (await breaks()).map((b) => b.kind)
  assert.ok(kinds.includes('row'), 'expected row-kind spacers, got ' + kinds)
})

await check('add row via commands at a page boundary (after the last row of a page / before the first row of the next / delete it again)', async () => {
  await mount(tableDoc(80))
  const rowBreaks = (await breaks()).filter((b) => b.kind === 'row')
  assert.ok(rowBreaks.length >= 2)
  // index of the first row after the first spacer
  const firstRowAfter = await page.evaluate(() => {
    const s = window.ed.tiptap.view.dom.querySelector('tr.ddt-pagebreak')
    let n = s.nextElementSibling
    return [...s.parentNode.children].filter((c) => !c.classList.contains('ddt-pagebreak')).indexOf(n)
  })
  assert.ok(firstRowAfter > 0)
  await focusEditor()
  // 1) addRowAfter on the last row of the page
  await page.evaluate((p) => window.ed.tiptap.chain().setTextSelection(p).addRowAfter().run(), await rowStartPos(firstRowAfter - 1))
  assert.equal(await rowCount(), 81)
  await settle()
  let r = await invariantTol()
  assert.deepEqual(r.bad, [], 'after addRowAfter')
  assert.equal(r.overflow, 0)
  // 2) addRowBefore on the first row of the next page
  const spacerRowIdx = await page.evaluate(() => {
    const s = [...window.ed.tiptap.view.dom.querySelectorAll('tr.ddt-pagebreak')][0]
    return [...s.parentNode.children].filter((c) => !c.classList.contains('ddt-pagebreak')).indexOf(s.nextElementSibling)
  })
  await page.evaluate((p) => window.ed.tiptap.chain().setTextSelection(p).addRowBefore().run(), await rowStartPos(spacerRowIdx))
  assert.equal(await rowCount(), 82)
  await settle()
  r = await invariantTol()
  assert.deepEqual(r.bad, [], 'after addRowBefore')
  assert.equal(r.overflow, 0)
  // type into the new row (caret is where?)
  await page.keyboard.type('NEWROW', { delay: 0 })
  assert.ok(!(await caret()).inSpacer)
  // delete rows again
  await page.evaluate(() => window.ed.tiptap.chain().deleteRow().run())
  await settle()
  r = await invariantTol()
  assert.deepEqual(r.bad, [], 'after deleteRow')
  assert.equal(r.overflow, 0)
  // add 30 rows in a loop through boundaries
  for (let i = 0; i < 30; i++) await page.evaluate(() => window.ed.tiptap.chain().addRowAfter().run())
  await settle()
  r = await invariantTol()
  assert.deepEqual(r.bad, [], 'after 30 rows')
  assert.equal(r.overflow, 0)
})

await check('ArrowDown/ArrowUp through a table that crosses pages (row-kind spacers): never in a spacer, never stuck, reaches the end/top', async () => {
  await mount(tableDoc(60))
  await focusEditor()
  await page.evaluate(() => window.ed.tiptap.commands.focus('start'))
  let last = -1
  let stuck = 0
  let maxStuck = 0
  for (let i = 0; i < 400; i++) {
    await page.keyboard.press('ArrowDown')
    const c = await caret()
    assert.ok(!c.inSpacer, `down step ${i}: in spacer ${c.anchorTag}`)
    stuck = c.from === last ? stuck + 1 : 0
    maxStuck = Math.max(maxStuck, stuck)
    last = c.from
  }
  const size = await page.evaluate(() => window.ed.tiptap.state.doc.content.size)
  console.log(`      (table ArrowDown x400 ends at ${last}/${size}, max consecutive no-move ${maxStuck})`)
  assert.ok(last > size - 30, 'ArrowDown did not reach the end of the doc through the table: ' + last)
  for (let i = 0; i < 400; i++) {
    await page.keyboard.press('ArrowUp')
    assert.ok(!(await caret()).inSpacer)
  }
  assert.ok((await caret()).from < 30, 'ArrowUp did not reach the top through the table')
})

await check('copy across a table row spacer: html table has no spacer rows, row count right', async () => {
  await mount(tableDoc(80))
  const b = (await breaks()).find((x) => x.kind === 'row')
  const clip = await copyRange(b.pos - 20, b.pos + 40)
  assertCleanClip(clip, 'table')
  const trs = (clip.html.match(/<tr/g) || []).length
  assert.ok(trs >= 2 && trs <= 4, 'unexpected <tr> count ' + trs)
  const dom = await page.evaluate((h) => new DOMParser().parseFromString(h, 'text/html').querySelectorAll('tr[contenteditable], tr[class*=ddt]').length, clip.html)
  assert.equal(dom, 0)
})

const tallDoc = (paras = 6) => {
  const d = tableDoc(4, 4)
  const rows = d.content.content[1].content
  // row 1: a cell with ~2.5 pages of text
  rows[1].content[0].content = Array.from({ length: paras }, (_, i) => ({ type: 'paragraph', content: [{ type: 'text', text: thaiParagraph(i, 60) }] }))
  return d
}
await check('table row taller than a page: layout terminates, is idempotent (no oscillation), content after the table is placed, typing in the tall cell works', async () => {
  await mount(tallDoc())
  const snap = () => page.evaluate(() => ({ pages: window.ed.getPageCount(), h: [...document.querySelectorAll('.ddt-pagebreak')].map((s) => Math.round(s.getBoundingClientRect().height * 10) / 10) }))
  const a = await snap()
  await page.evaluate(() => window.ed.layoutNow())
  const b = await snap()
  await page.evaluate(() => window.ed.layoutNow())
  const c = await snap()
  console.log(`      (tall row: pages ${a.pages}, spacers ${JSON.stringify(a.h)})`)
  assert.deepEqual(b, c, 'layout not idempotent: ' + JSON.stringify([b, c]))
  assert.ok(a.pages >= 3, 'tall row should span >= 3 pages, got ' + a.pages)
  // the last paragraph must be inside the paper
  const inside = await page.evaluate(() => {
    const ps = [...document.querySelectorAll('.ProseMirror > p')]
    const last = ps[ps.length - 1].getBoundingClientRect()
    const paper = document.querySelector('.ddt-paper').getBoundingClientRect()
    return last.bottom <= paper.bottom + 1 && last.top >= paper.top
  })
  assert.ok(inside, 'paragraph after the tall table fell outside the paper')
  await focusEditor()
  await page.evaluate(() => {
    const doc = window.ed.tiptap.state.doc
    let p = -1
    doc.descendants((n, pos) => {
      if (p < 0 && n.type.name === 'tableCell' && n.textContent.length > 600) p = pos + 5
    })
    window.ed.tiptap.commands.setTextSelection(p)
  })
  await page.keyboard.type('\u0e1e\u0e34\u0e21\u0e1e\u0e4c\u0e43\u0e19\u0e41\u0e16\u0e27\u0e2a\u0e39\u0e07', { delay: 0 })
  await settle()
  assert.ok(!(await caret()).inSpacer)
  const d = await snap()
  await page.evaluate(() => window.ed.layoutNow())
  assert.deepEqual(d, await snap(), 'not idempotent after typing')
})

await knownDefect('table row taller than a page: every text line stays inside the page content area (rows cannot split, Word splits them)', async () => {
  await mount(tallDoc())
  const r = await invariantTol()
  assert.equal(r.overflow, 0, `${r.overflow} text lines overflow into the page bottom margin / gap`)
})

await check('the pages after a block taller than a page (table row, very large line) still start on their page tops', async () => {
  const doc = tallDoc()
  doc.content.content.push(...longDoc(20, 80).content.content)
  await mount(doc)
  assert.deepEqual((await invariantTol()).bad, [], 'after a tall table row')
  const big = longDoc(8, 120)
  big.content.content.splice(1, 0, { type: 'paragraph', content: [{ type: 'text', text: 'a', marks: [{ type: 'textStyle', attrs: { fontSize: 400 } }] }] })
  await mount({ ...big, layout: { ...big.layout, size: 'A5', lineHeight: 2 } })
  assert.deepEqual((await invariantTol()).bad, [], 'after a 400pt line on A5')
})

await knownDefect('a single line taller than the page stays inside the margins', async () => {
  const doc = makeDoc([])
  doc.content.content = [{ type: 'paragraph', content: [{ type: 'text', text: 'a', marks: [{ type: 'textStyle', attrs: { fontSize: 400 } }] }] }]
  await mount({ ...doc, layout: { ...doc.layout, size: 'A5', lineHeight: 2 } })
  assert.equal((await invariantTol()).overflow, 0, 'the line runs past the bottom margin')
})

// ---------- printing ----------
const pdfPages = (buf) => (buf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) || []).length
function pdfPageTexts(pdf) {
  const dir = mkdtempSync(join(tmpdir(), 'ddt-qa-pdf-'))
  try {
    const f = join(dir, 'o.pdf')
    writeFileSync(f, pdf)
    return execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' }).split('\f').filter((p, i, a) => i < a.length - 1 || p.trim())
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
async function printParity(label, opts = {}) {
  await settle()
  const screenPages = await page.evaluate(() => window.ed.getPageCount())
  await page.emulateMedia({ media: 'print' })
  const pdf = await page.pdf({ preferCSSPageSize: true })
  await page.emulateMedia({ media: 'screen' })
  const texts = pdfPageTexts(pdf)
  console.log(`      (${label}: screen ${screenPages} pages, pdf ${pdfPages(pdf)} pages, pdftotext ${texts.length})`)
  assert.equal(pdfPages(pdf), screenPages, `${label}: pdf pages != screen pages`)
  texts.forEach((t, i) => assert.ok(t.trim().length > 0, `${label}: PDF page ${i + 1} is blank`))
  if (opts.zwsp) texts.forEach((t, i) => assert.ok(!ZW.test(t), `${label}: PDF page ${i + 1} text layer contains U+200B`))
}
await chromiumCheck('print (page.pdf) after heavy edits: typing, Enter, paste, bold, font size -> pdf page count == screen page count, no blank pages', async () => {
  await mount(longDoc(14, 80))
  await focusEditor()
  await page.evaluate(() => window.ed.tiptap.commands.focus('start'))
  await page.keyboard.type('\u0e40\u0e1e\u0e34\u0e48\u0e21\u0e02\u0e49\u0e2d\u0e04\u0e27\u0e32\u0e21\u0e2b\u0e19\u0e49\u0e32\u0e41\u0e23\u0e01 '.repeat(30), { delay: 0 })
  for (let i = 0; i < 25; i++) await page.keyboard.press('Enter')
  await page.evaluate(() => {
    const dt = new DataTransfer()
    dt.setData('text/plain', Array.from({ length: 60 }, (_, i) => '\u0e1a\u0e23\u0e23\u0e17\u0e31\u0e14\u0e27\u0e32\u0e07 ' + i + ' ' + '\u0e17\u0e14\u0e2a\u0e2d\u0e1a '.repeat(20)).join('\n'))
    const ev = new ClipboardEvent('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(ev, 'clipboardData', { value: dt }) // Firefox ignores the clipboardData constructor option
    window.ed.tiptap.view.dom.dispatchEvent(ev)
  })
  await page.evaluate(() => window.ed.tiptap.chain().setTextSelection({ from: 5, to: 400 }).toggleBold().setFontSize(22).run())
  await printParity('after edits')
  await page.evaluate(() => window.ed.setLayout({ marginsMm: { top: 12.7, right: 12.7, bottom: 12.7, left: 12.7 }, lineHeight: 1.5 }))
  await printParity('after setLayout')
})
await chromiumCheck('print: documents with a table crossing pages and with in-paragraph breaks (pdf pages == screen pages)', async () => {
  await mount(tableDoc(80))
  await printParity('table 80 rows')
  await mount(latinDoc(30, 14))
  await printParity('latin 30 paras')
})
await knownDefect('print: table row taller than a page prints on the same number of pages as the screen', async () => {
  await mount(tallDoc())
  await printParity('tall row')
})

await chromiumCheck('print: the PDF text layer (copy/search in a PDF viewer) contains no U+200B from in-paragraph page-break spacers', async () => {
  await mount(latinDoc(30, 14))
  await printParity('latin zwsp', { zwsp: true })
})

await q.finish()
