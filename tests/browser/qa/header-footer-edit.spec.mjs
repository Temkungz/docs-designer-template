// QA: editing the header and the footer on the page (0.30.0, one mode since 0.31.0). A double click in the header or footer area opens both of that page, each with
// a small editor in its box, and puts the caret where it was clicked; a click in the other one moves the caret there. The text of the pages is dimmed, the typing
// reaches the document (onChange, onHeaderFooterChange) and every page at once, Esc or a double click in the text closes both and leaves one undo step (none when
// nothing was typed), every page shows the line and the tab of its header and footer from one edge of the paper to the other, the first page can be different, the
// fields show the page, and a document that is not editable (or has the feature off) opens nothing.
// Run: node tests/browser/qa/header-footer-edit.spec.mjs
import assert from 'node:assert/strict'
import { createQa } from './_qa.mjs'

const q = await createQa('header-footer-edit')
const { page, check } = q

const T = (t, ...marks) => ({ type: 'text', text: t, ...(marks.length ? { marks } : {}) })
const P = (content, attrs) => ({ type: 'paragraph', ...(attrs ? { attrs } : {}), ...(content.length ? { content } : {}) })
const D = (...paras) => ({ type: 'doc', content: paras })
const words = (n, tag) => Array.from({ length: n }, (_, i) => `${tag}${i} lorem ipsum dolor sit amet`).join(' ')
const body = (n = 14) => ({ type: 'doc', content: Array.from({ length: n }, (_, i) => P([T(words(18, `P${i}-`))])) })
const layoutOf = (extra = {}) => ({ size: 'A4', marginsMm: { top: 25, right: 20, bottom: 25, left: 20 }, lineHeight: 1.3, ...extra })
const doc = (headerFooter, layout = {}, content = body()) => ({ version: 'doc@1', layout: layoutOf(layout), content, ...(headerFooter ? { headerFooter } : {}) })

/** Mounts a document. The editor reports its changes into `window.log`. */
async function mount(value, options = {}) {
  await page.evaluate(
    ({ value, options }) => {
      window.ed?.destroy()
      window.log = { change: 0, hf: [], active: [] }
      window.ed = DDT.createDocumentEditor({
        element: document.getElementById('app'),
        value,
        onChange: () => window.log.change++,
        onHeaderFooterChange: (v) => window.log.hf.push(v),
        ...options,
      })
      window.ed.onActiveEditorChange((_e, editing) => window.log.active.push(editing ? `${editing.kind}:${editing.slot}:${editing.page}` : 'body'))
      window.ed.layoutNow()
    },
    { value, options },
  )
  await q.settle()
}
const state = () =>
  page.evaluate(() => {
    // the box of the side that has the caret (or of `kind`)
    const liveBox = (kind) => document.querySelector(`.ddt-hf-live[data-ddt-hf-live="${kind ?? window.ed.getHeaderFooterEditing()?.kind}"]`)
    return {
      editing: window.ed.getHeaderFooterEditing(),
      hf: window.ed.getHeaderFooter(),
      log: window.log,
      live: liveBox()
        ? {
            // the fields show their number from the style sheet (data-n), so the text is read with it
            text: [...liveBox().querySelector('.ProseMirror p').childNodes].map((n) => (n.dataset?.ddtField ? n.dataset.n : n.textContent)).join(''),
            page: liveBox().dataset.ddtPage,
          }
        : null,
      rootClass: document.querySelector('.ddt-root').className,
      opacity: getComputedStyle(document.querySelector('.ddt-host .ProseMirror')).opacity,
      pages: window.ed.getPageCount(),
    }
  })
/** Where a point `mmDown` below the top of the sheet of page `p` (1-based) is on the screen. */
const sheetPoint = (p, mmDown, mmRight = 60) =>
  page.evaluate(
    ({ p, mmDown, mmRight }) => {
      const mm = 96 / 25.4
      const card = document.querySelectorAll('.ddt-pagecard')[p - 1].getBoundingClientRect()
      return { x: card.left + mmRight * mm, y: card.top + mmDown * mm }
    },
    { p, mmDown, mmRight },
  )
