// The DOM checks run in every engine; the PDF checks are Chromium only (page.pdf, pdftoppm and pdftotext) and are skipped elsewhere.
// QA: the print copy of a table with a row cut between pages (src/core/print-copy.ts). Just before printing the editor puts a copy of its document next to the
// real one, and in the copy the table is a box for each page, so the browser has no row to cut itself. Checked here: the copy is made for a table with a cut row
// and for no other, the real document (its DOM, its content, its selection, its undo history) is not touched, the copy is taken away after printing and is not
// made when the page is in print media; in a PDF every sentence is printed once and no text is printed over other text wherever the page end falls, a row cut
// over many sheets keeps its lines, and the page numbers that the library draws into the document (a browser without margin boxes) stand once on every sheet.
// Run: node tests/browser/qa/print-copy.spec.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createQa, makeDoc } from './_qa.mjs'
import { sheetsOf } from './_pdf.mjs'
import { browserName } from '../_shared/harness.mjs'

const q = await createQa('print-copy')
const { page, check } = q

const text = (t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })
const cell = (content, header = false, attrs) => ({ type: header ? 'tableHeader' : 'tableCell', content, ...(attrs ? { attrs } : {}) })
const row = (...cells) => ({ type: 'tableRow', content: cells })
const sentence = (i) => `${i}. The supplier reports progress in writing every week and corrects any defect within seven days.`
const sentences = (n, from = 1) => Array.from({ length: n }, (_, i) => text(sentence(from + i)))
const filler = (tag, n) => Array.from({ length: n }, (_, i) => text(`${tag} ${i} ` + 'lorem ipsum dolor sit amet '.repeat(9)))
const shortRows = (n) => Array.from({ length: n }, (_, i) => row(cell([text('Row ' + i)]), cell([text('Open')])))
const head = () => row(cell([text('Clause')], true), cell([text('Terms')], true))
const docOf = (before, table, after = 3) => {
  const doc = makeDoc([])
  doc.content.content = [...filler('Intro', before), table, ...filler('After', after)]
  return doc
}
const table = (rows, repeatHeader = false) => ({ type: 'table', ...(repeatHeader ? { attrs: { repeatHeader: true } } : {}), content: rows })
const layout = { marginsMm: { top: 15, right: 15, bottom: 15, left: 15 } }

const CUT_ROW = docOf(4, table([head(), row(cell([text('Scope')]), cell(sentences(40))), ...shortRows(3)], true))
const SHORT_TABLE = docOf(1, table([head(), ...shortRows(4)], true), 1)
// the tall merged cell (a cell over two rows) that is cut where the next row starts
const merged = (lead) =>
  docOf(lead, table([head(), row(cell(sentences(30), false, { rowspan: 2 }), cell(sentences(12))), row(cell(sentences(16, 20))), ...shortRows(3)]))

const mount = (doc, extra = {}) =>
  page.evaluate(
    ({ doc, extra, layout }) => {
      window.ed?.destroy()
      window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc, layout, ...extra })
      window.ed.layoutNow()
    },
    { doc, extra, layout },
  )
const state = () =>
  page.evaluate(() => ({
    html: document.querySelector('.ProseMirror').innerHTML,
    doc: JSON.stringify(window.ed.tiptap.state.doc.toJSON()),
    sel: `${window.ed.tiptap.state.selection.from}-${window.ed.tiptap.state.selection.to}`,
    undo: window.ed.tiptap.can().undo(),
    pages: window.ed.getPageCount(),
  }))
const printEvent = (name) => page.evaluate((n) => window.dispatchEvent(new Event(n)), name)
const copyInfo = () =>
  page.evaluate(() => {
    const copy = document.querySelector('.ddt-paper > .ddt-pcdoc')
    if (!copy) return null
    const frames = [...copy.querySelectorAll(':scope > .ProseMirror > div[style*="overflow: hidden"]')]
    return {
      frames: frames.length,
      heights: frames.map((f) => parseFloat(f.style.height)),
      contain: frames.map((f) => f.style.contain),
      splitTables: copy.querySelectorAll('table[data-ddt-split]').length,
      topTables: copy.querySelectorAll(':scope > .ProseMirror > table').length,
      editable: copy.querySelectorAll('[contenteditable="true"]').length,
      realTable: document.querySelectorAll('.ddt-host:not(.ddt-pcdoc) .ProseMirror > table[data-ddt-split]').length,
    }
  })

