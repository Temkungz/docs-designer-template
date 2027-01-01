// QA: printing the header and the footer (0.32.0), and the width of the printed page (a Safari 27.0.1 fix). Chromium only for the PDF checks (page.pdf, pdftotext).
// Run: node tests/browser/qa/header-footer-print.spec.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createQa } from './_qa.mjs'
import { K, PT, sheetsOf } from './_pdf.mjs'
import { browserName } from '../_shared/harness.mjs'

const q = await createQa('header-footer-print')
const { page, check, chromiumCheck } = q

const T = (t, ...marks) => ({ type: 'text', text: t, ...(marks.length ? { marks } : {}) })
const P = (content, attrs) => ({ type: 'paragraph', ...(attrs ? { attrs } : {}), ...(content.length ? { content } : {}) })
const D = (...paras) => ({ type: 'doc', content: paras })
const words = (n, tag) => Array.from({ length: n }, (_, i) => `${tag}${i} lorem ipsum dolor sit amet`).join(' ')
const body = (n = 30) => ({ type: 'doc', content: Array.from({ length: n }, (_, i) => P([T(`S${i} ` + words(18, `P${i}-`))])) })
const layoutOf = (extra = {}) => ({ size: 'A4', marginsMm: { top: 25.4, right: 25.4, bottom: 25.4, left: 25.4 }, lineHeight: 1.3, ...extra })
const doc = (headerFooter, layout = {}, content = body()) => ({ version: 'doc@1', layout: layoutOf(layout), content, ...(headerFooter ? { headerFooter } : {}) })
const HEADER = { header: { default: D(P([T('HEADDEF')], { textAlign: 'right' })), first: D(P([T('HEADFIRST')], { textAlign: 'center' })) } }
const FOOTER = { footer: { default: D(P([T('FOOT '), { type: 'pageNumber' }, T(' OF '), { type: 'pageCount' }], { textAlign: 'center' })) } }
const MM = 72 / 25.4

const mount = (value, opts = {}) =>
  page.evaluate(
    ({ value, opts }) => {
      window.ed?.destroy()
      window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value, ...opts })
      window.ed.layoutNow()
    },
    { value, opts },
  )
const printEvent = (name) => page.evaluate((n) => window.dispatchEvent(new Event(n)), name)

/** The words of every sheet of a PDF: [[{ x0, y0, x1, y1, t }]] (pt). */
function wordsOf(pdf) {
  const dir = mkdtempSync(join(tmpdir(), 'ddt-hfp-'))
  try {
    writeFileSync(join(dir, 'o.pdf'), pdf)
    const bbox = execFileSync('pdftotext', ['-bbox', join(dir, 'o.pdf'), '-'], { encoding: 'utf8' })
    return bbox
      .split('<page ')
      .slice(1)
      .map((s) => [...s.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)].map((m) => ({ x0: +m[1], y0: +m[2], x1: +m[3], y1: +m[4], t: m[5] })))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
/** Mounts, fires beforeprint like the browser does, prints to a PDF, fires afterprint. */
async function printed(value, opts = {}) {
  await mount(value, opts)
  const pages = await page.evaluate(() => window.ed.getPageCount())
  await printEvent('beforeprint')
  const pdf = await page.pdf({ preferCSSPageSize: true })
  await printEvent('afterprint')
  return { pages, sheets: wordsOf(pdf), pdf }
}

/**
 * How far above the bottom edge of the sheet (mm) the digits of a printed page number stand: their lowest ink, so their baseline. Read from the pixels
 * (`sheetsOf`), not from the word box of pdftotext: that box goes by the metrics of the font, and the number is in the system's own font. macOS `system-ui`
 * goes into the PDF as Type 3, and its box ends about 2.5 mm below the baseline. Only the 25 mm at the foot is read, which the text of the page stays out of.
 */
function baselineMm(sheet, digits) {
  const foot = Math.round(sheet.h - 25 * MM * K)
  let lowest = -1
  for (const d of digits)
    for (let x = Math.ceil(d.x0 * K); x < Math.floor(d.x1 * K); x++)
      for (let y = sheet.h - 1; y >= foot && y > lowest; y--) if (sheet.ink(x, y)) lowest = y
  return lowest < 0 ? Infinity : (sheet.h - lowest - 1) / K / MM
}
/** The number's 16 px line ends 15 mm above the bottom edge, as on screen; the baseline of its 10 pt text is 3 to 4 px higher (by the font and by who draws it). */
const NUMBER_BASELINE_MM = 15 + (3.5 * 25.4) / 96

/** Where the paragraphs are on the screen: { i: { page, mm } } (mm from the top of their sheet, the first line), from the text range of "S<i>". */
const screenOf = () =>
  page.evaluate(() => {
    const mm = 96 / 25.4
    const cards = [...document.querySelectorAll('.ddt-pagecard')].map((c) => c.getBoundingClientRect())
    const out = {}
    const walker = document.createTreeWalker(document.querySelector('.ProseMirror'), NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const m = /^S(\d+) /.exec(n.data)
      if (!m || n.parentElement.closest('.ddt-pcdoc')) continue
      const r = document.createRange()
      r.setStart(n, 0)
      r.setEnd(n, 2)
      const rect = r.getClientRects()[0]
      const pg = cards.findIndex((c, k) => rect.top >= c.top - 1 && (k === cards.length - 1 || rect.top < cards[k + 1].top - 1))
      out[m[1]] = { page: pg, mm: (rect.top - cards[pg].top) / mm }
    }
    return out
  })
const bodyWords = (w) => w.filter((x) => /^S\d+$/.test(x.t))
const at = (w, t) => w.filter((x) => x.t === t).map((x) => x.y0 / MM)
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a.toFixed(2)} vs ${b.toFixed(2)} (tolerance ${tol})`)

/** The printed text stands where the screen draws it: on the same sheet, at the same distance from its top (one offset for all: the glyph box of the PDF against the line box of the screen). */
async function sameAsScreen(value, opts, what) {
  const { pages, sheets } = await printed(value, opts)
  const screen = await screenOf()
  assert.equal(sheets.length, pages, `${what}: ${sheets.length} sheets for ${pages} pages`)
  const deltas = []
  const seen = {}
  sheets.forEach((w, k) =>
    bodyWords(w).forEach((x) => {
      const n = x.t.slice(1)
      seen[n] = k
      assert.ok(screen[n], `${what}: paragraph ${n} is on the sheet but not on the screen`)
      assert.equal(k, screen[n].page, `${what}: paragraph ${n} is on sheet ${k + 1}, on screen page ${screen[n].page + 1}`)
      deltas.push(x.y0 / MM - screen[n].mm)
    }),
  )
  assert.equal(Object.keys(seen).length, Object.keys(screen).length, `${what}: every paragraph is printed once`)
  const lefts = sheets.filter((w) => bodyWords(w).length).map((w) => Math.min(...bodyWords(w).map((x) => x.x0)) / MM)
  assert.ok(Math.max(...lefts) - Math.min(...lefts) < 0.3, `${what}: the text starts at the same distance from the left edge on every sheet: ${lefts.map((v) => v.toFixed(1)).join(' ')}`)
  const lo = Math.min(...deltas)
  const hi = Math.max(...deltas)
  assert.ok(hi - lo < 0.45, `${what}: the printed text is not at the screen's place: offsets ${lo.toFixed(2)}..${hi.toFixed(2)} mm`)
  assert.ok(Math.abs(lo) < 2, `${what}: offset ${lo.toFixed(2)} mm`)
  return { pages, sheets, screen }
}

