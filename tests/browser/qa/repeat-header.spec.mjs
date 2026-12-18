// QA: a table with "repeat header row" draws its header rows again at the top of every page it continues on (screen and print),
// the table menu switches it per table, and the options of the developer (menu entry, editor switch, look) work.
// Run: node tests/browser/qa/repeat-header.spec.mjs
import assert from 'node:assert/strict'
import { createQa, makeDoc } from './_qa.mjs'

const q = await createQa('repeat-header')
const { page, check, chromiumCheck, settle, invariantTol, focusEditor } = q

const para = (text) => ({ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] })
const cell = (content, type = 'tableCell') => ({ type, content })
const row = (...cells) => ({ type: 'tableRow', content: cells })
const header = (...texts) => row(...texts.map((t) => cell([para(t)], 'tableHeader')))
const body = (...texts) => row(...texts.map((t) => cell([para(t)])))
const docOf = (...blocks) => {
  const doc = makeDoc([])
  doc.content.content = blocks
  return doc
}
/** A table with one header row and `n` rows of one line each (about 25 rows to a page). */
const longTable = (n, attrs, headerRows = 1) => ({
  type: 'table',
  ...(attrs ? { attrs } : {}),
  content: [
    ...Array.from({ length: headerRows }, (_, i) => header(`Name${i || ''}`, `Value${i || ''}`)),
    ...Array.from({ length: n }, (_, i) => body(`row ${i}`, `v${i}`)),
  ],
})
const longDoc = (n, attrs, headerRows) => docOf(para('before the table'), longTable(n, attrs, headerRows), para('after the table'))

const mount = async (doc, toolbarOptions, editorOptions = {}) => {
  await page.evaluate(
    ({ doc, toolbarOptions, editorOptions }) => {
      window.tb?.destroy()
      document.getElementById('tb')?.remove()
      window.ed?.destroy()
      window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc, ...editorOptions })
      window.ed.layoutNow()
      if (toolbarOptions) {
        const host = document.createElement('div')
        host.id = 'tb'
        document.body.insertBefore(host, document.getElementById('app'))
        window.tb = DDT.createToolbar({ element: host, editor: window.ed, ...toolbarOptions })
      }
    },
    { doc, toolbarOptions, editorOptions },
  )
  await settle()
}
const caretIn = async (text, at) => {
  await page.evaluate(
    ({ text, at }) => {
      const t = window.ed.tiptap
      let found = -1
      t.state.doc.descendants((n, pos) => {
        if (found < 0 && n.isText && n.text === text) found = pos
      })
      if (found < 0) throw new Error('no text ' + text)
      t.commands.setTextSelection(found + (at ?? text.length))
    },
    { text, at },
  )
  await focusEditor()
}
/** The copies of the header rows: where they stand in the table, relative to the page, what they say. */
const copies = () =>
  page.evaluate(() => {
    const pm = document.querySelector('.ProseMirror')
    const m = window.ed.getLayout().marginsMm
    const px = (mm) => (mm * 96) / 25.4
    const sheetMm = window.DDT.pageSizeMm(window.ed.getLayout()).height
    const pitch = px(sheetMm) + 38
    const originTop = pm.getBoundingClientRect().top + px(m.top)
    const rows = [...pm.querySelectorAll('tr.ddt-repeat-head')]
    return rows.map((tr) => {
      const r = tr.getBoundingClientRect()
      const next = tr.nextElementSibling
      return {
        text: tr.textContent,
        page: Math.round((r.top - originTop) / pitch),
        topInPage: r.top - originTop - Math.round((r.top - originTop) / pitch) * pitch,
        height: r.height,
        gapToNext: next ? next.getBoundingClientRect().top - r.bottom : null,
        nextText: next?.textContent ?? null,
        prevIsBreak: tr.previousElementSibling?.classList.contains('ddt-pagebreak') ?? false,
        editable: tr.getAttribute('contenteditable'),
        pointer: getComputedStyle(tr).pointerEvents,
      }
    })
  })