await check(
  'a table with a cut row gets a print copy before printing: a box for each page, the real table is still there and the copy is not editable',
  async () => {
    await mount(CUT_ROW)
    const before = await state()
    assert.ok(before.pages >= 3, 'the row runs over at least three pages')
    assert.equal(await copyInfo(), null, 'no copy on screen')
    await printEvent('beforeprint')
    const copy = await copyInfo()
    assert.ok(copy, 'beforeprint makes the copy')
    assert.equal(copy.frames, before.pages, 'one box for each page the table stands on (it runs over all of them)')
    assert.equal(copy.splitTables, 0, 'no table of the copy is a split table: the browser has nothing to cut')
    // every box after the first is one piece for the pagination of WebKit (the first is not: it may have to give way at the end of its sheet)
    assert.deepEqual(copy.contain, ['', ...Array(copy.frames - 1).fill('size')])
    assert.equal(copy.topTables, 0, 'the table of the copy is only in boxes')
    assert.equal(copy.editable, 0, 'nothing in the copy is editable')
    assert.equal(copy.realTable, 1, 'the real table stays')
    await printEvent('afterprint')
    assert.equal(await copyInfo(), null, 'afterprint takes the copy away')
  },
)

await check('the copy does not touch the document: the same DOM, content, selection and undo history while it stands and after it is gone', async () => {
  await mount(CUT_ROW)
  await page.evaluate(() => window.ed.tiptap.commands.setTextSelection({ from: 12, to: 40 }))
  const before = await state()
  await printEvent('beforeprint')
  const during = await state()
  assert.deepEqual(during, before, 'while the copy stands')
  await printEvent('afterprint')
  assert.deepEqual(await state(), before, 'after printing')
  // typing still works and undoes (the copy left no mark in the history)
  await page.evaluate(() => window.ed.tiptap.commands.insertContent('x'))
  assert.equal((await state()).undo, true)
})

await check('two beforeprint in a row leave one copy; no copy is made for a table without a cut row or while the page is in print media', async () => {
  await mount(CUT_ROW)
  await printEvent('beforeprint')
  await printEvent('beforeprint')
  assert.equal(await page.evaluate(() => document.querySelectorAll('.ddt-pcdoc').length), 1)
  await printEvent('afterprint')
  await mount(SHORT_TABLE)
  await printEvent('beforeprint')
  assert.equal(await copyInfo(), null, 'a table that has no cut row is printed as it is')
  await printEvent('afterprint')
  await mount(CUT_ROW)
  await page.emulateMedia({ media: 'print' })
  await printEvent('beforeprint')
  const printed = await copyInfo()
  await printEvent('afterprint')
  await page.emulateMedia({ media: null })
  assert.equal(printed, null, 'the layout of the screen is gone in print media: the real document is printed')
})

await check('a box is not higher than the text area of a page and the boxes add up to the table', async () => {
  await mount(CUT_ROW)
  const r = await page.evaluate(() => {
    const real = document.querySelector('.ddt-host:not(.ddt-pcdoc) .ProseMirror > table[data-ddt-split]').getBoundingClientRect().height
    const max = parseFloat(document.querySelector('.ProseMirror').style.getPropertyValue('--ddt-line-max'))
    return { real, max }
  })
  await printEvent('beforeprint')
  const copy = await copyInfo()
  await printEvent('afterprint')
  copy.heights.forEach((h, i) => assert.ok(h <= r.max + 0.01, `box ${i + 1} is ${h}px, the text area is ${r.max}px`))
  // the table minus what lies between the pages (the margins and the gap)
  assert.ok(copy.heights.reduce((a, b) => a + b, 0) <= r.real + 0.5)
})