await chromiumCheck('header, footer and text of every sheet stand where the screen draws them (A4, 25.4 mm margins, different first page)', async () => {
  const { sheets } = await sameAsScreen(doc({ ...HEADER, ...FOOTER }, { differentFirstPage: true }), {}, 'A4')
  assert.ok(sheets.length >= 8)
  const head = (k) => sheets[k].filter((x) => x.t.startsWith('HEAD'))
  const foot = (k) => sheets[k].filter((x) => x.t === 'FOOT')
  assert.equal(head(0)[0].t, 'HEADFIRST', 'the first sheet has its own header')
  assert.equal(foot(0).length, 0, 'and no footer: the first-page footer is empty')
  const ys = new Set()
  sheets.forEach((w, k) => {
    if (k > 0) {
      assert.equal(head(k)[0].t, 'HEADDEF', `sheet ${k + 1} header`)
      assert.equal(foot(k).length, 1, `sheet ${k + 1} footer`)
      const n = w.filter((x) => /^\d+$/.test(x.t) && Math.abs(x.y0 - foot(k)[0].y0) < 1).map((x) => x.t)
      assert.deepEqual(n, [String(k + 1), String(sheets.length)], `sheet ${k + 1}: the fields say ${n.join(' of ')}`)
      ys.add(foot(k)[0].y0.toFixed(1))
    }
    ys.add('h' + head(k)[0].y0.toFixed(1))
  })
  assert.equal(ys.size, 2, `the header stands at one height and the footer at one height on every sheet: ${[...ys]}`)
  const screenBoxes = await page.evaluate(() => {
    const mm = 96 / 25.4
    const cards = [...document.querySelectorAll('.ddt-pagecard')].map((c) => c.getBoundingClientRect())
    const box = (kind, pg) => document.querySelector(`.ddt-hf-box[data-ddt-hf="${kind}"][data-ddt-page="${pg}"]`)?.getBoundingClientRect()
    const h = box('header', 3)
    const f = box('footer', 3)
    return { header: (h.top - cards[2].top) / mm, footer: (f.top - cards[2].top) / mm }
  })
  near(head(2)[0].y0 / MM, screenBoxes.header, 1.2, 'the header is as high as on the screen')
  near(foot(2)[0].y0 / MM, screenBoxes.footer, 1.2, 'the footer is as high as on the screen')
})

await chromiumCheck('the sheets are right on other paper sizes, landscape and margins (header, footer, text, fields)', async () => {
  const cases = [
    ['A5', { size: 'A5' }],
    ['Letter landscape', { size: 'Letter', orientation: 'landscape' }],
    ['A3', { size: 'A3', marginsMm: { top: 40, right: 30, bottom: 40, left: 30 } }],
    ['small margins 8 mm', { marginsMm: { top: 8, right: 8, bottom: 8, left: 8 } }],
    ['custom 150 x 220 mm', { size: 'custom', customSizeMm: { width: 150, height: 220 } }],
  ]
  for (const [name, layout] of cases) {
    const { sheets } = await sameAsScreen(doc({ ...HEADER, ...FOOTER }, layout, body(26)), {}, name)
    assert.ok(sheets.length >= 3, name)
    sheets.forEach((w, k) => {
      assert.equal(w.filter((x) => x.t === 'FOOT').length, 1, `${name}: footer on sheet ${k + 1}`)
      assert.ok(w.some((x) => x.t === 'HEADDEF'), `${name}: header on sheet ${k + 1}`)
    })
  }
})

await chromiumCheck('a header only, a footer only, and a header taller than the top margin print where the screen draws them', async () => {
  await sameAsScreen(doc(HEADER), {}, 'header only')
  await sameAsScreen(doc(FOOTER), {}, 'footer only')
  const tall = { header: { default: D(P([T('TALL1')]), P([T('TALL2')]), P([T('TALL3')]), P([T('TALL4')]), P([T('TALL5')])) } }
  const { sheets } = await sameAsScreen(doc(tall, { marginsMm: { top: 10, right: 25.4, bottom: 25.4, left: 25.4 } }), {}, 'tall header')
  const top = Math.min(...bodyWords(sheets[1]).map((x) => x.y0)) / MM
  assert.ok(top > 30, `the text starts below a tall header (${top.toFixed(1)} mm)`)
})