/** Clicks in the box of one side (scrolled into view first). */
const clickBox = async (kind, dx = 30) => {
  await q.settle() // a browser scrolls the caret into view a moment after typing; the page is moved after that
  // scrolled like the wheel does (scrollIntoView does not move the page while the text is dimmed and inert in every browser)
  await page.evaluate((k) => {
    const b = document.querySelector(`.ddt-hf-live[data-ddt-hf-live="${k}"]`).getBoundingClientRect()
    window.scrollTo(0, window.scrollY + b.top - innerHeight / 2)
  }, kind)
  await q.settle()
  const at = await page.evaluate(
    ({ k, dx }) => {
      const b = document.querySelector(`.ddt-hf-live[data-ddt-hf-live="${k}"]`).getBoundingClientRect()
      return { x: b.left + dx, y: b.top + b.height / 2 }
    },
    { k: kind, dx },
  )
  await page.mouse.click(at.x, at.y)
  await q.settle()
}
/** Text as an input method sends it in one go (Playwright has insertText; a driver that has not types it key by key). */
const typeText = (t) => (page.keyboard.insertText ? page.keyboard.insertText(t) : page.keyboard.type(t))
const textOf = (set) => JSON.stringify(set ?? null)
const drawn = (kind, p) => page.evaluate(({ kind, p }) => document.querySelector(`.ddt-hf-layer > .ddt-hf-box[data-ddt-hf="${kind}"][data-ddt-page="${p}"]`)?.textContent ?? null, { kind, p })

await check('a double click in the empty header area opens the header; the text of the pages is dimmed and the editor is the active one', async () => {
  await mount(doc(null))
  const before = await state()
  assert.equal(before.editing, null)
  const at = await sheetPoint(1, 12)
  await page.mouse.dblclick(at.x, at.y)
  await q.settle()
  const s = await state()
  assert.deepEqual(s.editing, { kind: 'header', slot: 'default', page: 0 })
  assert.ok(s.live, 'the live editor stands in the layer')
  assert.match(s.rootClass, /ddt-hf-editing/)
  assert.ok(Number(s.opacity) < 0.6, `the text is dimmed (opacity ${s.opacity})`)
  assert.deepEqual(s.log.active, ['header:default:0'])
  const activeIsLive = await page.evaluate(() => window.ed.getActiveEditor() !== window.ed.tiptap && document.activeElement === document.querySelector('.ddt-hf-live[data-ddt-hf-live="header"] .ProseMirror'))
  assert.ok(activeIsLive, 'the focus is in the box, and getActiveEditor() is its editor')
})

await check('typing in the header reaches the document, every page and the host at once; an empty header takes no room until it has text', async () => {
  await mount(doc(null))
  const at = await sheetPoint(1, 12)
  await page.mouse.dblclick(at.x, at.y)
  await page.keyboard.type('Annual report')
  await q.settle()
  const s = await state()
  assert.equal(s.live.text, 'Annual report')
  assert.match(textOf(s.hf?.header?.default), /Annual report/)
  assert.ok(s.log.change >= 1 && s.log.hf.length >= 1, `onChange ${s.log.change} and onHeaderFooterChange ${s.log.hf.length} were told`)
  assert.equal(await drawn('header', 1), null, 'the read only copy of the page being edited is not drawn under the editor')
  assert.equal(await drawn('header', 2), 'Annual report', 'the other pages show it as it is typed')
})

await check('Esc closes the header and puts the caret back in the text; the typing is one undo step of the document', async () => {
  await mount(doc(null))
  const at = await sheetPoint(1, 12)
  await page.mouse.dblclick(at.x, at.y)
  await page.keyboard.type('Draft')
  await page.keyboard.press('Escape')
  await q.settle()
  let s = await state()
  assert.equal(s.editing, null)
  assert.equal(s.live, null)
  assert.doesNotMatch(s.rootClass, /ddt-hf-editing/)
  assert.equal(s.opacity, '1')
  assert.equal(s.log.active.at(-1), 'body')
  assert.match(textOf(s.hf?.header?.default), /Draft/, 'the text stays')
  assert.ok(await page.evaluate(() => document.activeElement === document.querySelector('.ddt-host .ProseMirror')), 'the focus is back in the text')
  // undo in the text takes the whole header away, redo brings it back
  await page.evaluate(() => window.ed.tiptap.commands.undo())
  s = await state()
  assert.equal(s.hf, null, 'undo removes what was typed in the header')
  await page.evaluate(() => window.ed.tiptap.commands.redo())
  s = await state()
  assert.match(textOf(s.hf?.header?.default), /Draft/, 'redo puts it back')
  assert.equal(await drawn('header', 2), 'Draft')
})