const pages = () => page.evaluate(() => window.ed.getPageCount())
const tables = () => page.evaluate(() => window.ed.tiptap.getJSON().content.filter((n) => n.type === 'table'))
const countText = (json, text) => JSON.stringify(json).split(`"text":"${text}"`).length - 1
const tableBtn = 'button[aria-label="Table"]'
const entry = (text) => `.ddt-tb-panel:not([hidden]) .ddt-tb-item:has-text("${text}")`
const openTableMenu = async () => {
  await page.click(tableBtn)
  await page.waitForSelector('.ddt-tb-panel:not([hidden])')
}
const repeatEntry = async () => {
  await openTableMenu()
  const info = await page.evaluate(() => {
    const item = [...document.querySelectorAll('.ddt-tb-panel:not([hidden]) .ddt-tb-item')].find((el) => /Repeat header/.test(el.textContent))
    return item ? { disabled: item.disabled || item.getAttribute('aria-disabled') === 'true', checked: item.getAttribute('aria-checked') === 'true' || item.classList.contains('ddt-tb-checked') || item.getAttribute('aria-pressed') === 'true', text: item.textContent } : null
  })
  await page.keyboard.press('Escape')
  return info
}

await check('a long table with the setting draws its header again on every page after the first, right under the page break', async () => {
  await mount(longDoc(70, { repeatHeader: true }))
  const n = await pages()
  assert.ok(n >= 3, 'the table runs over at least 3 pages, has ' + n)
  const c = await copies()
  assert.equal(c.length, n - 1, 'one copy for each page the table continues on')
  c.forEach((h, i) => {
    assert.equal(h.text, 'NameValue', 'copy ' + i)
    assert.equal(h.page, i + 1, 'copy ' + i + ' stands on page ' + (i + 2))
    assert.ok(Math.abs(h.topInPage) <= 1.5, `copy ${i} starts at the top of its page (${h.topInPage})`)
    assert.ok(Math.abs(h.gapToNext) <= 0.6, `the row under copy ${i} follows it at once (${h.gapToNext})`)
    assert.ok(h.nextText.startsWith('row '), 'a body row follows the copy: ' + h.nextText)
    assert.equal(h.prevIsBreak, true)
    assert.equal(h.editable, 'false')
    assert.equal(h.pointer, 'none')
  })
})

await check('the pages are still laid out right: spacers on their page tops, no line over the page edge, no row split from its header', async () => {
  await mount(longDoc(70, { repeatHeader: true }))
  const inv = await invariantTol()
  assert.deepEqual(inv.bad, [], 'every spacer ends where its page starts')
  assert.equal(inv.overflow, 0)
})

await check('the copy takes room: a table with the setting needs at least as many pages, and without it nothing is drawn again', async () => {
  await mount(longDoc(70))
  const plain = await pages()
  assert.equal((await copies()).length, 0)
  await mount(longDoc(70, { repeatHeader: true }))
  assert.ok((await pages()) >= plain)
  await mount(longDoc(70, { repeatHeader: false }))
  assert.equal((await copies()).length, 0)
  assert.equal(await pages(), plain)
})

await check('the copies are not part of the document: it holds the header once, and select all copies only the table once', async () => {
  await mount(longDoc(70, { repeatHeader: true }))
  assert.equal(countText(await tables(), 'Name'), 1)
  const value = await page.evaluate(() => window.ed.getValue())
  assert.equal(countText(value, 'Name'), 1)
  assert.deepEqual(value.content.content[1].attrs, { repeatHeader: true })
  await mount(longDoc(70))
  const plain = await page.evaluate(() => window.ed.getValue())
  assert.equal('attrs' in plain.content.content[1], false, 'a table without the setting is saved without an attribute')
})

await check('two header rows are both repeated, in order', async () => {
  await mount(longDoc(70, { repeatHeader: true }, 2))
  const n = await pages()
  const c = await copies()
  assert.equal(c.length, 2 * (n - 1))
  assert.deepEqual(c.slice(0, 2).map((h) => h.text), ['NameValue', 'Name1Value1'])
  assert.ok(Math.abs(c[1].gapToNext) <= 0.6)
})