await check(
  'the left and right lines of the table stand inside the box that shows them, on both sides, as the printer draws them (it clips at the edge of the printable area)',
  async () => {
    await mount(CUT_ROW)
    await printEvent('beforeprint')
    // the copy is hidden on screen: shown as the printer shows it
    await page.emulateMedia({ media: 'print' })
    const r = await page.evaluate(() => {
      const copy = document.querySelector('.ddt-paper > .ddt-pcdoc')
      return [...copy.querySelectorAll(':scope > .ProseMirror > div[style*="overflow: hidden"]')].map((frame) => {
        const f = frame.getBoundingClientRect()
        const t = frame.querySelector('table').getBoundingClientRect()
        return { left: t.left - f.left, right: f.right - t.right, width: f.width }
      })
    })
    await page.emulateMedia({ media: null })
    await printEvent('afterprint')
    assert.ok(r.length >= 3)
    r.forEach((m, i) => {
      assert.ok(m.left >= 0.4 && m.left <= 0.6, `box ${i + 1}: the table starts ${m.left.toFixed(2)}px inside its box`)
      assert.ok(m.right >= 0.4 && m.right <= 0.6, `box ${i + 1}: the table ends ${m.right.toFixed(2)}px inside its box`)
    })
  },
)

await check('the rows in a box stand where they stand on the screen, after several page breaks between rows too', async () => {
  await mount(docOf(4, table([head(), row(cell([text('Scope')]), cell(sentences(30))), ...shortRows(90)], true)))
  const tops = (selector) =>
    page.evaluate((s) => {
      const t = document.querySelector(s)
      const y = t.getBoundingClientRect().top
      return [...t.querySelectorAll(':scope > tbody > tr')].map((r) => r.getBoundingClientRect().top - y)
    }, selector)
  const onScreen = await tops('.ProseMirror > table[data-ddt-split]')
  await printEvent('beforeprint')
  await page.emulateMedia({ media: 'print' })
  const inBox = await tops('.ddt-pcdoc div[style*="overflow: hidden"] table')
  await page.emulateMedia({ media: null })
  await printEvent('afterprint')
  assert.equal(inBox.length, onScreen.length)
  onScreen.forEach((y, i) => assert.ok(Math.abs(inBox[i] - y) < 0.5, `row ${i}: ${inBox[i].toFixed(2)}px in the box, ${y.toFixed(2)}px on the screen`))
})