await chromiumCheck('the old page number is not printed next to a footer; without a footer it is printed once on every sheet (also with a header)', async () => {
  const withFooter = await printed(doc({ ...FOOTER }), { showPageNumbers: true })
  withFooter.sheets.forEach((w, k) => assert.equal(w.filter((x) => x.t === '/').length, 0, `sheet ${k + 1}: no "n / N" next to the footer`))
  for (const [name, value] of [
    ['header only', doc(HEADER)],
    ['no header or footer', doc(undefined)],
  ]) {
    const r = await printed(value, { showPageNumbers: true })
    const pixels = sheetsOf(r.pdf)
    r.sheets.forEach((w, k) => {
      const slash = w.filter((x) => x.t === '/')
      assert.equal(slash.length, 1, `${name}, sheet ${k + 1}: one number`)
      const digits = w.filter((x) => Math.abs(x.y0 - slash[0].y0) < 1 && /^\d+$/.test(x.t))
      assert.deepEqual(digits.map((x) => x.t), [String(k + 1), String(r.sheets.length)], `${name}, sheet ${k + 1}`)
      near(baselineMm(pixels[k], digits), NUMBER_BASELINE_MM, 0.5, `${name}, sheet ${k + 1}: the number stands 15 mm above the bottom edge (its baseline)`)
    })
  }
})

await chromiumCheck('a document without header and footer prints as before: no print copy, the margins of the layout in @page, and no change of the text', async () => {
  await mount(doc(undefined, { marginsMm: { top: 20, right: 15, bottom: 30, left: 25 } }))
  const rules = await page.evaluate(() => [...document.querySelectorAll('style[data-ddt-print],style[data-ddt-print-fallback]')].map((s) => s.textContent).join('\n'))
  assert.match(rules, /margin:20mm 15mm 30mm 25mm/)
  await printEvent('beforeprint')
  assert.equal(await page.evaluate(() => document.querySelectorAll('.ddt-pcdoc').length), 0, 'no copy')
  await printEvent('afterprint')
  const r = await printed(doc(undefined, { marginsMm: { top: 20, right: 15, bottom: 30, left: 25 } }))
  const w = r.sheets[1].filter((x) => /^(S\d+|P\d+-\d+|lorem|ipsum|dolor|sit|amet)$/.test(x.t))
  near(Math.min(...w.map((x) => x.y0)) / MM, 20.2, 0.8, 'the text starts at the top margin')
})

await chromiumCheck('with a header or footer the copy makes the sheets, the real document stays as it is and afterprint takes the copy away', async () => {
  await mount(doc({ ...HEADER, ...FOOTER }))
  const rules = await page.evaluate(() => [...document.querySelectorAll('style[data-ddt-print]')].map((s) => s.textContent).join('\n'))
  assert.match(rules, /margin:5mm 25.4mm 5mm 25.4mm/, '@page margins are small')
  await page.evaluate(() => window.ed.tiptap.commands.setTextSelection({ from: 12, to: 40 }))
  const snap = () => page.evaluate(() => ({ html: document.querySelector('.ddt-host:not(.ddt-pcdoc) .ProseMirror').innerHTML, doc: JSON.stringify(window.ed.tiptap.state.doc.toJSON()), hf: JSON.stringify(window.ed.getHeaderFooter()), sel: `${window.ed.tiptap.state.selection.from}-${window.ed.tiptap.state.selection.to}`, undo: window.ed.tiptap.can().undo() }))
  const before = await snap()
  await printEvent('beforeprint')
  assert.equal(await page.evaluate(() => document.querySelectorAll('.ddt-pcdoc').length), 1)
  assert.deepEqual(await snap(), before, 'the real document is not touched while the copy stands')
  await printEvent('beforeprint')
  assert.equal(await page.evaluate(() => document.querySelectorAll('.ddt-pcdoc').length), 1, 'two beforeprint leave one copy')
  await printEvent('afterprint')
  assert.equal(await page.evaluate(() => document.querySelectorAll('.ddt-pcdoc,.ddt-hf-printed').length), 0, 'the copy and its boxes are gone')
  assert.deepEqual(await snap(), before)
})

await check('every engine: beforeprint makes the sheets (one header and one footer for every page, the first page its own), afterprint takes them away', async () => {
  await mount(doc({ ...HEADER, ...FOOTER }, { differentFirstPage: true }))
  const pages = await page.evaluate(() => window.ed.getPageCount())
  await printEvent('beforeprint')
  const r = await page.evaluate(() => {
    const copy = document.querySelector('.ddt-pcdoc')
    const text = (kind) => [...copy.querySelectorAll(`[data-ddt-hf-print="${kind}"]`)].map((e) => e.textContent)
    const openers = [...copy.querySelectorAll('.ddt-pagebreak[data-ddt-page]')].filter((e) => e.style.getPropertyValue('break-before') === 'page')
    return { header: text('header'), footer: text('footer'), openers: openers.length, hidden: getComputedStyle(document.querySelector('.ddt-hf-layer')).display }
  })
  await printEvent('afterprint')
  assert.equal(r.header.length, pages, 'a header for every page')
  assert.equal(r.header.filter((t) => t === 'HEADFIRST').length, 1, 'the first page has its own header')
  assert.equal(r.header.filter((t) => t === 'HEADDEF').length, pages - 1)
  assert.equal(r.footer.length, pages - 1, 'a footer for every page but the first (its own footer is empty)')
  assert.ok(r.footer.includes(`FOOT 2 OF ${pages}`) && r.footer.includes(`FOOT 3 OF ${pages}`), r.footer.join('|'))
  assert.equal(r.openers, pages - 1, 'one box opens every sheet after the first')
  assert.equal(await page.evaluate(() => document.querySelectorAll('.ddt-pcdoc,[data-ddt-hf-print]').length), 0)
})

