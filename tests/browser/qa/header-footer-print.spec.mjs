// QA: printing the header and the footer (0.32.0), and the width of the printed page (a Safari 27.0.1 fix). Chromium only for the PDF checks (page.pdf, pdftotext).
// Run: node tests/browser/qa/header-footer-print.spec.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createQa } from './_qa.mjs'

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
  return { pages, sheets: wordsOf(pdf) }
}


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
    r.sheets.forEach((w, k) => {
      const slash = w.filter((x) => x.t === '/')
      assert.equal(slash.length, 1, `${name}, sheet ${k + 1}: one number`)
      const n = w.filter((x) => Math.abs(x.y0 - slash[0].y0) < 1 && /^\d+$/.test(x.t)).map((x) => x.t)
      assert.deepEqual(n, [String(k + 1), String(r.sheets.length)], `${name}, sheet ${k + 1}`)
      near((297 - slash[0].y1 / MM), 15, 1.5, `${name}, sheet ${k + 1}: the number stands 15 mm above the bottom edge`)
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
      const m = /\.ddt-paper\{min-width:([\d.]+)mm!important\}/.exec(css)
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
  await page.evaluate(() => document.querySelectorAll('style[data-ddt-print]').forEach((s) => (s.textContent = s.textContent.replace(/\.ddt-paper\{min-width:[^}]*\}/, ''))))
  await printEvent('beforeprint')
  const b = wordsOf(await page.pdf({ preferCSSPageSize: true }))
  await printEvent('afterprint')
  assert.equal(JSON.stringify(a), JSON.stringify(b))
})

await q.finish?.()