await check('a table that starts near the foot of a page moves with its header; no copy is made where the header itself is', async () => {
  await mount(
    docOf(...Array.from({ length: 36 }, (_, i) => para('filler ' + i)), longTable(40, { repeatHeader: true }), para('end')),
  )
  const c = await copies()
  const heads = await page.evaluate(() => [...document.querySelectorAll('.ProseMirror tr:not(.ddt-repeat-head) th')].filter((th) => th.textContent === 'Name').length)
  assert.equal(heads, 1)
  const own = await page.evaluate(() => {
    const th = [...document.querySelectorAll('.ProseMirror tr:not(.ddt-repeat-head) th')].find((el) => el.textContent === 'Name')
    const m = window.ed.getLayout().marginsMm
    const pm = document.querySelector('.ProseMirror')
    const pitch = (window.DDT.pageSizeMm(window.ed.getLayout()).height * 96) / 25.4 + 38
    const originTop = pm.getBoundingClientRect().top + (m.top * 96) / 25.4
    return Math.round((th.getBoundingClientRect().top - originTop) / pitch)
  })
  assert.ok(c.every((h) => h.page > own), 'no copy on the page of the real header (it is on page ' + (own + 1) + ')')
  c.forEach((h) => assert.equal(h.nextText.startsWith('row '), true))
  assert.deepEqual((await invariantTol()).bad, [])
})

await check('editing the header changes the copies too', async () => {
  await mount(longDoc(70, { repeatHeader: true }))
  await caretIn('Name')
  await page.keyboard.type('X')
  await settle()
  const c = await copies()
  assert.ok(c.length >= 2)
  c.forEach((h) => assert.equal(h.text, 'NameXValue'))
  assert.deepEqual((await invariantTol()).bad, [])
})

await check('a row added or deleted above moves the breaks, and the copies follow', async () => {
  await mount(longDoc(70, { repeatHeader: true }))
  await caretIn('before the table')
  for (let i = 0; i < 12; i++) await page.keyboard.press('Enter')
  await settle()
  const c = await copies()
  assert.equal(c.length, (await pages()) - 1)
  assert.deepEqual((await invariantTol()).bad, [])
  c.forEach((h) => assert.ok(Math.abs(h.gapToNext) <= 0.6))
})

await check('a nested table does not repeat its header (as in Word); the outer one still does', async () => {
  const inner = { type: 'table', attrs: { repeatHeader: true }, content: [header('IN', 'IV'), ...Array.from({ length: 40 }, (_, i) => body('i' + i, 'j'))] }
  const outer = { type: 'table', attrs: { repeatHeader: true }, content: [header('Name', 'Value'), row(cell([para('holder'), inner, para('')]), cell([para('x')])), ...Array.from({ length: 30 }, (_, i) => body('o' + i, 'p'))] }
  await mount(docOf(para('t'), outer, para('e')))
  const c = await copies()
  assert.ok(c.length >= 1)
  assert.ok(c.every((h) => h.text === 'NameValue'), 'only the outer header is copied: ' + JSON.stringify(c.map((h) => h.text)))
})

await check('a header row that takes half a page or more is not repeated', async () => {
  const tall = { type: 'table', attrs: { repeatHeader: true }, content: [row(cell([para('A'), ...Array.from({ length: 22 }, (_, i) => para('line ' + i))], 'tableHeader')), ...Array.from({ length: 80 }, (_, i) => body('r' + i))] }
  await mount(docOf(tall))
  assert.equal((await copies()).length, 0)
})

await check('rows taller than a page, and rows tied by a merged cell, still end on their page tops with the copies in', async () => {
  const lines = (n, p) => Array.from({ length: n }, (_, i) => para(p + i))
  const tallRow = row(cell(lines(70, 'tall ')), cell([para('side')]))
  const merged = [
    row({ type: 'tableCell', attrs: { rowspan: 2 }, content: lines(30, 'm ') }, cell([para('top')])),
    row(cell([para('under')])),
  ]
  for (const rows of [[tallRow], merged, [tallRow, ...merged]]) {
    const doc = docOf(para('t'), {
      type: 'table',
      attrs: { repeatHeader: true },
      content: [header('Name', 'Value'), ...Array.from({ length: 12 }, (_, i) => body('a' + i, 'b')), ...rows, ...Array.from({ length: 30 }, (_, i) => body('z' + i, 'c'))],
    })
    await mount(doc)
    const inv = await invariantTol()
    assert.deepEqual(inv.bad, [], 'spacers on page tops')
    assert.equal(inv.overflow, 0, 'no line over the page edge')
    const c = await copies()
    assert.ok(c.length >= 1)
    c.forEach((h) => assert.ok(Math.abs(h.gapToNext) <= 0.6 && Math.abs(h.topInPage) <= 1.5, JSON.stringify(h)))
  }
})

