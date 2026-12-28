// QA: with incrementalLayout (default on) only what an edit changed is measured again. The pages must come out as if everything had been
// measured: after each edit the page breaks are compared with the ones `relayout()` draws from scratch.
// Run: node tests/browser/qa/incremental-layout.spec.mjs
import assert from 'node:assert/strict'
import { createQa, makeDoc, thaiParagraph } from './_qa.mjs'

const q = await createQa('incremental-layout')
const { page, check, mount } = q

const text = (t) => [{ type: 'text', text: t }]
const para = (t) => ({ type: 'paragraph', content: text(t) })
const cell = (t, type = 'tableCell') => ({ type, content: [para(t)] })
const table = (rows) => ({
  type: 'table',
  content: Array.from({ length: rows }, (_, r) => ({ type: 'tableRow', content: [0, 1, 2].map((c) => cell(`${r}.${c} ${thaiParagraph(r + c, 3 + (r % 3) * 4)}`, r === 0 ? 'tableHeader' : 'tableCell')) })),
})
const content = []
for (let i = 0; i < 60; i++) {
  if (i % 11 === 6) content.push(table(9))
  else if (i % 13 === 4) content.push({ type: 'heading', attrs: { level: 2 }, content: text(`Heading ${i}`) })
  else if (i % 17 === 9) content.push({ type: 'bulletList', content: [0, 1, 2, 3].map((n) => ({ type: 'listItem', content: [para(`item ${n} ${thaiParagraph(n, 12)}`)] })) })
  else if (i % 19 === 11) content.push({ type: 'blockquote', content: [para(thaiParagraph(i, 60))] })
  else content.push(para(`P${i} ${thaiParagraph(i, 20 + ((i * 7) % 60))}`))
}
const doc = makeDoc(content)

const create = async (options = {}) => {
  await mount(doc, options)
  await done()
}
/** Waits for two frames and then until no page is waiting for its turn. */
const done = async () => {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await page.waitForFunction(() => !window.ed.tiptap.view.dom.hasAttribute('data-ddt-pending'), null, { timeout: 30000 })
}
/** Where every page break stands: its place in the document, its top and its bottom. */
const breaks = () =>
  page.evaluate(() => {
    const view = window.ed.tiptap.view
    const top = view.dom.getBoundingClientRect().top
    return {
      pages: window.ed.getPageCount(),
      at: [...view.dom.querySelectorAll('.ddt-pagebreak')].map((s) => {
        const r = s.getBoundingClientRect()
        return [view.posAtDOM(s, 0), Math.round(r.top - top), Math.round(r.bottom - top)]
      }),
    }
  })
const same = (got, full, label, first = Infinity) => {
  if (first === Infinity) {
    assert.equal(got.pages, full.pages, `${label}: number of pages`)
    assert.equal(got.at.length, full.at.length, `${label}: number of page breaks`)
  }
  full.at.slice(0, first).forEach((b, i) => {
    const a = got.at[i]
    assert.ok(a && a[0] === b[0] && Math.abs(a[1] - b[1]) <= 1 && Math.abs(a[2] - b[2]) <= 1, `${label}: break ${i + 1} is ${JSON.stringify(a)}, from scratch ${JSON.stringify(b)}`)
  })
}
const compare = async (label) => {
  await done()
  const got = await breaks()
  await page.evaluate(() => window.ed.relayout())
  await done()
  same(got, await breaks(), label)
}
/** Puts the caret into the n-th text block counted from the start (negative: from the end), at its end, and runs a command. */
const edit = (n, what, arg) =>
  page.evaluate(
    ({ n, what, arg }) => {
      const editor = window.ed.tiptap
      const ends = []
      editor.state.doc.descendants((node, pos) => {
        if (!node.isTextblock) return true
        ends.push(pos + node.nodeSize - 1)
        return false
      })
      editor.commands.setTextSelection(ends.at(n))
      if (what === 'type') editor.commands.insertContent(arg)
      else if (what === 'enter') for (let i = 0; i < arg; i++) editor.commands.splitBlock()
      else if (what === 'delete') editor.commands.deleteRange({ from: editor.state.selection.from - arg, to: editor.state.selection.from })
      else if (what === 'join') editor.commands.joinBackward()
      else if (what === 'row') editor.commands.addRowAfter()
      else if (what === 'heading') editor.commands.setHeading({ level: 1 })
    },
    { n, what, arg },
  )