await chromiumCheck('printing while the header and the footer are open: no lines, labels or dimming on the paper, and what was typed is printed', async () => {
  await mount(doc({ ...HEADER, ...FOOTER }))
  await page.evaluate(() => window.ed.editHeaderFooter('header', { page: 2 }))
  await page.keyboard.type('TYPEDNOW')
  const live = await page.evaluate(() => document.querySelectorAll('.ddt-hf-live,.ddt-hf-marks').length)
  assert.ok(live > 0, 'the mode is open')
  await printEvent('beforeprint')
  const pdf = await page.pdf({ preferCSSPageSize: true })
  await printEvent('afterprint')
  const sheets = wordsOf(pdf)
  const flat = sheets.flat().map((x) => x.t)
  assert.ok(!flat.some((t) => /^(Header|Footer)$/.test(t)), 'no Header / Footer label on the paper')
  assert.ok(flat.includes('TYPEDNOW') || flat.some((t) => t.includes('TYPEDNOW')), 'the text typed in the open header is printed')
  const dir = mkdtempSync(join(tmpdir(), 'ddt-hfp-'))
  try {
    writeFileSync(join(dir, 'o.pdf'), pdf)
    execFileSync('pdftoppm', ['-r', '50', '-gray', '-f', '2', '-l', '2', join(dir, 'o.pdf'), join(dir, 'p')])
    const out = execFileSync('sh', ['-c', `ls ${dir}/p*.pgm | head -1`], { encoding: 'utf8' }).trim()
    const { readFileSync } = await import('node:fs')
    const buf = readFileSync(out)
    const head = buf.subarray(0, 40).toString('latin1').match(/^P5\s+(\d+)\s+(\d+)\s+255\s/)
    const w = +head[1]
    const h = +head[2]
    const data = buf.subarray(head[0].length)
    let dashed = 0
    // a dashed grey line across the paper at the edge of the header or footer would show as a long horizontal run of mid-grey in the margin rows
    for (let y = 0; y < h; y++) {
      let run = 0
      for (let x = 0; x < w; x++) if (data[y * w + x] < 235 && data[y * w + x] > 40) run++
      if (run > w * 0.6) dashed++
    }
    assert.equal(dashed, 0, 'no line across the paper')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

await chromiumCheck('a table with a row cut over pages: every sheet has its top margin, header, footer and the text of the screen', async () => {
  const cell = (c) => ({ type: 'tableCell', content: c })
  const rowOf = (...cs) => ({ type: 'tableRow', content: cs })
  const long = Array.from({ length: 70 }, (_, i) => P([T(`T${i} ` + words(6, `c${i}-`))]))
  const content = { type: 'doc', content: [P([T('S0 intro ' + words(10, 'a'))]), { type: 'table', content: [rowOf(cell([P([T('left')])]), cell(long)), rowOf(cell([P([T('x')])]), cell([P([T('y')])]))] }, P([T('S1 after ' + words(10, 'b'))])] }
  const r = await printed(doc({ ...HEADER, ...FOOTER }, {}, content))
  assert.ok(r.sheets.length >= 3, `${r.sheets.length} sheets`)
  assert.equal(r.sheets.length, r.pages)
  r.sheets.forEach((w, k) => {
    assert.ok(w.some((x) => x.t === 'HEADDEF' || x.t === 'HEADFIRST'), `sheet ${k + 1} header`)
    if (k > 0) near(Math.min(...w.filter((x) => /^(T\d+|c\d+-\d+|lorem|ipsum|dolor|sit|amet)$/.test(x.t)).map((x) => x.y0)) / MM, 25.6, 0.8, `sheet ${k + 1}: the cell text starts at the top margin`)
  })
  const flat = r.sheets.flat().map((x) => x.t)
  for (let i = 0; i < 70; i++) assert.equal(flat.filter((t) => t === `T${i}`).length, 1, `T${i} printed once`)
})

await chromiumCheck('several editors on one page, each with its own header and footer, print their own sheets', async () => {
  await page.evaluate(
    ({ a, b }) => {
      window.ed?.destroy()
      document.getElementById('app').innerHTML = '<div id="e1"></div><div id="e2"></div>'
      window.e1 = DDT.createDocumentEditor({ element: document.getElementById('e1'), value: a })
      window.e2 = DDT.createDocumentEditor({ element: document.getElementById('e2'), value: b })
      window.e1.layoutNow()
      window.e2.layoutNow()
    },
    {
      a: doc({ header: { default: D(P([T('AAHEAD')])) }, footer: { default: D(P([{ type: 'pageNumber' }])) } }, {}, body(12)),
      b: doc({ header: { default: D(P([T('BBHEAD')])) } }, { size: 'A5' }, body(12)),
    },
  )
  await printEvent('beforeprint')
  const sheets = wordsOf(await page.pdf({ preferCSSPageSize: true }))
  await printEvent('afterprint')
  const heads = sheets.map((w) => (w.some((x) => x.t === 'AAHEAD') ? 'A' : w.some((x) => x.t === 'BBHEAD') ? 'B' : '?'))
  assert.ok(!heads.includes('?'), `every sheet has a header: ${heads.join('')}`)
  assert.match(heads.join(''), /^A+B+$/, `the sheets of A come first, then B: ${heads.join('')}`)
  await page.evaluate(() => {
    window.e1.destroy()
    window.e2.destroy()
    document.getElementById('app').innerHTML = ''
  })
})

/**
 * Several editors on one page. `noNamedPages` stands for Safari: no page margin boxes (the sign the library goes by) and no `@page` of its own for each
 * editor (`page:auto`), so the unnamed `@page` of the last editor is used for every sheet.
 */
const mountMany = (values, { noNamedPages = false, options = [] } = {}) =>
  page.evaluate(
    ({ values, noNamedPages, options }) => {
      window.ed?.destroy()
      window.eds?.forEach((e) => e.destroy())
      window.__marginRule ||= window.CSSMarginRule
      document.getElementById('safari')?.remove()
      if (noNamedPages) {
        delete window.CSSMarginRule
        const style = document.createElement('style')
        style.id = 'safari'
        style.textContent = '.ddt-root{page:auto!important}'
        document.head.appendChild(style)
      } else if (window.__marginRule) window.CSSMarginRule = window.__marginRule
      document.getElementById('app').innerHTML = values.map((_, i) => `<div id="m${i}"></div>`).join('')
      window.eds = values.map((value, i) => DDT.createDocumentEditor({ element: document.getElementById(`m${i}`), value, ...(options[i] ?? {}) }))
      window.eds.forEach((e) => e.layoutNow())
    },
    { values, noNamedPages, options },
  )
const unmountMany = () =>
  page.evaluate(() => {
    window.eds?.forEach((e) => e.destroy())
    window.eds = []
    document.getElementById('safari')?.remove()
    if (window.__marginRule) window.CSSMarginRule = window.__marginRule
    document.getElementById('app').innerHTML = ''
  })
/** Runs a check with several editors and takes them away also when it fails, so that the checks after it start clean. */
const many = (fn) => async () => {
  try {
    await fn()
  } finally {
    await unmountMany()
  }
}
async function printedMany(values, setup) {
  await mountMany(values, setup)
  const pages = await page.evaluate(() => window.eds.reduce((n, e) => n + e.getPageCount(), 0))
  await printEvent('beforeprint')
  const pdf = await page.pdf({ preferCSSPageSize: true })
  await printEvent('afterprint')
  return { pages, sheets: wordsOf(pdf), pdf }
}
const tableDoc = () => {
  const cell = (c) => ({ type: 'tableCell', content: c })
  const rowOf = (...cs) => ({ type: 'tableRow', content: cs })
  const long = Array.from({ length: 50 }, (_, i) => P([T(`T${i} ` + words(6, `c${i}-`))]))
  return { type: 'doc', content: [P([T('S0 intro ' + words(10, 'a'))]), { type: 'table', content: [rowOf(cell([P([T('left')])]), cell(long))] }] }
}

await chromiumCheck('without named pages (Safari), editors with and without a header or footer on one page print as with named pages: no blank sheet, the margins of each', many(async () => {
  const hf = doc({ ...HEADER, ...FOOTER }, {}, body(10))
  const plain = doc(undefined, {}, body(9))
  const cut = doc(undefined, {}, tableDoc())
  for (const [name, values] of [
    ['with, without', [hf, plain]],
    ['without, with', [plain, hf]],
    ['without (split table), with, without', [cut, hf, plain]],
  ]) {
    const reference = await printedMany(values)
    assert.equal(reference.sheets.length, reference.pages, `${name}: the reference is right`)
    const r = await printedMany(values, { noNamedPages: true })
    assert.equal(r.sheets.length, r.pages, `${name}: ${r.sheets.length} sheets for ${r.pages} pages`)
    r.sheets.forEach((w, k) => {
      const ref = reference.sheets[k]
      assert.equal(w.length, ref.length, `${name}, sheet ${k + 1}: the same words`)
      w.forEach((x, i) => {
        assert.equal(x.t, ref[i].t, `${name}, sheet ${k + 1}, word ${i}`)
        near(x.y0 / MM, ref[i].y0 / MM, 0.6, `${name}, sheet ${k + 1}, "${x.t}" down`)
        near(x.x0 / MM, ref[i].x0 / MM, 0.6, `${name}, sheet ${k + 1}, "${x.t}" across`)
      })
    })
  }
}))

await chromiumCheck('without named pages, the page number of an editor without a header or footer still stands once on every one of its sheets', many(async () => {
  const r = await printedMany([doc(undefined, {}, body(9)), doc(HEADER, {}, body(9))], { noNamedPages: true, options: [{ showPageNumbers: true }] })
  assert.equal(r.sheets.length, r.pages)
  const pixels = sheetsOf(r.pdf)
  const numbered = r.sheets.map((w, i) => ({ w, sheet: pixels[i] })).filter(({ w }) => !w.some((x) => x.t.startsWith('HEAD')))
  assert.ok(numbered.length >= 2)
  numbered.forEach(({ w, sheet }, k) => {
    const slash = w.filter((x) => x.t === '/')
    assert.equal(slash.length, 1, `sheet ${k + 1}: one number`)
    const digits = w.filter((x) => Math.abs(x.y0 - slash[0].y0) < 1 && /^\d+$/.test(x.t))
    near(baselineMm(sheet, digits), NUMBER_BASELINE_MM, 0.5, `sheet ${k + 1}: 15 mm above the bottom edge (its baseline)`)
  })
}))

await check('without page margin boxes the print margins of every editor follow its neighbours: small while one of them prints a header or footer, their own otherwise', many(async () => {
  const margins = () =>
    page.evaluate(() =>
      window.eds.map((e) => {
        const id = e.tiptap.view.dom.closest('.ddt-root').getAttribute('data-ddt-id')
        const css = document.querySelector(`style[data-ddt-print-fallback="${id}"]`).textContent
        return /margin:([\d.]+)mm [\d.]+mm ([\d.]+)mm/.exec(css).slice(1).join('/')
      }),
    )
  const plain = doc(undefined, {}, body(3))
  const withHeader = doc(HEADER, {}, body(3))
  await mountMany([withHeader, plain], { noNamedPages: true })
  assert.deepEqual(await margins(), ['5/5', '5/5'])
  await page.evaluate((value) => window.eds[0].setValue(value), plain)
  assert.deepEqual(await margins(), ['25.4/25.4', '25.4/25.4'], 'the header is gone')
  await page.evaluate((value) => window.eds[0].setHeaderFooter(value), HEADER)
  assert.deepEqual(await margins(), ['5/5', '5/5'], 'and back')
  await page.evaluate(() => window.eds.shift().destroy())
  assert.deepEqual(await margins(), ['25.4/25.4'], 'the neighbour with the header is destroyed')
  await mountMany([plain, withHeader], { noNamedPages: true })
  assert.deepEqual(await margins(), ['5/5', '5/5'], 'the order does not matter')
  await mountMany([withHeader, plain], { noNamedPages: true, options: [{}, { printOnly: false }] })
  assert.deepEqual(await margins(), ['5/5', '5/5'], 'an editor with printOnly: false does not override them')
  await mountMany([plain, plain], { noNamedPages: true })
  assert.deepEqual(await margins(), ['25.4/25.4', '25.4/25.4'], 'no header or footer: as before')
  if (browserName === 'chromium') {
    await mountMany([withHeader, plain])
    assert.deepEqual(await margins(), ['5/5', '25.4/25.4'], 'with page margin boxes (Chrome, Edge) each editor keeps its own')
  }
}))

await check('every engine: with a header or footer the first window of a split table is one piece too, unless the sheet keeps no room below the text area', async () => {
  const cell = (content) => ({ type: 'tableCell', content })
  const table = { type: 'table', content: [{ type: 'tableRow', content: [cell([P([T('Scope')])]), cell(Array.from({ length: 80 }, (_, i) => P([T(`line ${i} of the cut row`)])))] }] }
  const firstAndSecond = async (value) => {
    await mount(value)
    await printEvent('beforeprint')
    const contain = await page.evaluate(() => [...document.querySelectorAll('.ddt-pcdoc .ProseMirror > div[style*="overflow: hidden"]')].map((f) => f.style.contain))
    await printEvent('afterprint')
    assert.ok(contain.length >= 2, `the row runs over two pages (${contain.length} windows)`)
    return contain.slice(0, 2)
  }
  assert.deepEqual(await firstAndSecond(doc({ ...HEADER, ...FOOTER }, {}, D(table))), ['size', 'size'], 'room below the text area')
  const tight = { marginsMm: { top: 25.4, right: 25.4, bottom: 5, left: 25.4 } }
  assert.deepEqual(await firstAndSecond(doc(HEADER, tight, D(table))), ['', 'size'], '3 mm below the text area: the first window may still be cut')
})

await check('the printed width is never narrower than the text area (Safari 27.0.1 enlarges a narrower page by 6.7 %)', async () => {
  for (const [name, layout] of [
    ['A4', {}],
    ['A5', { size: 'A5' }],
    ['Letter landscape', { size: 'Letter', orientation: 'landscape' }],
    ['margins 30 and 10', { marginsMm: { top: 20, right: 10, bottom: 20, left: 30 } }],
  ]) {
    await mount(doc(undefined, layout, body(4)))
    const r = await page.evaluate(() => {
      const css = [...document.querySelectorAll('style[data-ddt-print]')].map((s) => s.textContent).join('\n')
      const m = /\.ddt-paper\{width:([\d.]+)mm!important;min-width:\1mm!important\}/.exec(css)
      const l = window.ed.getLayout()
      const size = DDT.pageSizeMm(l)
      return { min: m ? +m[1] : null, text: size.width - l.marginsMm.left - l.marginsMm.right }
    })
    assert.ok(r.min !== null, `${name}: the rule is in the print rules`)
    near(r.min, r.text, 0.002, `${name}: min-width is the width of the text area`)
  }
  // a document without header and footer and without page numbers gets it too (this is what was missing)
  await mount(doc(undefined, {}, body(4)), { showPageNumbers: false })
  assert.ok(await page.evaluate(() => [...document.querySelectorAll('style[data-ddt-print]')].some((s) => s.textContent.includes('min-width'))))
})

await chromiumCheck('the printed width changes nothing in Chromium: the text of a document without header and footer is where it was (page.pdf of the same text twice, with and without the rule)', async () => {
  await mount(doc(undefined, {}, body(14)))
  await printEvent('beforeprint')
  const a = wordsOf(await page.pdf({ preferCSSPageSize: true }))
  await printEvent('afterprint')
  await page.evaluate(() => document.querySelectorAll('style[data-ddt-print]').forEach((s) => (s.textContent = s.textContent.replace(/\.ddt-paper\{width:[^}]*\}/, ''))))
  await printEvent('beforeprint')
  const b = wordsOf(await page.pdf({ preferCSSPageSize: true }))
  await printEvent('afterprint')
  assert.equal(JSON.stringify(a), JSON.stringify(b))
})

await chromiumCheck('on a larger paper than the document (Safari takes the paper from its print dialog) every line stands where it stands on the own paper', async () => {
  for (const [name, headerFooter] of [['with header and footer', { ...HEADER, ...FOOTER }], ['without', undefined]]) {
    const print = async (paper) => {
      await mount(doc(headerFooter, { size: 'A5' }, body(10)))
      await printEvent('beforeprint')
      const own = await page.evaluate(() => getComputedStyle(document.querySelector('.ddt-root')).page)
      if (paper) await page.evaluate(([own, paper]) => {
        const s = document.createElement('style')
        s.id = 'other-paper'
        s.textContent = `@media print{@page{size:${paper}}@page ${own}{size:${paper}}}`
        document.head.appendChild(s)
      }, [own, paper])
      const sheets = wordsOf(await page.pdf({ preferCSSPageSize: true }))
      await printEvent('afterprint')
      await page.evaluate(() => document.getElementById('other-paper')?.remove())
      return sheets
    }
    const a5 = await print()
    const a4 = await print('210mm 297mm')
    assert.ok(a5.length > 1, `${name}: more than one sheet`)
    assert.equal(a4.length, a5.length, `${name}: the same number of sheets`)
    a5.forEach((words, i) => {
      assert.deepEqual(a4[i].map((w) => w.t), words.map((w) => w.t), `${name}: sheet ${i + 1} holds the same words`)
      words.forEach((w, k) => {
        near(a4[i][k].x0, w.x0, 1, `${name}: sheet ${i + 1} word ${k} x`)
        near(a4[i][k].y0, w.y0, 1, `${name}: sheet ${i + 1} word ${k} y`)
      })
    })
  }
})

/* Firefox (0.32.2). The layout and the rules are checked here with Chromium made to answer like Firefox where the library asks. What Firefox then prints was
   checked by hand with a real Firefox: its printing cannot be driven from this suite. */
const listDoc = () => {
  const par = (i, attrs) => P([T(`L${i} ` + words(30, `W${i}-`))], attrs)
  const items = (n, from) => ({ type: 'bulletList', content: Array.from({ length: n }, (_, i) => ({ type: 'listItem', content: [par(from + i)] })) })
  return {
    type: 'doc',
    content: [{ type: 'bulletList', content: [{ type: 'listItem', content: [par(0), items(20, 1)] }] }, { type: 'blockquote', content: [par(30), par(31), par(32), par(33), par(34), par(35), par(36), par(37)] }, ...Array.from({ length: 10 }, (_, i) => par(40 + i, { indent: 3 }))],
  }
}
/** As `printed`, with the page asking as Firefox does (`-moz-orient`) and, for the number in the document, without page margin boxes. Also returns the marks. */
async function printedAs(value, { gecko, noMarginBoxes = false, ...opts }) {
  await page.evaluate(
    ({ gecko, noMarginBoxes }) => {
      window.__supports ||= CSS.supports
      window.__marginRule ||= window.CSSMarginRule
      CSS.supports = gecko ? (a, b) => a === '-moz-orient' || window.__supports.call(CSS, a, b) : window.__supports
      if (noMarginBoxes) delete window.CSSMarginRule
    },
    { gecko, noMarginBoxes },
  )
  try {
    await mount(value, opts)
    const pages = await page.evaluate(() => window.ed.getPageCount())
    await printEvent('beforeprint')
    const marked = await page.evaluate(() => [...document.querySelectorAll('[data-ddt-open]')].map((el) => ({ indent: -parseFloat(el.style.getPropertyValue('--ddt-open-x')) || 0 })))
    const pdf = await page.pdf({ preferCSSPageSize: true })
    await printEvent('afterprint')
    const left = await page.evaluate(() => document.querySelectorAll('[data-ddt-open]').length)
    return { pages, sheets: wordsOf(pdf), marked, left }
  } finally {
    await page.evaluate(() => {
      CSS.supports = window.__supports
      window.CSSMarginRule = window.__marginRule
    })
  }
}
/** The words of the header, the footer and the number stand on the same places on every sheet of two prints (within 0.3 pt, a sub-pixel). */
const sameEdges = (a, b) => {
  const edges = (sheets) => sheets.map((w) => w.filter((x) => /^(HEADDEF|HEADFIRST|FOOT|OF)$/.test(x.t) || x.y0 / MM > 270))
  const want = edges(b)
  edges(a).forEach((words, sheet) => {
    assert.deepEqual(words.map((w) => w.t), want[sheet].map((w) => w.t), `sheet ${sheet + 1}: the same words`)
    assert.ok(words.length > 0, `sheet ${sheet + 1}: something to compare`)
    words.forEach((w, i) => {
      near(w.x0, want[sheet][i].x0, 0.3, `sheet ${sheet + 1}, ${w.t}, x`)
      near(w.y0, want[sheet][i].y0, 0.3, `sheet ${sheet + 1}, ${w.t}, y`)
    })
  })
}

await chromiumCheck('Firefox: the box that opens a sheet holds its header and footer, also inside lists, a quote and indented paragraphs, and they print where they did', async () => {
  const value = doc({ ...HEADER, ...FOOTER }, {}, listDoc())
  const plain = await printedAs(value, { gecko: false })
  const gecko = await printedAs(value, { gecko: true })
  assert.equal(plain.marked.length, 0, 'only Firefox marks the openers')
  assert.equal(gecko.marked.length, gecko.pages - 1, 'one marked opener for every sheet after the first')
  assert.ok(gecko.marked.some((m) => m.indent > 10), `an opener inside a list or an indent: ${JSON.stringify(gecko.marked)}`)
  assert.equal(gecko.sheets.length, plain.sheets.length)
  sameEdges(gecko.sheets, plain.sheets)
  assert.equal(gecko.left, 0, 'the marks are taken away after printing')
})

await chromiumCheck('Firefox: the page number drawn into the document prints where it did, also when the sheet starts inside a list', async () => {
  const value = doc(undefined, {}, listDoc())
  const plain = await printedAs(value, { gecko: false, noMarginBoxes: true, showPageNumbers: true })
  const gecko = await printedAs(value, { gecko: true, noMarginBoxes: true, showPageNumbers: true })
  assert.ok(gecko.marked.length > 0, 'openers are marked')
  sameEdges(gecko.sheets, plain.sheets)
  assert.equal(gecko.left, 0)
})

await chromiumCheck('Firefox: a new sheet is asked for before every editor but the first, however the editors are wrapped', async () => {
  await mountMany([doc(undefined, {}, body(2)), doc(undefined, {}, body(2)), doc(undefined, {}, body(2))])
  try {
    const breaks = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('.ddt-root')].map((root) => {
          const id = root.getAttribute('data-ddt-id')
          const media = document.querySelector(`style[data-ddt-print="${id}"]`).sheet.cssRules[0]
          const supports = [...media.cssRules].find((r) => r.constructor.name === 'CSSSupportsRule')
          return root.matches(supports.cssRules[1].selectorText)
        }),
      )
    assert.deepEqual(await breaks(), [false, true, true])
    await page.evaluate(() => {
      // each editor deeper in its own wrappers, as a host page does
      for (const el of document.querySelectorAll('#app>div')) {
        const outer = document.createElement('section')
        el.before(outer)
        outer.append(el)
      }
    })
    assert.deepEqual(await breaks(), [false, true, true])
  } finally {
    await unmountMany()
  }
})