await check('the editor option repeatTableHeaders: false lays every table out as one run', async () => {
  await mount(longDoc(70, { repeatHeader: true }), undefined, { repeatTableHeaders: false })
  assert.equal((await copies()).length, 0)
  const plain = await pages()
  await mount(longDoc(70))
  assert.equal(await pages(), plain)
  assert.equal((await tables())[0].attrs?.repeatHeader ?? false, false)
})

await check('the table menu switches it for the table at the caret, shows a tick, and one undo takes it back', async () => {
  await mount(longDoc(70), {})
  await caretIn('row 3')
  let e = await repeatEntry()
  assert.ok(e, 'the menu has the entry')
  assert.match(e.text, /Repeat header row/)
  assert.equal(e.disabled, false)
  assert.equal(e.checked, false)
  await openTableMenu()
  await page.click(entry('Repeat header row'))
  await settle()
  assert.equal((await tables())[0].attrs.repeatHeader, true)
  assert.ok((await copies()).length >= 2)
  e = await repeatEntry()
  assert.equal(e.checked, true)
  await page.evaluate(() => window.ed.tiptap.commands.undo())
  await settle()
  assert.equal((await copies()).length, 0)
})

await check('the entry is greyed out outside a table, without a header row and in a nested table; the option tableRepeatHeader: false leaves it out', async () => {
  await mount(docOf(para('outside'), { type: 'table', content: [body('x', 'y'), body('z', 'w')] }), {})
  await caretIn('outside')
  assert.equal((await repeatEntry()).disabled, true)
  await caretIn('x')
  assert.equal((await repeatEntry()).disabled, true)
  const inner = { type: 'table', content: [header('IN'), body('i')] }
  await mount(docOf({ type: 'table', content: [header('H1', 'H2'), row(cell([para('q'), inner, para('')]), cell([para('r')]))] }), {})
  await caretIn('q')
  assert.equal((await repeatEntry()).disabled, false)
  await caretIn('i')
  assert.equal((await repeatEntry()).disabled, true)
  await mount(longDoc(5), { tableRepeatHeader: false })
  await caretIn('row 1')
  assert.equal(await repeatEntry(), null)
})

await check('labels and the size option: the entry text is the developer\'s, and new tables can start with the setting on', async () => {
  await mount(longDoc(5), { labels: { toggleRepeatHeader: 'Kopfzeile wiederholen' }, tableSize: { rows: 2, cols: 2, repeatHeader: true } })
  await caretIn('after the table')
  await openTableMenu()
  assert.ok(await page.isVisible(entry('Kopfzeile wiederholen')))
  await page.keyboard.press('Escape')
  await page.evaluate(() => DDT.insertTable(window.ed.tiptap, { rows: 2, cols: 2, repeatHeader: true }))
  await settle()
  const t = await tables()
  assert.equal(t[t.length - 1].attrs.repeatHeader, true)
})

await check('the look can be changed with CSS: opacity and tint of the copy', async () => {
  await mount(longDoc(70, { repeatHeader: true }))
  await page.addStyleTag({ content: ':root{--ddt-repeat-header-opacity:.5;--ddt-repeat-header-tint:rgba(255,0,0,.25)}' })
  const look = await page.evaluate(() => {
    const tr = document.querySelector('tr.ddt-repeat-head')
    const th = tr.firstElementChild
    return { opacity: getComputedStyle(tr).opacity, image: getComputedStyle(th).backgroundImage }
  })
  assert.equal(look.opacity, '0.5')
  assert.match(look.image, /rgba\(255, 0, 0, 0\.25\)/)
})