await check('a double click in the dimmed text closes the header and puts the caret where it was clicked', async () => {
  await mount(doc({ header: { default: D(P([T('Top')])) } }))
  await page.evaluate(() => window.ed.editHeaderFooter('header'))
  await q.settle()
  assert.equal((await state()).editing?.kind, 'header')
  const at = await sheetPoint(1, 120)
  await page.mouse.dblclick(at.x, at.y)
  await q.settle()
  const s = await state()
  assert.equal(s.editing, null)
  assert.ok(await page.evaluate(() => document.activeElement === document.querySelector('.ddt-host .ProseMirror')))
})

await check('the footer opens at its page, grows upward while typed in, and the fields show the number of the page being edited', async () => {
  await mount(doc({ footer: { default: D(P([T('Page '), { type: 'pageNumber' }, T(' of '), { type: 'pageCount' }], { textAlign: 'center' })) } } ))
  const s0 = await state()
  assert.ok(s0.pages >= 3, `a document of ${s0.pages} pages`)
  await page.evaluate(() => window.ed.editHeaderFooter('footer', { page: 2 }))
  await q.settle()
  const s = await state()
  assert.deepEqual(s.editing, { kind: 'footer', slot: 'default', page: 1 })
  assert.equal(s.live.text, `Page 2 of ${s.pages}`)
  const tops = await page.evaluate(() => {
    const box = document.querySelector('.ddt-hf-live[data-ddt-hf-live="footer"]').getBoundingClientRect()
    const cards = [...document.querySelectorAll('.ddt-pagecard')].map((c) => c.getBoundingClientRect())
    return { fromBottom: (cards[1].bottom - box.bottom) / (96 / 25.4), inPage2: box.top > cards[1].top && box.bottom < cards[1].bottom }
  })
  assert.ok(tops.inPage2, 'the box is on page 2')
  assert.ok(Math.abs(tops.fromBottom - 24) < 1.5, `the footer stands ${tops.fromBottom.toFixed(1)} mm above the bottom edge (24 mm at least)`)
  // a second line is typed: the box grows upwards, its lower edge stays
  await page.keyboard.press('End')
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.type('Second line')
  const after = await page.evaluate(() => {
    const box = document.querySelector('.ddt-hf-live[data-ddt-hf-live="footer"]').getBoundingClientRect()
    const cards = [...document.querySelectorAll('.ddt-pagecard')].map((c) => c.getBoundingClientRect())
    return { fromBottom: (cards[1].bottom - box.bottom) / (96 / 25.4), height: box.height }
  })
  assert.ok(Math.abs(after.fromBottom - tops.fromBottom) < 0.5, 'the lower edge stays')
})

await check('"different first page": the first page edits its own set, the other pages edit the shared one, and switching the option while the box is open moves it to the other set', async () => {
  await mount(doc({ header: { default: D(P([T('Shared')])), first: D(P([T('Cover')])) } }, { differentFirstPage: true }))
  await page.evaluate(() => window.ed.editHeaderFooter('header', { page: 1 }))
  await q.settle()
  assert.deepEqual((await state()).editing, { kind: 'header', slot: 'first', page: 0 })
  assert.equal((await state()).live.text, 'Cover')
  await page.evaluate(() => window.ed.setLayout({ differentFirstPage: false }, { undoable: true }))
  await q.settle()
  let s = await state()
  assert.deepEqual(s.editing, { kind: 'header', slot: 'default', page: 0 })
  assert.equal(s.live.text, 'Shared', 'the box shows the shared set now')
  await page.evaluate(() => window.ed.closeHeaderFooter())
  await page.evaluate(() => window.ed.editHeaderFooter('header', { page: 2 }))
  s = await state()
  assert.deepEqual(s.editing, { kind: 'header', slot: 'default', page: 1 })
})

await check('the box can be moved to another page and to the other kind; the page, the kind and the text of the others are kept', async () => {
  await mount(doc({ header: { default: D(P([T('Head')])) }, footer: { default: D(P([T('Foot')])) } }))
  await page.evaluate(() => window.ed.editHeaderFooter('header', { page: 1 }))
  await page.evaluate(() => window.ed.editHeaderFooter('footer', { page: 2 }))
  await q.settle()
  const s = await state()
  assert.deepEqual(s.editing, { kind: 'footer', slot: 'default', page: 1 })
  assert.equal(s.live.text, 'Foot')
  assert.equal(await drawn('header', 1), 'Head', 'the header of page 1 is drawn again')
  assert.equal(await drawn('footer', 1), 'Foot')
  assert.equal(await drawn('footer', 2), null)
})