/**
 * A quote that goes over pages: its line stands beside its text only, on the screen and on every printed sheet. `before` text lines come first,
 * then the quote, alone or in a list item. The line is made black so that it can be read from the PDF, which also shows that a style of the host is kept.
 */
async function quoteOnSheets(inList) {
  const quote = { type: 'blockquote', content: body(14).content }
  const content = D(P([T(words(20, 'A'))]), inList ? { type: 'bulletList', content: [{ type: 'listItem', content: [P([T('item')]), quote] }] } : quote)
  await mount(doc({ ...HEADER, ...FOOTER }, {}, content))
  await page.evaluate(() => {
    const style = document.createElement('style')
    style.id = 'quote-ink'
    // the text before the quote stands far in, so the only ink where the line stands is the line
    style.textContent = '.ddt-host .ProseMirror blockquote{border-left-color:#000}.ddt-host .ProseMirror>p{padding-left:60px}'
    document.head.appendChild(style)
    // the padding moves lines: lay the pages out again now, not when the editor gets around to it
    window.ed.layoutNow()
  })
  try {
    const screen = await page.evaluate(() => {
      const el = document.querySelector('.ProseMirror blockquote')
      const x = el.getBoundingClientRect().left + 1
      const before = window.scrollY
      // the first page break inside the quote: just above it stands the last line of a page, inside it is margin and gap
      const gap = el.querySelector('.ddt-pagebreak').getBoundingClientRect()
      const at = (y) => {
        window.scrollTo(0, y + before - 300)
        const hit = document.elementsFromPoint(x, y + before - window.scrollY).includes(el)
        window.scrollTo(0, before)
        return hit
      }
      return { cut: el.hasAttribute('data-ddt-cut'), text: at(gap.top - 8), margin: at(gap.top + 40), next: at(gap.bottom + 8) }
    })
    const pages = await page.evaluate(() => window.ed.getPageCount())
    await printEvent('beforeprint')
    const pdf = await page.pdf({ preferCSSPageSize: true })
    await printEvent('afterprint')
    const left = await page.evaluate(() => document.querySelectorAll('ddt-bar').length)
    return { screen, pages, left, sheets: sheetsOf(pdf) }
  } finally {
    await page.evaluate(() => document.getElementById('quote-ink')?.remove())
  }
}
for (const inList of [false, true]) {
  await chromiumCheck(`a quote over pages${inList ? ' in a list item' : ''}: its line is beside its text only, on screen and on every sheet`, async () => {
    const { screen, pages, left, sheets } = await quoteOnSheets(inList)
    assert.deepEqual(screen, { cut: true, text: true, margin: false, next: true })
    assert.ok(pages >= 3, `pages ${pages}`)
    assert.equal(sheets.length, pages)
    assert.equal(left, 0, 'the lines of the print copy are gone after printing')
    for (const [i, sheet] of sheets.entries()) {
      // the text lines of the body that start inside the text area are those of the quote (header and footer stand above and below it)
      const lines = new Map()
      for (const w of sheet.words.filter((w) => w.y0 > 60 && w.y1 < 780 && w.t !== 'item')) {
        const line = lines.get(Math.round(w.y0)) ?? { x0: Infinity, y0: w.y0, y1: w.y1 }
        line.x0 = Math.min(line.x0, w.x0)
        lines.set(Math.round(w.y0), line)
      }
      const quoted = [...lines.values()].filter((l) => l.x0 > 25.4 * PT + 6 && l.x0 < 25.4 * PT + 40)
      const from = Math.min(...quoted.map((l) => l.x0))
      const top = Math.min(...quoted.map((l) => l.y0))
      const bottom = Math.max(...quoted.map((l) => l.y1))
      const x = Array.from({ length: Math.round(14 * K) }, (_, k) => Math.round((from - 14) * K) + k).find((c) => sheet.ink(c, Math.round((top + bottom) * K / 2)))
      assert.ok(x !== undefined, `sheet ${i + 1}: no line beside the quote`)
      const rows = []
      for (let y = 0; y < sheet.h; y++) if (sheet.ink(x, y)) rows.push(y / K)
      assert.ok(rows[0] >= top - 4 && rows.at(-1) <= bottom + 4, `sheet ${i + 1}: line ${rows[0]?.toFixed(1)}..${rows.at(-1)?.toFixed(1)}, text ${top.toFixed(1)}..${bottom.toFixed(1)}`)
      assert.ok(rows.length / K >= bottom - top - 8, `sheet ${i + 1}: the line is broken (${(rows.length / K).toFixed(1)} of ${(bottom - top).toFixed(1)} pt)`)
    }
  })
}
await chromiumCheck('without a header or footer a quote over pages is not clipped in print', async () => {
  await mount(doc(undefined, {}, D({ type: 'blockquote', content: body(14).content })))
  await page.emulateMedia({ media: 'print' })
  try {
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.ProseMirror blockquote')).clipPath), 'none')
  } finally {
    await page.emulateMedia({ media: null })
  }
})

await q.finish?.()
