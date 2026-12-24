// QA: editing the header and the footer on the page (0.30.0). A double click in the header or footer area opens it with a small editor in the box of that page,
// the text of the pages is dimmed, the typing reaches the document (onChange, onHeaderFooterChange) and every page at once, Esc or a double click in the text
// closes it and leaves one undo step, the first page can be different, the fields show the page, and a document that is not editable (or has the feature off) opens nothing.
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
  page.evaluate(() => ({
    editing: window.ed.getHeaderFooterEditing(),
    hf: window.ed.getHeaderFooter(),
    log: window.log,
    live: document.querySelector('.ddt-hf-live')
      ? {
          // the fields show their number from the style sheet (data-n), so the text is read with it
          text: [...document.querySelector('.ddt-hf-live .ProseMirror p').childNodes].map((n) => (n.dataset?.ddtField ? n.dataset.n : n.textContent)).join(''),
          page: document.querySelector('.ddt-hf-live').dataset.ddtPage,
        }
      : null,
    rootClass: document.querySelector('.ddt-root').className,
    opacity: getComputedStyle(document.querySelector('.ddt-host .ProseMirror')).opacity,
    pages: window.ed.getPageCount(),
  }))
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
  const activeIsLive = await page.evaluate(() => window.ed.getActiveEditor() !== window.ed.tiptap && document.activeElement === document.querySelector('.ddt-hf-live .ProseMirror'))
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
    const box = document.querySelector('.ddt-hf-live').getBoundingClientRect()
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
    const box = document.querySelector('.ddt-hf-live').getBoundingClientRect()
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
  assert.equal(await page.evaluate(() => document.querySelectorAll('.ddt-hf-live,.ddt-hf-tag,.ddt-hf-rule').length), 0)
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

await check('the tab and the dashed line mark the edge of the area, and the box has an accessible name', async () => {
  await mount(doc({ header: { default: D(P([T('Top')])) } }))
  await page.evaluate(() => window.ed.editHeaderFooter('header'))
  const d = await page.evaluate(() => ({
    tag: document.querySelector('.ddt-hf-tag')?.textContent,
    rule: !!document.querySelector('.ddt-hf-rule'),
    label: document.querySelector('.ddt-hf-live .ProseMirror').getAttribute('aria-label'),
    role: document.querySelector('.ddt-hf-live .ProseMirror').getAttribute('role'),
    bodyInert: document.querySelector('.ddt-host').inert,
  }))
  assert.equal(d.tag, 'Header')
  assert.ok(d.rule)
  assert.equal(d.label, 'Header, page 1')
  assert.equal(d.role, 'textbox')
  assert.equal(d.bodyInert, true, 'the text is out of reach while the header is edited')
})

await check('the dashed line never cuts through the box: it stands above the footer (which keeps its least distance from the edge) and below the header', async () => {
  await mount(doc({ header: { default: D(P([T('Top')])) }, footer: { default: D(P([T('Bottom')])) } }))
  for (const kind of ['header', 'footer']) {
    await page.evaluate((k) => window.ed.editHeaderFooter(k), kind)
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    const r = await page.evaluate(() => {
      const rule = document.querySelector('.ddt-hf-rule').getBoundingClientRect()
      const box = document.querySelector('.ddt-hf-live').getBoundingClientRect()
      return { rule: rule.top, boxTop: box.top, boxBottom: box.bottom }
    })
    if (kind === 'header') assert.ok(r.rule >= r.boxBottom - 0.5, `the line (${r.rule}) is below the header box (${r.boxBottom})`)
    else assert.ok(r.rule <= r.boxTop + 0.5, `the line (${r.rule}) is above the footer box (${r.boxTop})`)
  }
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
  assert.ok(await page.evaluate(() => !!document.activeElement?.closest('.ddt-hf-live')), 'the caret is in the box at once')
})

await q.finish()