await check('a header that grows pushes the text down while it is typed in, and the text comes back when it is cleared', async () => {
  await mount(doc(null, { marginsMm: { top: 10, right: 20, bottom: 25, left: 20 } }))
  const start = await page.evaluate(() => window.ed.getHeaderFooterReserveMm())
  assert.equal(start.topMm, 0)
  await page.evaluate(() => window.ed.editHeaderFooter('header'))
  await page.keyboard.type('One')
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Shift+Enter')
    await page.keyboard.type(`Line ${i}`)
  }
  await q.settle()
  const grown = await page.evaluate(() => window.ed.getHeaderFooterReserveMm())
  assert.ok(grown.topMm > 20, `the text starts ${grown.topMm.toFixed(1)} mm below the top edge`)
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Delete')
  await q.settle()
  const cleared = await page.evaluate(() => ({ r: window.ed.getHeaderFooterReserveMm(), hf: window.ed.getHeaderFooter() }))
  assert.equal(cleared.r.topMm, 0)
  assert.equal(cleared.hf, null, 'an emptied header is no header: the document has none again')
})

await check('nothing opens when the editor is not editable, when the feature is off, or when doubleClickToEdit is false', async () => {
  const dbl = async () => {
    const at = await sheetPoint(1, 12)
    await page.mouse.dblclick(at.x, at.y)
    await q.settle()
    return (await state()).editing
  }
  await mount(doc(null), { editable: false })
  assert.equal(await dbl(), null)
  assert.equal(await page.evaluate(() => window.ed.editHeaderFooter('header')), false)
  await mount(doc(null), { headerFooter: false })
  assert.equal(await dbl(), null)
  assert.equal(await page.evaluate(() => window.ed.isHeaderFooterEnabled()), false)
  await mount(doc(null), { headerFooterOptions: { doubleClickToEdit: false } })
  assert.equal(await dbl(), null)
  assert.equal(await page.evaluate(() => window.ed.editHeaderFooter('header')), true, 'the API still opens it')
})

await check('setEditable(false) closes an open header; setValue closes it too; destroy leaves nothing behind', async () => {
  await mount(doc({ header: { default: D(P([T('Top')])) } }))
  await page.evaluate(() => window.ed.editHeaderFooter('header'))
  await page.evaluate(() => window.ed.setEditable(false))
  assert.equal((await state()).editing, null)
  await page.evaluate(() => window.ed.setEditable(true))
  await page.evaluate(() => window.ed.editHeaderFooter('footer'))
  await page.evaluate(() => window.ed.setValue({ version: 'doc@1', layout: { size: 'A4' }, content: { type: 'doc', content: [{ type: 'paragraph' }] } }))
  assert.equal((await state()).editing, null)
  await page.evaluate(() => window.ed.editHeaderFooter('header'))
  await page.evaluate(() => window.ed.destroy())
  assert.equal(await page.evaluate(() => document.querySelectorAll('.ddt-hf-live,.ddt-hf-tag,.ddt-hf-rule,.ddt-hf-marks').length), 0)
})

await check('setHeaderFooter is an edit: it tells onChange, and with { undoable: true } it is one undo step', async () => {
  await mount(doc(null))
  await page.evaluate(() => window.ed.setHeaderFooter({ header: { default: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'API' }] }] } } }))
  let s = await state()
  assert.equal(s.log.change, 1)
  assert.equal(s.log.hf.length, 1)
  await page.evaluate(() => window.ed.setHeaderFooter(null, { undoable: true }))
  s = await state()
  assert.equal(s.hf, null)
  await page.evaluate(() => window.ed.tiptap.commands.undo())
  s = await state()
  assert.match(textOf(s.hf?.header?.default), /API/, 'undo brings the header back')
})