await chromiumCheck('printing: the copy is part of the sheet it stands on, so the PDF has the same number of pages as the screen', async () => {
  await mount(longDoc(70, { repeatHeader: true }))
  const n = await pages()
  await page.emulateMedia({ media: 'print' })
  const pdf = await page.pdf({ preferCSSPageSize: true })
  const inPrint = await copies()
  await page.emulateMedia({ media: 'screen' })
  assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) || []).length, n)
  assert.equal(inPrint.length, n - 1)
})

// ---- a row that is itself cut over pages: the header is drawn over the top of each part ------------------------------------------------

const lines = (n, p) => Array.from({ length: n }, (_, i) => para(p + i))
/** A table with a header row, a short row, a row whose cells are `cells` (cut over pages when they are tall) and a row after it. */
const cutDoc = (cells, attrs = { repeatHeader: true }, headerCells) =>
  docOf(para('before'), {
    type: 'table',
    ...(attrs ? { attrs } : {}),
    content: [headerCells ? row(...headerCells) : header('Clause', 'Terms'), body('first', 'row'), row(...cells), body('after row', 'last')],
  }, para('after the table'))
/** What the strips and the copies look like: where each copy stands on its page, how tall it is, where the line under it starts. */
const strips = () =>
  page.evaluate(() => {
    const pm = document.querySelector('.ProseMirror')
    const m = window.ed.getLayout().marginsMm
    const px = (mm) => (mm * 96) / 25.4
    const pitch = px(window.DDT.pageSizeMm(window.ed.getLayout()).height) + 38
    const originTop = pm.getBoundingClientRect().top + px(m.top)
    const pageOf = (y) => Math.round((y - originTop) / pitch)
    const realHead = [...pm.querySelectorAll('tr:not(.ddt-repeat-head):not(.ddt-pagebreak)')].find((tr) => tr.querySelector('th'))
    const table = realHead?.closest('table')
    return [...pm.querySelectorAll('.ddt-rh-float')].map((f) => {
      const r = f.getBoundingClientRect()
      const gap = f.parentElement
      const g = gap.getBoundingClientRect()
      const copy = f.querySelector('tr')
      const cell = gap.closest('td,th')
      // the first text line of the cell that is under the strip
      const range = document.createRange()
      range.selectNodeContents(cell)
      const under = [...range.getClientRects()].filter((q) => q.height > 2 && q.top >= g.top - 1 && !f.contains(document.elementFromPoint(q.left + 1, q.top + 1) ?? null)).map((q) => q.top)
      const firstLine = under.length ? Math.min(...under.filter((t) => t >= g.bottom - 2)) : null
      return {
        text: f.textContent,
        rows: f.querySelectorAll('tr').length,
        page: pageOf(r.top),
        topInPage: r.top - originTop - pageOf(r.top) * pitch,
        height: r.height,
        gapHeight: g.height,
        floatBottom: r.bottom,
        firstLine,
        left: r.left,
        width: r.width,
        tableLeft: table?.getBoundingClientRect().left,
        tableWidth: table?.getBoundingClientRect().width,
        realHeadHeight: realHead?.getBoundingClientRect().height,
        cellLefts: [...(copy?.children ?? [])].map((c) => Math.round(c.getBoundingClientRect().left)),
        realLefts: [...(realHead?.children ?? [])].map((c) => Math.round(c.getBoundingClientRect().left)),
        cellWidths: [...(copy?.children ?? [])].map((c) => Math.round(c.getBoundingClientRect().width)),
        realWidths: [...(realHead?.children ?? [])].map((c) => Math.round(c.getBoundingClientRect().width)),
        aria: f.getAttribute('aria-hidden'),
        editable: gap.getAttribute('contenteditable'),
        pointer: getComputedStyle(f).pointerEvents,
        tag: gap.tagName,
      }
    })
  })
const DEBUG = process.env.DDT_DEBUG_STRIPS
const strip = (list) => list.map((s) => `${s.page}:${Math.round(s.topInPage)}`).join(' ')

