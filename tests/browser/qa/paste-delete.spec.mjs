// QA: paste (plain + Word-like HTML), select-all delete, Backspace/Delete across spacers, Enter at page ends.
// Run: node tests/browser/qa/paste-delete.spec.mjs
import assert from 'node:assert/strict'
import { createQa, longDoc, makeDoc, thaiParagraph } from './_qa.mjs'

const q = await createQa('paste-delete')
const { page, check, knownDefect, settle, mount, invariant, invariantTol, caret } = q

// Firefox ignores the clipboardData option of the ClipboardEvent constructor (the event keeps an empty one), so the data is attached as a property instead.
const paste = (data) =>
  page.evaluate((data) => {
    const dt = new DataTransfer()
    for (const [k, v] of Object.entries(data)) dt.setData(k, v)
    const ev = new ClipboardEvent('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(ev, 'clipboardData', { value: dt })
    window.ed.tiptap.view.dom.dispatchEvent(ev)
    return ev.defaultPrevented
  }, data)

const words = (n) => Array.from({ length: n }, (_, i) => `\u0e04\u0e33\u0e17\u0e35\u0e48${i}`).join(' ')
const textOf = () => page.evaluate(() => window.ed.tiptap.state.doc.textBetween(0, window.ed.tiptap.state.doc.content.size, '\n'))
const assertCleanValue = async (label) => {
  const json = JSON.stringify(await page.evaluate(() => window.ed.getValue()))
  assert.ok(!json.includes('\u200b') && !json.includes('\u200b'), label + ': zero-width space leaked into getValue')
  assert.ok(!json.includes('pagebreak'), label + ': spacer leaked into getValue')
}
const assertInvariant = async (label) => {
  await settle()
  const r = await invariant()
  assert.deepEqual(r.bad, [], label + ' bad breaks ' + JSON.stringify(r.bad.slice(0, 3)))
  assert.equal(r.overflow, 0, label + ' overflow')
  assert.equal(r.spacers, r.pages - 1, label + ' spacers vs pages')
}

await check('paste ~2000 lines plain text: all text kept, invariant holds, time reported', async () => {
  await mount(makeDoc(['']))
  await page.evaluate(() => window.ed.tiptap.view.focus())
  const text = Array.from({ length: 2000 }, (_, i) => `\u0e1a\u0e23\u0e23\u0e17\u0e31\u0e14\u0e17\u0e35\u0e48 ${i} ` + words(14)).join('\n')
  const t0 = Date.now()
  const prevented = await paste({ 'text/plain': text })
  await page.evaluate(() => window.ed.layoutNow())
  const ms = Date.now() - t0
  console.log(`      (paste 2000 lines + relayout: ${ms} ms, pages=${await page.evaluate(() => window.ed.getPageCount())})`)
  assert.ok(prevented, 'paste default not prevented')
  const out = await textOf()
  assert.ok(out.includes('\u0e1a\u0e23\u0e23\u0e17\u0e31\u0e14\u0e17\u0e35\u0e48 1999'), 'last line missing')
  assert.equal(out.split('\n').filter((l) => l.startsWith('\u0e1a\u0e23\u0e23\u0e17\u0e31\u0e14\u0e17\u0e35\u0e48')).length, 2000)
  await assertInvariant('plain paste')
  await assertCleanValue('plain paste')
})

const wordHtml = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><style>p.MsoNormal{margin:0cm;font-size:12pt}</style></head><body lang=TH style='tab-interval:36.0pt'>
<!--StartFragment-->
<h1 style="mso-style-name:Heading 1"><span style="font-size:20pt;font-family:'TH Sarabun New'">\u0e2b\u0e31\u0e27\u0e02\u0e49\u0e2d\u0e43\u0e2b\u0e0d\u0e48</span></h1>
<p class=MsoNormal style="margin-left:36pt;text-indent:-18pt;text-align:justify"><b><span style="font-size:18.0pt;mso-bidi-font-size:16pt;color:#C00000">\u0e02\u0e49\u0e2d\u0e04\u0e27\u0e32\u0e21\u0e2b\u0e19\u0e32\u0e2a\u0e35\u0e41\u0e14\u0e07</span></b><span style="mso-spacerun:yes">   </span><i>\u0e15\u0e31\u0e27\u0e40\u0e2d\u0e35\u0e22\u0e07</i> <u>\u0e02\u0e35\u0e14\u0e40\u0e2a\u0e49\u0e19\u0e43\u0e15\u0e49</u><o:p></o:p></p>
<p class=MsoListParagraph style="text-indent:-18pt;mso-list:l0 level1 lfo1"><![if !supportLists]><span style="mso-list:Ignore">1.<span style="font:7.0pt 'Times New Roman'">&nbsp;&nbsp;</span></span><![endif]>\u0e23\u0e32\u0e22\u0e01\u0e32\u0e23\u0e17\u0e35\u0e48 1</p>
<ul><li>\u0e02\u0e49\u0e2d A<ul><li>\u0e02\u0e49\u0e2d A.1<ul><li>\u0e02\u0e49\u0e2d A.1.a ${words(30)}</li></ul></li><li>\u0e02\u0e49\u0e2d A.2</li></ul></li><li>\u0e02\u0e49\u0e2d B</li></ul>
<ol><li>\u0e2b\u0e19\u0e36\u0e48\u0e07<ol><li>\u0e2b\u0e19\u0e36\u0e48\u0e07\u0e08\u0e38\u0e14\u0e2b\u0e19\u0e36\u0e48\u0e07</li></ol></li><li>\u0e2a\u0e2d\u0e07</li></ol>
<table class=MsoTableGrid border=1 cellspacing=0 cellpadding=0 width=600 style="border-collapse:collapse;border:none"><tbody>
<tr><td width=300 valign=top style="border:solid windowtext 1.0pt"><p class=MsoNormal>\u0e40\u0e0b\u0e25\u0e25\u0e4c 1</p></td><td width=300 colspan=1 style="border:solid windowtext 1.0pt"><p class=MsoNormal>\u0e40\u0e0b\u0e25\u0e25\u0e4c 2 <b>\u0e2b\u0e19\u0e32</b></p><p class=MsoNormal>\u0e22\u0e48\u0e2d\u0e2b\u0e19\u0e49\u0e32\u0e2a\u0e2d\u0e07\u0e43\u0e19\u0e40\u0e0b\u0e25\u0e25\u0e4c</p></td></tr>
<tr><td colspan=2 style="border:solid windowtext 1.0pt"><p class=MsoNormal>\u0e40\u0e0b\u0e25\u0e25\u0e4c\u0e23\u0e27\u0e21 colspan ${words(20)}</p></td></tr>
<tr><th>\u0e2b\u0e31\u0e27</th><td rowspan=2>\u0e1c\u0e2a\u0e32\u0e19</td></tr><tr><td>\u0e25\u0e48\u0e32\u0e07</td></tr>
</tbody></table>
<p style="font-size:7.5pt;font-family:Wingdings;line-height:200%"><span style="font-size:36pt">\u0e43\u0e2b\u0e0d\u0e48</span><span style="font-size:0pt">\u0e40\u0e25\u0e47\u0e01\u0e21\u0e32\u0e01</span><span style="font-size:-5pt">\u0e25\u0e1a</span></p>
<p><font face="Cordia New" size="5" color="red">font tag</font><br>\u0e1a\u0e23\u0e23\u0e17\u0e31\u0e14\u0e2b\u0e25\u0e31\u0e07 br<br><br>\u0e2a\u0e2d\u0e07 br</p>
<div><div><p>nested div p</p></div>text node \u0e43\u0e19 div</div>
<script>alert(1)</script><img src="x" onerror="window.__xss=1"><style>p{color:blue}</style>
<!--EndFragment--></body></html>`

await check('paste Word-like HTML (tables, nested lists, styles): no errors, structure sane, invariant ok, no XSS', async () => {
  await mount(longDoc(6, 40))
  await page.evaluate(() => { window.ed.tiptap.view.focus(); window.ed.tiptap.commands.focus('end'); window.ed.tiptap.commands.insertContent({ type: 'paragraph' }) })
  const before = await page.evaluate(() => window.ed.getValue().content.content.length)
  await paste({ 'text/html': wordHtml, 'text/plain': 'fallback' })
  await settle()
  const info = await page.evaluate(() => {
    const v = window.ed.getValue()
    const types = new Set()
    const walk = (n) => { types.add(n.type); (n.content || []).forEach(walk) }
    walk(v.content)
    const sizes = []
    const walk2 = (n) => { (n.marks || []).forEach((m) => m.attrs?.fontSize != null && sizes.push(m.attrs.fontSize)); (n.content || []).forEach(walk2) }
    walk2(v.content)
    return { types: [...types], blocks: v.content.content.length, sizes, xss: window.__xss ?? null, html: document.querySelector('.ProseMirror').innerHTML.includes('<script') }
  })
  console.log('      (types:', info.types.join(','), '| font sizes:', info.sizes.join(','), ')')
  assert.ok(info.blocks > before)
  for (const t of ['table', 'tableRow', 'tableCell', 'bulletList', 'orderedList', 'heading']) assert.ok(info.types.includes(t), 'missing ' + t)
  assert.equal(info.xss, null)
  assert.ok(!info.html)
  assert.ok(info.sizes.every((s) => s >= 1 && s <= 400), 'font size out of range: ' + info.sizes)
  await assertInvariant('word html')
  await assertCleanValue('word html')
  // the pasted result must be a valid document for a reload
  const same = await page.evaluate(() => {
    const v = window.ed.getValue()
    window.ed.setValue(v)
    window.ed.layoutNow()
    return JSON.stringify(window.ed.getValue()) === JSON.stringify(v)
  })
  assert.ok(same, 'getValue -> setValue -> getValue not stable after pasting Word html')
})

await check('paste a very large HTML (300 paragraphs with spans + 40-row table): time + invariant', async () => {
  await mount(makeDoc(['']))
  await page.evaluate(() => {
    // ask the layout for notes on how its correction went (they are printed when the check fails)
    window.ed.tiptap.view.dom.setAttribute('data-ddt-trace-on', '')
    window.ed.tiptap.view.focus()
  })
  const rows = Array.from({ length: 40 }, (_, i) => `<tr><td>\u0e41\u0e16\u0e27 ${i}</td><td>${words(40)}</td></tr>`).join('')
  const html = Array.from({ length: 300 }, (_, i) => `<p class=MsoNormal><span style="font-size:14pt">\u0e22\u0e48\u0e2d\u0e2b\u0e19\u0e49\u0e32 ${i}</span> <b>${words(25)}</b></p>`).join('') + `<table><tbody>${rows}</tbody></table>`
  const t0 = Date.now()
  await paste({ 'text/html': html })
  await page.evaluate(() => window.ed.layoutNow())
  console.log(`      (paste large html + relayout: ${Date.now() - t0} ms, pages=${await page.evaluate(() => window.ed.getPageCount())})`)
  // The table's rows are cut where a page ends (a break sits inside a cell, below the cell's padding), so the tolerant check is used
  // and there can be more spacers than pages - 1.
  await settle()
  const r = await invariantTol()
  if (r.bad.length) {
    // This check fails in Firefox on the Linux runner of the CI and nowhere else: say as much as possible about it. After one more layout
    // the same breaks are measured again (a break that is right then was only late; one that stays off is worked out wrong), and the
    // page numbers and the break counts are listed.
    await page.evaluate(() => window.ed.layoutNow())
    await settle()
    const again = await invariantTol()
    const trace = await page.evaluate(() => window.ed.tiptap.view.dom.getAttribute('data-ddt-trace'))
    const details = JSON.stringify({ pages: r.pages, spacers: r.spacers, bad: r.bad.slice(0, 6), afterOneMoreLayout: { pages: again.pages, bad: again.bad.slice(0, 6) }, trace })
    assert.deepEqual(r.bad, [], 'large html bad breaks ' + details)
  }
  // the layout looked at its own result at the end: the last look found every break within half a pixel
  const notes = JSON.parse((await page.evaluate(() => window.ed.tiptap.view.dom.getAttribute('data-ddt-trace'))) || '[]')
  const looks = notes.filter((n) => n.verify !== undefined)
  assert.ok(looks.length >= 1, 'no trace of the final look: ' + JSON.stringify(notes))
  assert.ok(looks[looks.length - 1].worst <= 0.5, 'the final look found a break off: ' + JSON.stringify(notes))
  assert.equal(r.overflow, 0, 'large html overflow')
})

await check('select-all + Delete on a 20-page doc leaves one empty paragraph, 1 page, no spacers; undo restores', async () => {
  await mount(longDoc(40, 80))
  const original = JSON.stringify(await page.evaluate(() => window.ed.getValue().content))
  await page.evaluate(() => window.ed.tiptap.view.focus())
  await page.keyboard.press('Control+A')
  await page.keyboard.press('Delete')
  await settle()
  const r = await invariant()
  assert.equal(r.pages, 1)
  assert.equal(r.spacers, 0)
  assert.equal(await textOf(), '')
  await page.keyboard.press('Control+Z')
  await settle()
  assert.equal(JSON.stringify(await page.evaluate(() => window.ed.getValue().content)), original, 'undo did not restore')
  await assertInvariant('after undo')
  // Backspace flavour + typing after select-all
  await page.keyboard.press('Control+A')
  await page.keyboard.press('Backspace')
  await page.keyboard.type('\u0e01\u0e01')
  await settle()
  assert.equal(await textOf(), '\u0e01\u0e01')
  assert.equal((await invariant()).pages, 1)
})

/** Describes spacers: for each, its kind and doc pos immediately after it. */
const spacerInfo = () =>
  page.evaluate(() => {
    const view = window.ed.tiptap.view
    return [...view.dom.querySelectorAll('.ddt-pagebreak')].map((s) => {
      const wrap = s.closest('.ddt-pb-line')
      if (wrap) {
        const par = wrap.parentNode
        const idx = [...par.childNodes].indexOf(wrap)
        return { kind: 'line', pos: view.posAtDOM(par, idx) }
      }
      if (s.tagName === 'TR') return { kind: 'row', pos: view.posAtDOM(s.parentNode, [...s.parentNode.childNodes].indexOf(s)) }
      const next = s.nextElementSibling
      return { kind: 'block', pos: next ? view.posAtDOM(next, 0) - 1 : -1 }
    })
  })

await check('caret placed exactly at a page-break position (block + line kinds) is never inside a spacer', async () => {
  await mount(longDoc(30, 80))
  const info = await spacerInfo()
  assert.ok(info.length > 5)
  for (const s of info) {
    await page.evaluate((pos) => window.ed.tiptap.commands.setTextSelection(pos), s.pos + (s.kind === 'block' ? 1 : 0))
    const c = await caret()
    assert.ok(!c.inSpacer, `caret in spacer for ${JSON.stringify(s)} -> ${c.anchorTag}`)
  }
})

await check('Backspace at the first char of a page (line-kind break) deletes exactly one char; no ZWSP/blank lines', async () => {
  await mount(longDoc(10, 80))
  const info = (await spacerInfo()).filter((s) => s.kind === 'line')
  assert.ok(info.length >= 2, 'need in-paragraph breaks, got kinds ' + JSON.stringify((await spacerInfo()).map((s) => s.kind)))
  const s = info[0]
  await page.evaluate(() => window.ed.tiptap.view.focus())
  await page.evaluate((pos) => window.ed.tiptap.commands.setTextSelection(pos), s.pos)
  const before = await textOf()
  await page.keyboard.press('Backspace')
  await settle()
  const after = await textOf()
  assert.equal(after.length, before.length - 1, `expected to remove 1 char, removed ${before.length - after.length}`)
  await assertCleanValue('backspace line-kind')
  await assertInvariant('backspace line-kind')
  // Delete at the end of the line before the break
  const plain = await page.evaluate((list) => {
    const doc = window.ed.tiptap.state.doc
    return list.find((pos) => !/[\u0e31\u0e34-\u0e3a\u0e47-\u0e4e]/.test(doc.textBetween(pos - 1, pos)))
  }, (await spacerInfo()).filter((x) => x.kind === 'line').map((x) => x.pos))
  assert.ok(plain, 'no plain break position')
  await page.evaluate((pos) => window.ed.tiptap.commands.setTextSelection(pos - 1), plain)
  const b2 = await textOf()
  await page.keyboard.press('Delete')
  await settle()
  assert.equal((await textOf()).length, b2.length - 1)
  await assertInvariant('delete line-kind')
})

await check('Delete right before Thai marks that end at a page break removes them (it used to remove nothing)', async () => {
  // Every word ends in a Thai mark (mai ek), so a line break follows one whatever fonts the system has.
  const doc = makeDoc(Array.from({ length: 10 }, () => '\u0e17\u0e35\u0e48'.repeat(260)))
  await mount(doc)
  const marks = /[\u0e31\u0e34-\u0e3a\u0e47-\u0e4e]/
  const tried = []
  const lines = (await spacerInfo()).filter((x) => x.kind === 'line')
  for (let i = 0; i < lines.length; i++) {
    await mount(doc)
    const pos = (await spacerInfo()).filter((x) => x.kind === 'line')[i].pos
    const run = await page.evaluate(
      ({ pos, source }) => {
        const doc = window.ed.tiptap.state.doc
        const re = new RegExp(source)
        let n = 0
        while (re.test(doc.textBetween(pos - n - 1, pos - n))) n++
        return n
      },
      { pos, source: marks.source },
    )
    if (run === 0) continue
    tried.push(run)
    await page.evaluate(() => window.ed.tiptap.view.focus())
    for (let off = 1; off <= run; off++) {
      await mount(doc)
      const at = (await spacerInfo()).filter((x) => x.kind === 'line')[i].pos
      await page.evaluate(() => window.ed.tiptap.view.focus())
      await page.evaluate((p) => window.ed.tiptap.commands.setTextSelection(p), at - off)
      const before = await textOf()
      await page.keyboard.press('Delete')
      await settle()
      assert.equal(before.length - (await textOf()).length, off, `break ${i}, caret ${off} before the break`)
      await assertInvariant('delete marks at break')
    }
  }
  assert.ok(tried.length > 0, 'the document has no page break that follows a Thai mark')
})

await check('Backspace at start of a block that begins a page merges with previous paragraph; Delete at end of the previous one does too', async () => {
  // make every paragraph short-ish so breaks are mostly block-kind: many 1-line paragraphs
  await mount(makeDoc(Array.from({ length: 90 }, (_, i) => `\u0e22\u0e48\u0e2d\u0e2b\u0e19\u0e49\u0e32\u0e2a\u0e31\u0e49\u0e19 ${i}`)))
  const info = (await spacerInfo()).filter((s) => s.kind === 'block')
  assert.ok(info.length >= 1, 'no block-kind break')
  const s = info[0]
  const blocksBefore = await page.evaluate(() => window.ed.getValue().content.content.length)
  await page.evaluate(() => window.ed.tiptap.view.focus())
  await page.evaluate((pos) => window.ed.tiptap.commands.setTextSelection(pos + 1), s.pos)
  await page.keyboard.press('Backspace')
  await settle()
  assert.equal(await page.evaluate(() => window.ed.getValue().content.content.length), blocksBefore - 1)
  const c = await caret()
  assert.ok(!c.inSpacer)
  await assertCleanValue('backspace block')
  await assertInvariant('backspace block')
  // Delete at the end of the paragraph before a spacer
  const info2 = (await spacerInfo()).filter((x) => x.kind === 'block')
  const n2 = await page.evaluate(() => window.ed.getValue().content.content.length)
  await page.evaluate((pos) => window.ed.tiptap.commands.setTextSelection(pos - 1), info2[0].pos)
  await page.keyboard.press('Delete')
  await settle()
  assert.equal(await page.evaluate(() => window.ed.getValue().content.content.length), n2 - 1)
  await assertInvariant('delete block')
})

await check('Backspace repeatedly (holding) across 3 page breaks leaves a valid layout', async () => {
  await mount(longDoc(14, 80))
  await page.evaluate(() => { window.ed.tiptap.view.focus(); window.ed.tiptap.commands.focus('end') })
  const startLen = (await textOf()).length
  const startPages = await page.evaluate(() => window.ed.getPageCount())
  for (let i = 0; i < 700; i++) {
    await page.keyboard.press('Control+Backspace')
    if (i % 100 === 99) await assertInvariant('hold backspace step ' + i)
  }
  await settle()
  await assertInvariant('hold backspace')
  const endPages = await page.evaluate(() => window.ed.getPageCount())
  console.log(`      (deleted ${startLen - (await textOf()).length} chars, pages ${startPages} -> ${endPages})`)
  assert.ok(endPages < startPages, 'page count did not shrink while deleting backwards across page breaks')
})

await check('Enter at the very end of a page and at the start of the next', async () => {
  await mount(makeDoc(Array.from({ length: 90 }, (_, i) => `\u0e22\u0e48\u0e2d\u0e2b\u0e19\u0e49\u0e32\u0e2a\u0e31\u0e49\u0e19 ${i}`)))
  const s = (await spacerInfo()).filter((x) => x.kind === 'block')[0]
  await page.evaluate(() => window.ed.tiptap.view.focus())
  // end of last paragraph of page 1
  await page.evaluate((pos) => window.ed.tiptap.commands.setTextSelection(pos - 1), s.pos)
  const nBefore = await page.evaluate(() => window.ed.getValue().content.content.length)
  await page.keyboard.press('Enter')
  await page.keyboard.type('X')
  await settle()
  assert.equal(await page.evaluate(() => window.ed.getValue().content.content.length), nBefore + 1)
  let c = await caret()
  assert.ok(!c.inSpacer)
  assert.ok(c.textBefore.endsWith('X'))
  await assertInvariant('enter at page end')
  // start of the first paragraph of next page
  const s2 = (await spacerInfo()).filter((x) => x.kind === 'block')[0]
  await page.evaluate((pos) => window.ed.tiptap.commands.setTextSelection(pos + 1), s2.pos)
  await page.keyboard.press('Enter')
  await page.keyboard.type('Y')
  await settle()
  c = await caret()
  assert.ok(!c.inSpacer)
  await assertInvariant('enter at page start')
  // many Enters in a row crossing pages, then Backspace them away
  for (let i = 0; i < 120; i++) await page.keyboard.press('Enter')
  await assertInvariant('120 enters')
  for (let i = 0; i < 120; i++) await page.keyboard.press('Backspace')
  await assertInvariant('120 backspaces')
})

await check('Enter inside a page-straddling paragraph (line break kind) at exact break pos', async () => {
  await mount(longDoc(10, 80))
  const s = (await spacerInfo()).filter((x) => x.kind === 'line')[0]
  await page.evaluate(() => window.ed.tiptap.view.focus())
  await page.evaluate((pos) => window.ed.tiptap.commands.setTextSelection(pos), s.pos)
  const n = await page.evaluate(() => window.ed.getValue().content.content.length)
  await page.keyboard.press('Enter')
  await page.keyboard.type('Z')
  await settle()
  assert.equal(await page.evaluate(() => window.ed.getValue().content.content.length), n + 1)
  assert.ok(!(await caret()).inSpacer)
  await assertCleanValue('enter at line break')
  await assertInvariant('enter at line break')
})

await q.finish()