await check('every page shows the tab and the line of its header and its footer, and each box has an accessible name', async () => {
  await mount(doc({ header: { default: D(P([T('Top')])) } }))
  await page.evaluate(() => window.ed.editHeaderFooter('header'))
  const d = await page.evaluate(() => ({
    pages: window.ed.getPageCount(),
    tags: [...document.querySelectorAll('.ddt-hf-tag')].map((t) => t.dataset.ddtHfTag),
    rules: document.querySelectorAll('.ddt-hf-rule').length,
    label: document.querySelector('.ddt-hf-live[data-ddt-hf-live="header"] .ProseMirror').getAttribute('aria-label'),
    footerLabel: document.querySelector('.ddt-hf-live[data-ddt-hf-live="footer"] .ProseMirror').getAttribute('aria-label'),
    role: document.querySelector('.ddt-hf-live[data-ddt-hf-live="header"] .ProseMirror').getAttribute('role'),
    bodyInert: document.querySelector('.ddt-host').inert,
  }))
  assert.ok(d.pages >= 3)
  assert.equal(d.tags.filter((t) => t === 'header').length, d.pages, 'a Header tab on every page')
  assert.equal(d.tags.filter((t) => t === 'footer').length, d.pages, 'a Footer tab on every page')
  assert.equal(d.rules, d.pages * 2, 'two lines on every page')
  assert.equal(d.label, 'Header, page 1')
  assert.equal(d.footerLabel, 'Footer, page 1')
  assert.equal(d.role, 'textbox')
  assert.equal(d.bodyInert, true, 'the text is out of reach while the header and footer are edited')
})

await check('the lines run from the left edge of the paper to the right edge on every paper size and in landscape; the text stays inside its margins', async () => {
  const sizes = [
    { size: 'A4' },
    { size: 'A5' },
    { size: 'A3', orientation: 'landscape' },
    { size: 'Letter' },
    { size: 'Legal', orientation: 'landscape' },
    { size: 'custom', widthMm: 150, heightMm: 400 },
  ]
  for (const lay of sizes) {
    await mount(doc({ header: { default: D(P([T('Top')])) }, footer: { default: D(P([T('Bottom')])) } }, lay))
    await page.evaluate(() => window.ed.editHeaderFooter('header'))
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    const r = await page.evaluate(() => {
      const card = document.querySelector('.ddt-pagecard').getBoundingClientRect()
      const rules = [...document.querySelectorAll('.ddt-hf-rule')].filter((x) => Math.abs(x.getBoundingClientRect().top - card.top) < card.height)
      const geo = rules.slice(0, 2).map((x) => {
        const b = x.getBoundingClientRect()
        return { left: b.left - card.left, right: card.right - b.right }
      })
      const margins = window.ed.getLayout?.().marginsMm ?? null
      const mm = 96 / 25.4
      const boxes = ['header', 'footer'].map((k) => {
        const b = document.querySelector(`.ddt-hf-live[data-ddt-hf-live="${k}"]`).getBoundingClientRect()
        return { left: (b.left - card.left) / mm, right: (card.right - b.right) / mm }
      })
      return { geo, boxes, margins, n: rules.length }
    })
    const label = JSON.stringify(lay)
    assert.ok(r.n >= 2, `${label}: both lines of page 1 are there`)
    for (const g of r.geo) {
      assert.ok(Math.abs(g.left) < 1 && Math.abs(g.right) < 1, `${label}: the line touches both paper edges (left ${g.left.toFixed(1)} px, right ${g.right.toFixed(1)} px)`)
    }
    const m = r.margins ?? { left: 20, right: 20 }
    for (const b of r.boxes) assert.ok(b.left >= m.left - 0.6 && b.right >= m.right - 0.6, `${label}: the text box keeps the margins (${b.left.toFixed(1)} / ${b.right.toFixed(1)} mm)`)
  }
})

await check('the colour, the style and the width of the lines are set with CSS variables', async () => {
  await mount(doc({ header: { default: D(P([T('Top')])) } }))
  await page.evaluate(() => {
    const root = document.querySelector('.ddt-root')
    root.style.setProperty('--ddt-hf-rule', 'rgb(220, 20, 60)')
    root.style.setProperty('--ddt-hf-rule-style', 'solid')
    root.style.setProperty('--ddt-hf-rule-width', '3px')
    window.ed.editHeaderFooter('header')
  })
  await q.settle()
  const css = await page.evaluate(() => {
    const c = getComputedStyle(document.querySelector('.ddt-hf-rule'))
    return { color: c.borderTopColor, style: c.borderTopStyle, width: c.borderTopWidth }
  })
  assert.deepEqual(css, { color: 'rgb(220, 20, 60)', style: 'solid', width: '3px' })
  const dflt = await (async () => {
    await mount(doc({ header: { default: D(P([T('Top')])) } }))
    await page.evaluate(() => window.ed.editHeaderFooter('header'))
    return page.evaluate(() => {
      const c = getComputedStyle(document.querySelector('.ddt-hf-rule'))
      return { style: c.borderTopStyle, width: c.borderTopWidth }
    })
  })()
  assert.deepEqual(dflt, { style: 'dashed', width: '1px' }, 'without the variables the library look is a thin dashed line')
})