await check('a row cut over pages (paragraphs in its cell): the header is drawn again at the top of every part, and the text goes on right under it', async () => {
  await mount(cutDoc([cell(lines(70, 'left ')), cell([para('side')])]))
  const n = await pages()
  const list = await strips()
  if (DEBUG) console.log(JSON.stringify(list, null, 1))
  assert.equal(list.length, n - 1, 'one copy for each page the row continues on, strips: ' + strip(list))
  list.forEach((h, i) => {
    assert.equal(h.text, 'ClauseTerms', 'copy ' + i)
    assert.equal(h.page, i + 1)
    assert.ok(Math.abs(h.topInPage) <= 1.5, `copy ${i} starts at the top of its page (${h.topInPage})`)
    assert.ok(Math.abs(h.height - h.realHeadHeight) <= 1.5, `copy ${i} is as tall as the real header (${h.height} / ${h.realHeadHeight})`)
    assert.ok(h.firstLine !== null && h.firstLine >= h.floatBottom - 0.6 && h.firstLine <= h.floatBottom + 8, `the text starts under copy ${i}: ${h.firstLine} / ${h.floatBottom}`)
    assert.equal(h.aria, 'true')
    assert.equal(h.editable, 'false')
    assert.equal(h.pointer, 'none')
    assert.equal(h.tag, 'DIV')
  })
  const inv = await invariantTol()
  assert.deepEqual(inv.bad, [], 'every spacer ends where its page starts')
  assert.equal(inv.overflow, 0)
})

await check('a row cut inside one long paragraph does the same, and the line under the copy is a whole line', async () => {
  await mount(cutDoc([cell([para('Scope ' + 'long text words '.repeat(900))]), cell([para('side')])]))
  const n = await pages()
  const list = await strips()
  assert.ok(n >= 3 && list.length === n - 1, `pages ${n}, strips ${strip(list)}`)
  list.forEach((h, i) => {
    assert.equal(h.tag, 'SPAN')
    assert.ok(Math.abs(h.topInPage) <= 1.5, `copy ${i} at the top of its page (${h.topInPage})`)
    assert.ok(h.firstLine !== null && h.firstLine >= h.floatBottom - 0.6 && h.firstLine <= h.floatBottom + 8, `text under copy ${i}: ${h.firstLine} / ${h.floatBottom}`)
  })
  const inv = await invariantTol()
  assert.deepEqual(inv.bad, [])
  assert.equal(inv.overflow, 0)
})

await check('a cut inside a paragraph with a font larger than the header: the strip keeps the header\'s height, not the line height of the paragraph', async () => {
  const bigRun = { type: 'text', text: 'large words '.repeat(500), marks: [{ type: 'textStyle', attrs: { fontSize: 40 } }] }
  await mount(cutDoc([cell([{ type: 'paragraph', content: [bigRun] }]), cell([para('side')])]))
  const n = await pages()
  const list = await strips()
  assert.ok(n >= 3 && list.length === n - 1, `pages ${n}, strips ${strip(list)}`)
  list.forEach((h, i) => {
    assert.equal(h.tag, 'SPAN')
    assert.ok(Math.abs(h.gapHeight - h.realHeadHeight) <= 1, `the strip ${i} is as tall as the header (${h.gapHeight} / ${h.realHeadHeight})`)
    assert.ok(Math.abs(h.topInPage) <= 1.5, `copy ${i} at the top of its page (${h.topInPage})`)
    assert.ok(h.firstLine !== null && h.firstLine >= h.floatBottom - 0.6 && h.firstLine <= h.floatBottom + 12, `text under copy ${i}: ${h.firstLine} / ${h.floatBottom}`)
  })
  const inv = await invariantTol()
  assert.deepEqual(inv.bad, [])
  assert.equal(inv.overflow, 0)
})