if (browserName === 'chromium') {
  const PT = 72 / 25.4
  /** Prints the page (the editor makes its copy on beforeprint) and returns the sheets: their words and ink. */
  const printed = async () => sheetsOf(await page.pdf({ preferCSSPageSize: true }))
  const overlaps = (sheets) => {
    const found = []
    sheets.forEach((s, i) => {
      const w = s.words
      for (let a = 0; a < w.length; a++)
        for (let b = a + 1; b < w.length; b++) {
          const x = Math.min(w[a].x1, w[b].x1) - Math.max(w[a].x0, w[b].x0)
          const y = Math.min(w[a].y1, w[b].y1) - Math.max(w[a].y0, w[b].y0)
          if (x > 1 && y > 3) found.push(`sheet ${i + 1}: "${w[a].t}" over "${w[b].t}"`)
        }
    })
    return found
  }

  await check('every sentence of a row cut over many sheets is printed once, and the sheets are the pages of the screen', async () => {
    await mount(docOf(4, table([head(), row(cell([text('Scope')]), cell(sentences(40))), ...shortRows(3)], false)))
    const pages = (await state()).pages
    const sheets = await printed()
    assert.equal(sheets.length, pages)
    const all = sheets.flatMap((s) => s.words.map((w) => w.t))
    for (let i = 1; i <= 40; i++) assert.equal(all.filter((t) => t === `${i}.`).length, 1, `sentence ${i}`)
    for (let i = 0; i < 3; i++) assert.equal(all.filter((t, k) => t === 'Row' && all[k + 1] === String(i)).length, 1, `Row ${i}`)
  })

  await check('a tall merged cell cut at a page end: no text is printed over other text wherever the page end falls', async () => {
    for (const lead of [0, 1, 2, 3, 4, 5, 6]) {
      await mount(merged(lead))
      const pages = (await state()).pages
      const sheets = await printed()
      assert.equal(sheets.length, pages, `${lead} paragraphs before the table: sheets`)
      assert.deepEqual(overlaps(sheets), [], `${lead} paragraphs before the table`)
      const all = sheets.flatMap((s) => s.words.map((w) => w.t))
      for (let i = 1; i <= 30; i++)
        assert.equal(all.filter((t, k) => t === `${i}.` && all[k + 1] === 'The').length >= 1, true, `sentence ${i} of the merged cell is printed`)
    }
  })

  await check('a row that starts a sheet has its top line, under a repeated header and without one', async () => {
    for (const repeatHeader of [true, false]) {
      // a cut row (so the table is printed in boxes), then enough short rows that whole rows open the sheets after it
      await mount(docOf(4, table([head(), row(cell([text('Scope')]), cell(sentences(30))), ...shortRows(90)], repeatHeader)))
      const pages = (await state()).pages
      const sheets = await printed()
      assert.equal(sheets.length, pages)
      let checked = 0
      sheets.forEach((s, i) => {
        // sheets that hold only rows of the table: their first text is a short row, or the header row drawn again over one
        if (i === 0 || !s.words.some((w) => w.t === 'Row') || s.words.some((w) => w.t === 'supplier' || w.t === 'Intro')) return
        const textTop = Math.round(Math.min(...s.words.map((w) => w.y0)) * (288 / 72))
        const [from, to] = [Math.round(s.w * 0.15), Math.round(s.w * 0.85)]
        const lineAt = (y) => {
          let dark = 0
          for (let x = from; x < to; x++) if (s.ink(x, y)) dark++
          return dark > (to - from) * 0.95
        }
        // a whole line of 1 CSS px is 3 pixels high at 288 dpi; half of one, or none, is what a box that cuts it leaves
        let thick = 0
        for (let y = textTop - 40; y < textTop; y++) if (lineAt(y)) thick++
        assert.ok(thick >= 2, `repeatHeader ${repeatHeader}, sheet ${i + 1}: the line over the first row is ${thick} px high`)
        checked++
      })
      assert.ok(checked >= 2, `repeatHeader ${repeatHeader}: ${checked} sheets start with a whole row`)
    }
  })

  await check('Thai text with stacked marks keeps its marks at the edge of a box (nothing is cut off, nothing is lost)', async () => {
    const thai = (i) => `ปั้นกั๊กก๊อกซื้อปู่ปี้ก้ำกิ่งกี่ ${i} ปั้นกั๊กก๊อกซื้อปู่ปี้ก้ำกิ่งกี่ ปั้นกั๊กก๊อกซื้อปู่ปี้ก้ำกิ่งกี่ ปั้นกั๊กก๊อกซื้อปู่ปี้ก้ำกิ่งกี่ ปั้นกั๊กก๊อกซื้อปู่ปี้ก้ำกิ่งกี่`
    await mount(docOf(0, table([head(), row(cell([text('ขอบเขต')]), cell(Array.from({ length: 40 }, (_, i) => text(thai(i + 1))))), ...shortRows(2)])))
    const pages = (await state()).pages
    const sheets = await printed()
    assert.equal(sheets.length, pages)
    // every one of the 40 paragraphs is printed (its number starts its first line)
    const words = sheets.flatMap((s) => s.words.map((w) => w.t))
    const expected = 40 * 'ปั้นกั๊กก๊อกซื้อปู่ปี้ก้ำกิ่งกี่'.length * 5
    const printedChars = words
      .filter((t) => /[ก-๙]/.test(t))
      .join('')
      .replace(/[^ก-๙]/g, '').length
    // the header and the cell on the left add a little: what is printed is at least what was written
    assert.ok(printedChars >= expected, `${printedChars} Thai characters printed, ${expected} written`)
  })

  /** The page numbers that the library draws into the document: the margin boxes are hidden, so the numbers in the PDF are the library's own. */
  const numbered = async (doc) => {
    await page.evaluate(
      ({ doc, layout }) => {
        window.__marginRule ??= window.CSSMarginRule
        delete window.CSSMarginRule
        document.getElementById('no-margin-box')?.remove()
        const style = document.createElement('style')
        style.id = 'no-margin-box'
        style.textContent = '@media print{@page{@bottom-right{content:none!important}}}'
        document.head.appendChild(style)
        window.ed?.destroy()
        window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc, layout, showPageNumbers: true })
        window.ed.layoutNow()
      },
      { doc, layout },
    )
    const pages = (await state()).pages
    const dir = mkdtempSync(join(tmpdir(), 'ddt-pc-'))
    try {
      writeFileSync(join(dir, 'o.pdf'), await page.pdf({ preferCSSPageSize: true }))
      const bbox = execFileSync('pdftotext', ['-bbox', join(dir, 'o.pdf'), '-'], { encoding: 'utf8' })
      const sheets = bbox
        .split('<page ')
        .slice(1)
        .map((sheet) => {
          const words = [...sheet.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)].map((m) => ({
            y0: +m[2],
            t: m[5],
          }))
          const nums = []
          words.forEach((a, i) => {
            if (/^\d+$/.test(a.t) && words[i + 1]?.t === '/' && /^\d+$/.test(words[i + 2]?.t ?? '') && Math.abs(words[i + 1].y0 - a.y0) < 2)
              nums.push(`${a.t} / ${words[i + 2].t}`)
          })
          return nums
        })
      return { pages, sheets }
    } finally {
      rmSync(dir, { recursive: true, force: true })
      await page.evaluate(() => {
        window.CSSMarginRule = window.__marginRule
        document.getElementById('no-margin-box')?.remove()
      })
    }
  }
  await check(
    'with the page numbers drawn into the document, a table with a cut row has its number on every sheet, once, and the sheets are the pages of the screen',
    async () => {
      const { pages, sheets } = await numbered(CUT_ROW)
      assert.equal(sheets.length, pages)
      sheets.forEach((n, i) => assert.deepEqual(n, [`${i + 1} / ${pages}`], `sheet ${i + 1}`))
    },
  )
  /**
   * How thick the left line, the right line and a line between the columns are on every sheet of the table, in pt of ink (darkness summed across the line at 600 dpi), with
   * everything outside the printable area cut off, as Safari prints it.
   */
  const lineThickness = async (doc, margins) => {
    await mount(doc, { layout: { marginsMm: margins } })
    const pdf = await page.pdf({ preferCSSPageSize: true })
    const dir = mkdtempSync(join(tmpdir(), 'ddt-pcl-'))
    try {
      writeFileSync(join(dir, 'o.pdf'), pdf)
      const R = 600
      execFileSync('pdftoppm', ['-r', String(R), '-gray', join(dir, 'o.pdf'), join(dir, 'p')])
      const sheets = []
      for (const f of readdirSync(dir)
        .filter((f) => f.endsWith('.pgm'))
        .sort()) {
        const buf = readFileSync(join(dir, f))
        const m = buf
          .subarray(0, 40)
          .toString('latin1')
          .match(/^P5\s+(\d+)\s+(\d+)\s+255\s/)
        const w = +m[1]
        const h = +m[2]
        const d = buf.subarray(m[0].length)
        const leftEdge = Math.round((margins.left * R) / 25.4)
        const rightEdge = w - Math.round((margins.right * R) / 25.4)
        // darkness across x in [from, to), at the rows in the middle of the sheet where a vertical line stands; the median of the rows
        const across = (from, to) => {
          const values = []
          for (let y = Math.floor(h * 0.25); y < h * 0.75; y += 5) {
            let sum = 0
            for (let x = Math.max(from, leftEdge); x < Math.min(to, rightEdge); x++) sum += (255 - d[y * w + x]) / 255
            values.push((sum * 72) / R)
          }
          values.sort((a, b) => a - b)
          return values[Math.floor(values.length / 2)]
        }
        const pad = Math.round(R / 8)
        sheets.push({ left: across(leftEdge - pad, leftEdge + pad), right: across(rightEdge - pad, rightEdge + pad) })
      }
      return sheets
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
  await check(
    'the left and right lines of a table cut in boxes are whole on every sheet that holds it: as thick as a line between the columns (0.55 pt of ink), with the sheet cut at the printable area',
    async () => {
      for (const margins of [
        { top: 15, right: 15, bottom: 15, left: 15 },
        { top: 25.4, right: 25.4, bottom: 25.4, left: 25.4 },
      ]) {
        const tableSheets = await lineThickness(CUT_ROW, margins)
        assert.ok(tableSheets.length >= 4, 'the table stands on at least two full sheets')
        // the line is 1 CSS px = 0.75 pt wide in #444: about 0.55 pt of full-black ink; a line cut in half by the edge of the printable area gives about 0.27 pt
        const reference = 0.55
        tableSheets.forEach((t, i) => {
          // the first and the last sheets hold only a part of the table; the middle ones are full height, which is where the lines are measured
          if (i === 0 || i === tableSheets.length - 1) return
          assert.ok(
            t.left >= reference * 0.75,
            `margins ${margins.left} mm, sheet ${i + 1}: the left line is ${t.left.toFixed(3)} pt, a whole line is ${reference} pt`,
          )
          assert.ok(
            t.right >= reference * 0.75,
            `margins ${margins.left} mm, sheet ${i + 1}: the right line is ${t.right.toFixed(3)} pt, a whole line is ${reference} pt`,
          )
        })
      }
    },
  )

  void PT
}

// Text that a box clips is written into the PDF by WebKit all the same (a search in Safari's PDF found every line once per sheet), so what a box does not show
// has to be invisible. Every word below is unique (q<n>z): in all the boxes together it is visible exactly once, in the box that shows it.
let token = 0
const words = (n) => Array.from({ length: n }, () => `q${token++}z`).join(' ')
const items = (n) => ({ type: 'orderedList', content: Array.from({ length: n }, () => ({ type: 'listItem', content: [text(words(5))] })) })
const MIXED = () => {
  token = 0
  const nested = table(Array.from({ length: 14 }, () => row(cell([text(words(2))]), cell([text(words(2))]))))
  return docOf(
    3,
    table(
      [
        head(),
        row(cell([text(words(1))]), cell([...Array.from({ length: 12 }, () => text(words(6))), items(24), text(words(600)), nested, text(words(300))])),
        row(cell([text(words(8))], false, { rowspan: 2 }), cell(Array.from({ length: 30 }, () => text(words(4))))),
        row(cell(Array.from({ length: 20 }, () => text(words(4))))),
      ],
      true,
    ),
    1,
  )
}

await check('a box shows its part of the table and nothing else: every word is visible once, what is clipped away is invisible (lists, a long paragraph, a nested table, a merged cell)', async () => {
  await mount(MIXED())
  const pages = await page.evaluate(() => window.ed.getPageCount())
  assert.ok(pages >= 5, `the table runs over several pages: ${pages}`)
  await printEvent('beforeprint')
  await page.emulateMedia({ media: 'print' })
  const r = await page.evaluate((count) => {
    const frames = [...document.querySelectorAll('.ddt-pcdoc > .ProseMirror > div[style*="overflow: hidden"]')]
    const seen = new Array(count).fill(0)
    const clippedButVisible = []
    const markers = []
    const range = document.createRange()
    frames.forEach((frame, k) => {
      const box = frame.getBoundingClientRect()
      const shows = (rect) => rect.bottom > box.top + 1 && rect.top < box.bottom - 1
      const walker = document.createTreeWalker(frame, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const visible = getComputedStyle(node.parentElement).visibility === 'visible'
        for (const match of node.data.matchAll(/q(\d+)z/g)) {
          range.setStart(node, match.index)
          range.setEnd(node, match.index + match[0].length)
          const inside = shows(range.getClientRects()[0])
          if (visible && inside) seen[Number(match[1])]++
          if (visible && !inside) clippedButVisible.push(`box ${k + 1}: ${match[0]}`)
        }
      }
      for (const li of frame.querySelectorAll('li')) {
        range.selectNodeContents(li)
        const first = range.getClientRects()[0]
        const visible = getComputedStyle(li).visibility === 'visible'
        if (first && visible !== shows(first)) markers.push(`box ${k + 1}: ${li.textContent.slice(0, 12)} marker ${visible ? 'visible' : 'hidden'}`)
      }
    })
    return { boxes: frames.length, missing: seen.flatMap((n, i) => (n === 0 ? [i] : [])), twice: seen.flatMap((n, i) => (n > 1 ? [i] : [])), clippedButVisible, markers }
  }, token)
  await page.emulateMedia({ media: null })
  await printEvent('afterprint')
  assert.ok(r.boxes >= 4, `boxes: ${r.boxes}`)
  assert.deepEqual(r.missing.slice(0, 10), [], `${r.missing.length} words are visible in no box`)
  assert.deepEqual(r.twice.slice(0, 10), [], `${r.twice.length} words are visible in two boxes`)
  assert.deepEqual(r.clippedButVisible.slice(0, 10), [], `${r.clippedButVisible.length} clipped words are still visible`)
  assert.deepEqual(r.markers.slice(0, 10), [], 'a list marker is visible only in the box that shows its first line')
})

await q.finish()