await check('the dashed line never cuts through the box: it stands above the footer (which keeps its least distance from the edge) and below the header', async () => {
  await mount(doc({ header: { default: D(P([T('Top')])) }, footer: { default: D(P([T('Bottom')])) } }))
  await page.evaluate(() => window.ed.editHeaderFooter('header'))
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const r = await page.evaluate(() => {
    const rect = (sel) => document.querySelector(sel).getBoundingClientRect()
    const card = rect('.ddt-pagecard')
    const inCard = (x) => [...document.querySelectorAll(x)].find((e) => e.getBoundingClientRect().top > card.top && e.getBoundingClientRect().top < card.bottom)
    return {
      headRule: inCard('.ddt-hf-rule[data-ddt-hf-rule="header"]').getBoundingClientRect().top,
      footRule: inCard('.ddt-hf-rule[data-ddt-hf-rule="footer"]').getBoundingClientRect().top,
      head: rect('.ddt-hf-live[data-ddt-hf-live="header"]').toJSON(),
      foot: rect('.ddt-hf-live[data-ddt-hf-live="footer"]').toJSON(),
    }
  })
  assert.ok(r.headRule >= r.head.bottom - 0.5, `the header line (${r.headRule}) is below the header box (${r.head.bottom})`)
  assert.ok(r.footRule <= r.foot.top + 0.5, `the footer line (${r.footRule}) is above the footer box (${r.foot.top})`)
  assert.ok(r.headRule < r.footRule, 'the header line is above the footer line')
})

await check('one double click opens the header AND the footer together, whichever one is clicked; the caret goes to the clicked side', async () => {
  for (const [mm, side, other] of [[12, 'header', 'footer'], [286, 'footer', 'header']]) {
    await mount(doc(null))
    await page.evaluate((b) => document.querySelectorAll('.ddt-pagecard')[0].scrollIntoView({ block: b }), side === 'header' ? 'start' : 'end')
    const at = await sheetPoint(1, mm)
    await page.mouse.dblclick(at.x, at.y)
    await q.settle()
    const s = await state()
    assert.equal(s.editing?.kind, side, `the caret is in the ${side}`)
    const both = await page.evaluate(() => ({ h: !!document.querySelector('.ddt-hf-live[data-ddt-hf-live="header"]'), f: !!document.querySelector('.ddt-hf-live[data-ddt-hf-live="footer"]') }))
    assert.deepEqual(both, { h: true, f: true }, `${side} double click opens both sides`)
    assert.ok(await page.evaluate((k) => document.activeElement === document.querySelector(`.ddt-hf-live[data-ddt-hf-live="${k}"] .ProseMirror`), side))
    assert.match(s.rootClass, /ddt-hf-editing/)
    assert.equal(s.log.active.length, 1, `one activation, not two (${other} did not report an editor of its own)`)
  }
})

await check('the menu opens both sides too; a click in the other side moves the caret and the toolbar editor there; typing goes to the side that has the caret', async () => {
  await mount(doc(null))
  await page.evaluate(() => window.ed.editHeaderFooter('header'))
  await q.settle()
  await page.keyboard.type('Head')
  await clickBox('footer')
  let s = await state()
  assert.equal(s.editing?.kind, 'footer', 'one click moves the caret to the footer')
  assert.equal(s.log.active.at(-1), 'footer:default:0')
  assert.ok(await page.evaluate(() => window.ed.getActiveEditor() !== window.ed.tiptap && document.activeElement === document.querySelector('.ddt-hf-live[data-ddt-hf-live="footer"] .ProseMirror')))
  await page.keyboard.type('Foot')
  await q.settle()
  s = await state()
  assert.match(textOf(s.hf?.header?.default), /Head/)
  assert.match(textOf(s.hf?.footer?.default), /Foot/)
  assert.doesNotMatch(textOf(s.hf?.header?.default), /Foot/, 'the typing did not leak into the header')
  assert.equal(await drawn('header', 2), 'Head')
  assert.equal(await drawn('footer', 2), 'Foot')
  assert.equal(await drawn('header', 1), null, 'the read only copies of the open page are not drawn under the boxes')
  assert.equal(await drawn('footer', 1), null)
  // back to the header with one click
  await clickBox('header', 20)
  assert.equal((await state()).editing?.kind, 'header')
})