await check('ArrowDown and ArrowUp at a page break inside a cut paragraph go over the strip and the copy, to the line on the other side', async () => {
  await mount(cutDoc([cell([para('Scope ' + 'long text words '.repeat(900))]), cell([para('side')])]))
  const at = await page.evaluate(() => {
    const wrap = document.querySelector('.ddt-pb-line[data-ddt-gap]')
    const view = window.ed.tiptap.view
    return view.posAtDOM(wrap.parentNode, Array.prototype.indexOf.call(wrap.parentNode.childNodes, wrap))
  })
  const move = async (from, key) => {
    await page.evaluate((p) => window.ed.tiptap.commands.setTextSelection(p), from)
    await focusEditor()
    await page.keyboard.press(key)
    await settle()
    return page.evaluate(() => {
      const view = window.ed.tiptap.view
      const head = view.state.selection.head
      const c = view.coordsAtPos(head)
      const f = document.querySelector('.ddt-rh-float').getBoundingClientRect()
      return { head, top: c.top, floatBottom: f.bottom, floatTop: f.top }
    })
  }
  const down = await move(at - 8, 'ArrowDown')
  assert.ok(down.head >= at - 8, 'the caret did not go back')
  // from the last line of the page, the next line down is the first one under the copy
  const lineAbove = await page.evaluate((p) => window.ed.tiptap.view.coordsAtPos(p - 1).top, at)
  const toNext = await move(at - 1, 'ArrowDown')
  assert.ok(toNext.head > at - 1 && toNext.top >= toNext.floatBottom - 1, `down from the last line stops under the copy: ${JSON.stringify(toNext)} (line above ${lineAbove})`)
  const toPrev = await move(at + 2, 'ArrowUp')
  assert.ok(toPrev.head < at + 2 && toPrev.top < toPrev.floatTop, `up from the first line goes above the copy: ${JSON.stringify(toPrev)}`)
})

await check('the row under a cut row stays where the pages put it: it starts after the last part, nothing overlaps, the header is not drawn twice', async () => {
  await mount(cutDoc([cell(lines(70, 'left ')), cell([para('side')])]))
  const r = await page.evaluate(() => {
    const pm = document.querySelector('.ProseMirror')
    const cutRow = [...pm.querySelectorAll('tr')].find((tr) => tr.textContent.includes('left 69'))
    const afterRow = [...pm.querySelectorAll('tr')].find((tr) => tr.textContent.startsWith('after row'))
    const lastLine = (() => {
      const range = document.createRange()
      const p = [...cutRow.querySelectorAll('p')].find((el) => el.textContent === 'left 69')
      range.selectNodeContents(p)
      return range.getBoundingClientRect().bottom
    })()
    return { rowBottom: cutRow.getBoundingClientRect().bottom, afterTop: afterRow.getBoundingClientRect().top, lastLine, headers: [...pm.querySelectorAll('tr:not(.ddt-repeat-head)')].filter((tr) => tr.textContent === 'ClauseTerms').length, copies: pm.querySelectorAll('tr.ddt-repeat-head').length }
  })
  assert.ok(r.afterTop >= r.rowBottom - 0.6 && r.afterTop <= r.rowBottom + 1, `the next row follows the cut row: ${r.afterTop} / ${r.rowBottom}`)
  assert.ok(r.lastLine <= r.rowBottom + 0.6, 'the last line is inside the row')
  assert.equal(r.headers, 1, 'one real header in the document')
  assert.equal(r.copies, (await pages()) - 1)
})

await check('the copy comes from the header: same text, same column places, also with a header cell over two columns', async () => {
  const wide = { type: 'tableHeader', attrs: { colspan: 2 }, content: [para('Both columns')] }
  const doc = docOf(para('before'), {
    type: 'table',
    attrs: { repeatHeader: true },
    content: [row(wide, cell([para('Third')], 'tableHeader')), row(cell(lines(70, 'l ')), cell([para('m')]), cell([para('n')])), body('x', 'y', 'z')],
  })
  await mount(doc)
  const list = await strips()
  assert.ok(list.length >= 1)
  list.forEach((h) => {
    assert.equal(h.text, 'Both columnsThird')
    assert.ok(Math.abs(h.left - h.tableLeft) <= 1.5 && Math.abs(h.width - h.tableWidth) <= 1.5, `the copy is as wide as the table: ${h.left}/${h.tableLeft}, ${h.width}/${h.tableWidth}`)
    h.cellWidths.forEach((w, i) => assert.ok(Math.abs(w - h.realWidths[i]) <= 2, `column ${i}: ${w} / ${h.realWidths[i]}`))
    h.cellLefts.forEach((x, i) => assert.ok(Math.abs(x - h.realLefts[i]) <= 2, `column ${i} left: ${x} / ${h.realLefts[i]}`))
  })
})