await check('edits at the start, in the middle and at the end: the same page breaks as measuring everything', async () => {
  await create()
  assert.ok((await breaks()).pages >= 10, 'the document should be long')
  const steps = [
    [1, 'type', ' more words that make this paragraph longer '.repeat(6)],
    [2, 'enter', 3],
    [-1, 'type', thaiParagraph(1, 80)],
    [30, 'enter', 2],
    [12, 'row'],
    [12, 'type', thaiParagraph(2, 50)],
    [3, 'delete', 60],
    [20, 'heading'],
    [40, 'join'],
    [0, 'type', 'x'],
  ]
  for (const [n, what, arg] of steps) {
    await edit(n, what, arg)
    await compare(`${what} in block ${n}`)
  }
})

await check('after an edit near the start the first pages are final at once, the rest follows by itself', async () => {
  await create()
  await edit(1, 'enter', 4)
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const early = await breaks()
  await done()
  const late = await breaks()
  await page.evaluate(() => window.ed.relayout())
  await done()
  const full = await breaks()
  same(early, full, 'two frames after the edit', 2)
  same(late, full, 'when nothing is waiting any more')
})

await check('pages that wait their turn keep their breaks, also where a table row is cut', async () => {
  // long tables of short rows of uneven height: a few lines added at the top move other rows onto the page ends
  const long = (t) => ({
    type: 'table',
    content: Array.from({ length: 60 }, (_, r) => ({ type: 'tableRow', content: [0, 1, 2].map((c) => cell(`${t}.${r}.${c} ${thaiParagraph(r, c === 1 ? 4 + ((r * 7) % 11) : 2)}`)) })),
  })
  await mount(makeDoc(Array.from({ length: 6 }, (_, t) => [para(`Table ${t}`), long(t)]).flat()))
  await done()
  const before = (await breaks()).at.length
  await edit(0, 'enter', 3)
  // the number of breaks in every frame, from right after the edit until nothing is waiting
  const seen = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const dom = window.ed.tiptap.view.dom
        const counts = []
        const look = () => {
          counts.push(dom.querySelectorAll('.ddt-pagebreak').length)
          if (dom.hasAttribute('data-ddt-pending')) requestAnimationFrame(look)
          else resolve(counts)
        }
        requestAnimationFrame(look)
      }),
  )
  const least = Math.min(before, (await breaks()).at.length) - 3
  assert.ok(Math.min(...seen) >= least, `breaks per frame ${seen.join(' ')}, there should never be fewer than ${least}`)
})

await check('relayout() picks up a style the page adds to a paragraph far down', async () => {
  await create()
  const before = (await breaks()).pages
  await page.addStyleTag({ content: '.ddt-host .ProseMirror p:last-child { line-height: 12 !important }' })
  await page.evaluate(() => window.ed.relayout())
  await done()
  assert.ok((await breaks()).pages > before, 'the taller last paragraph needs more pages')
  await page.evaluate(() => [...document.querySelectorAll('style')].pop().remove())
  await page.evaluate(() => window.ed.relayout())
  await done()
  assert.equal((await breaks()).pages, before)
})

await check('a style the page adds while the editor is open is picked up at the next edit, without relayout()', async () => {
  const rules = [
    '.ddt-host .ProseMirror td p { font-size: 13px !important }',
    '.ddt-host .ProseMirror td { padding: 14px !important }',
    '.ddt-host .ProseMirror blockquote p { margin-bottom: 30px !important }',
  ]
  for (const rule of rules) {
    await create()
    await page.addStyleTag({ content: rule })
    await edit(1, 'type', 'x')
    await compare(rule)
    await page.evaluate(() => [...document.querySelectorAll('style')].pop().remove())
  }
})

await check('hidden while pages wait their turn: the pages stay as they are, and are right again when shown', async () => {
  await create()
  const before = (await breaks()).pages
  await edit(1, 'enter', 4)
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await page.evaluate(() => (document.querySelector('.ddt-host').style.display = 'none'))
  await page.waitForTimeout(1500)
  assert.ok((await page.evaluate(() => window.ed.getPageCount())) >= before, 'the number of pages while hidden')
  await page.evaluate(() => (document.querySelector('.ddt-host').style.display = ''))
  await page.waitForTimeout(100)
  await compare('shown again')
})

await check('incrementalLayout: false measures everything at once and ends on the same breaks', async () => {
  await create()
  await edit(2, 'enter', 3)
  await done()
  const on = await breaks()
  await create({ incrementalLayout: false })
  await edit(2, 'enter', 3)
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  assert.equal(await page.evaluate(() => window.ed.tiptap.view.dom.hasAttribute('data-ddt-pending')), false)
  same(await breaks(), on, 'the two ways')
})

await q.finish()