await check('opening and closing without typing changes nothing: no onChange, no onHeaderFooterChange, no undo step', async () => {
  await mount(doc({ footer: { default: D(P([T('Foot')])) } }))
  await page.evaluate(() => {
    window.ed.tiptap.commands.setTextSelection(1)
    window.ed.tiptap.commands.insertContent('A')
  })
  await q.settle()
  const base = await state()
  await page.evaluate(() => (window.log.change = 0, (window.log.hf = []), true))
  await page.evaluate(() => window.ed.editHeaderFooter('header'))
  await q.settle()
  await page.keyboard.press('Escape')
  await q.settle()
  const s = await state()
  assert.equal(s.log.change, 0, 'no change event')
  assert.equal(s.log.hf.length, 0, 'no header/footer change event')
  assert.equal(JSON.stringify(s.hf), JSON.stringify(base.hf), 'the headers and footers are the same')
  // one undo takes back the typed "A" in the text, not an empty header/footer step
  await page.evaluate(() => window.ed.tiptap.commands.undo())
  const text = await page.evaluate(() => window.ed.tiptap.getText())
  assert.ok(!text.startsWith('A'), 'the first undo undid the typing, so no step was added by opening the header')
})

await check('typing in both sides and closing is ONE undo step that takes back both, and redo brings both back', async () => {
  await mount(doc(null))
  await page.evaluate(() => window.ed.editHeaderFooter('header'))
  await q.settle()
  await page.keyboard.type('Head')
  await clickBox('footer')
  await page.keyboard.type('Foot')
  await page.keyboard.press('Escape')
  await q.settle()
  let s = await state()
  assert.match(textOf(s.hf?.header?.default), /Head/)
  assert.match(textOf(s.hf?.footer?.default), /Foot/)
  await page.evaluate(() => window.ed.tiptap.commands.undo())
  s = await state()
  assert.equal(s.hf, null, 'one undo removes the header and the footer')
  await page.evaluate(() => window.ed.tiptap.commands.redo())
  s = await state()
  assert.match(textOf(s.hf?.header?.default), /Head/)
  assert.match(textOf(s.hf?.footer?.default), /Foot/)
})

await check('Esc in either side, and a double click in the text, close both', async () => {
  await mount(doc({ header: { default: D(P([T('Top')])) }, footer: { default: D(P([T('Bottom')])) } }))
  const open = () => page.evaluate(() => (window.ed.editHeaderFooter('footer'), 0))
  const gone = () => page.evaluate(() => document.querySelectorAll('.ddt-hf-live,.ddt-hf-marks').length)
  await open()
  assert.equal(await page.evaluate(() => document.querySelectorAll('.ddt-hf-live').length), 2)
  await page.keyboard.press('Escape')
  await q.settle()
  assert.equal(await gone(), 0, 'Esc in the footer closes both')
  assert.equal((await state()).editing, null)
  await page.evaluate(() => window.ed.editHeaderFooter('header'))
  await q.settle()
  await page.keyboard.press('Escape')
  await q.settle()
  assert.equal(await gone(), 0, 'Esc in the header closes both')
  await open()
  await q.settle()
  await page.evaluate(() => window.scrollTo(0, 0)) // the method scrolled to the footer; the reader scrolls back to the text
  const at = await sheetPoint(1, 120)
  await page.mouse.dblclick(at.x, at.y)
  await q.settle()
  assert.equal(await gone(), 0, 'a double click in the text closes both')
})

await check('"different first page": both sides of page 1 use the first sets, and the lines of every page stay', async () => {
  await mount(
    doc({ header: { default: D(P([T('Shared head')])), first: D(P([T('Cover head')])) }, footer: { default: D(P([T('Shared foot')])), first: D(P([T('Cover foot')])) } }, { differentFirstPage: true }),
  )
  await page.evaluate(() => window.ed.editHeaderFooter('footer', { page: 1 }))
  await q.settle()
  const t = await page.evaluate(() => ({
    head: document.querySelector('.ddt-hf-live[data-ddt-hf-live="header"] .ProseMirror').textContent,
    foot: document.querySelector('.ddt-hf-live[data-ddt-hf-live="footer"] .ProseMirror').textContent,
    tags: [...document.querySelectorAll('.ddt-hf-tag')].map((x) => x.textContent).slice(0, 4),
    editing: window.ed.getHeaderFooterEditing(),
  }))
  assert.equal(t.head, 'Cover head')
  assert.equal(t.foot, 'Cover foot')
  assert.deepEqual(t.editing, { kind: 'footer', slot: 'first', page: 0 })
  assert.ok(t.tags.some((x) => /First/i.test(x)), `the tabs say it is the first page (${t.tags.join(' | ')})`)
  await page.evaluate(() => window.ed.setLayout({ differentFirstPage: false }, { undoable: true }))
  await q.settle()
  const u = await page.evaluate(() => ({
    head: document.querySelector('.ddt-hf-live[data-ddt-hf-live="header"] .ProseMirror').textContent,
    foot: document.querySelector('.ddt-hf-live[data-ddt-hf-live="footer"] .ProseMirror').textContent,
  }))
  assert.deepEqual(u, { head: 'Shared head', foot: 'Shared foot' }, 'both boxes moved to the shared sets')
})