await check('the copy stands over the whole table width when only the cell far to the right goes on to the next page (the cell on the left has ended)', async () => {
  await mount(cutDoc([cell([para('short')]), cell(lines(70, 'right '))]))
  const list = await strips()
  assert.ok(list.length >= 1)
  list.forEach((h) => {
    assert.ok(Math.abs(h.left - h.tableLeft) <= 1.5 && Math.abs(h.width - h.tableWidth) <= 1.5, `${h.left}/${h.tableLeft} ${h.width}/${h.tableWidth}`)
    assert.ok(Math.abs(h.topInPage) <= 1.5)
    assert.ok(h.firstLine !== null && h.firstLine >= h.floatBottom - 0.6)
  })
  assert.deepEqual((await invariantTol()).bad, [])
})

await check('a cut row of a table without the setting, or with the editor option off, has no strip and no copy', async () => {
  const cells = [cell(lines(70, 'left ')), cell([para('side')])]
  await mount(cutDoc(cells, null))
  const plain = await pages()
  assert.equal((await strips()).length, 0)
  assert.equal(await page.evaluate(() => document.querySelectorAll('.ddt-rh-gap').length), 0)
  await mount(cutDoc(cells), undefined, { repeatTableHeaders: false })
  assert.equal((await strips()).length, 0)
  assert.equal(await page.evaluate(() => document.querySelectorAll('.ddt-rh-gap').length), 0)
  assert.equal(await pages(), plain)
  await mount(cutDoc(cells))
  assert.ok((await pages()) >= plain, 'the copies take room')
})

await check('editing the header changes the copies over a cut row too, and the copies are not part of the document', async () => {
  await mount(cutDoc([cell(lines(70, 'left ')), cell([para('side')])]))
  await caretIn('Clause')
  await page.keyboard.type('X')
  await settle()
  const list = await strips()
  assert.ok(list.length >= 2)
  list.forEach((h) => assert.equal(h.text, 'ClauseXTerms'))
  assert.equal(countText(await tables(), 'ClauseX'), 1)
  assert.deepEqual((await invariantTol()).bad, [])
})

await check('typing in the cut row moves the break and the strips follow; every page keeps its copy at the top', async () => {
  await mount(cutDoc([cell(lines(70, 'left ')), cell([para('side')])]))
  await caretIn('left 3')
  for (let i = 0; i < 25; i++) await page.keyboard.press('Enter')
  await page.keyboard.type('more text')
  await settle()
  const n = await pages()
  const list = await strips()
  assert.equal(list.length, n - 1)
  list.forEach((h) => assert.ok(Math.abs(h.topInPage) <= 1.5 && h.firstLine !== null && h.firstLine >= h.floatBottom - 0.6))
  assert.deepEqual((await invariantTol()).bad, [])
})

await check('a table in the cut cell and a group of rows tied by a merged cell are cut as before (no copy there), and still end on their page tops', async () => {
  const inner = { type: 'table', content: [body('i0', 'j0'), ...Array.from({ length: 60 }, (_, k) => body('i' + (k + 1), 'j'))] }
  await mount(cutDoc([cell([para('lead'), inner, para('')]), cell([para('side')])]))
  assert.equal((await strips()).length, 0, 'a cell holding a table')
  let inv = await invariantTol()
  assert.deepEqual(inv.bad, [])
  const merged = [{ type: 'tableCell', attrs: { rowspan: 2 }, content: lines(70, 'm ') }, cell([para('top')])]
  await mount(
    docOf(para('t'), {
      type: 'table',
      attrs: { repeatHeader: true },
      content: [header('A', 'B'), row(...merged), row(cell([para('under')])), body('z', 'w')],
    }),
  )
  assert.equal((await strips()).length, 0, 'rows tied by a merged cell')
  inv = await invariantTol()
  assert.deepEqual(inv.bad, [])
  assert.equal(inv.overflow, 0)
})

await chromiumCheck('printing a cut row: the PDF has the same number of pages as the screen', async () => {
  await mount(cutDoc([cell(lines(70, 'left ')), cell([para('side')])]))
  const n = await pages()
  await page.emulateMedia({ media: 'print' })
  const pdf = await page.pdf({ preferCSSPageSize: true })
  await page.emulateMedia({ media: 'screen' })
  assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) || []).length, n)
})


await q.finish()