await check('an empty header and footer: both boxes open on a document without any, take no room until typed in, and close with nothing left behind', async () => {
  await mount(doc(null, { marginsMm: { top: 10, right: 20, bottom: 10, left: 20 } }))
  await page.evaluate(() => window.ed.editHeaderFooter('header'))
  await q.settle()
  const reserve = await page.evaluate(() => window.ed.getHeaderFooterReserveMm())
  assert.equal(reserve.topMm, 0)
  assert.equal(reserve.bottomMm, 0)
  const boxes = await page.evaluate(() => [...document.querySelectorAll('.ddt-hf-live')].map((b) => ({ h: b.getBoundingClientRect().height, w: b.getBoundingClientRect().width })))
  assert.equal(boxes.length, 2)
  for (const b of boxes) assert.ok(b.h > 8 && b.w > 100, `an empty box is still a target you can click (${b.w.toFixed(0)} x ${b.h.toFixed(0)})`)
  await page.keyboard.press('Escape')
  await q.settle()
  assert.equal((await state()).hf, null)
})

await check('Thai text can be typed in both sides and moves between them without losing a letter', async () => {
  await mount(doc(null))
  await page.evaluate(() => window.ed.editHeaderFooter('header'))
  await q.settle()
  await typeText('\u0e2b\u0e31\u0e27\u0e01\u0e23\u0e30\u0e14\u0e32\u0e29')
  await clickBox('footer')
  await typeText('\u0e17\u0e49\u0e32\u0e22\u0e01\u0e23\u0e30\u0e14\u0e32\u0e29')
  await q.settle()
  const s = await state()
  assert.ok(JSON.stringify(s.hf).includes('\u0e17\u0e49\u0e32\u0e22\u0e01\u0e23\u0e30\u0e14\u0e32\u0e29'))
  assert.ok(JSON.stringify(s.hf?.header).includes('\u0e2b\u0e31\u0e27\u0e01\u0e23\u0e30\u0e14\u0e32\u0e29'))
})

await check('a double tap with a finger opens the footer like a double click does, and a single tap does not', async () => {
  await mount(doc(null))
  await page.evaluate(() => document.querySelectorAll('.ddt-pagecard')[0].scrollIntoView({ block: 'end' }))
  const at = await sheetPoint(1, 287)
  const tap = () =>
    page.evaluate(({ x, y }) => {
      const target = document.elementFromPoint(x, y)
      const init = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerType: 'touch', isPrimary: true, button: 0 }
      target.dispatchEvent(new PointerEvent('pointerdown', init))
      target.dispatchEvent(new PointerEvent('pointerup', init))
    }, at)
  await tap()
  await q.settle()
  assert.equal((await state()).editing, null, 'one tap is a tap')
  await tap()
  await q.settle()
  assert.deepEqual((await state()).editing, { kind: 'footer', slot: 'default', page: 0 })
})

await check('the open box can be left and reached by keyboard: Esc closes it, and editHeaderFooter() opens it again with the caret inside', async () => {
  await mount(doc({ header: { default: D(P([T('Top')])) } }))
  await page.evaluate(() => window.ed.editHeaderFooter('header'))
  await page.keyboard.type('X')
  await page.keyboard.press('Escape')
  await q.settle()
  assert.equal((await state()).editing, null)
  await page.evaluate(() => window.ed.editHeaderFooter('header'))
  await q.settle()
  assert.ok(await page.evaluate(() => !!document.activeElement?.closest('.ddt-hf-live')), 'the caret is in one of the boxes at once')
})

await q.finish()
