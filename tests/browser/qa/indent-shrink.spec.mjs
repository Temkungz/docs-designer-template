// QA: a paragraph indent larger than the text area is drawn no further than the text area allows (shrinkIndent, default on), only on screen:
// the stored value stays, comes back on wide paper, and the ruler value and indent buttons start from what is drawn.
// Run: node tests/browser/qa/indent-shrink.spec.mjs
import assert from 'node:assert/strict'
import { createQa, makeDoc } from './_qa.mjs'

const q = await createQa('indent-shrink')
const { page, check, settle } = q

const para = (attrs) => ({ type: 'paragraph', attrs, content: [{ type: 'text', text: 'ข้อความทดสอบ the quick brown fox' }] })
const NARROW = { size: 'custom', widthMm: 120, heightMm: 200 } // text area 80 mm with 20 mm margins, so an indent may reach 70 mm
const create = (attrs, layout = {}, options = {}) =>
  page.evaluate(
    ({ doc, options }) => {
      window.ed?.destroy()
      window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc, ...options })
      window.ed.layoutNow()
    },
    { doc: makeDoc([para(attrs)], layout), options },
  )
const drawn = () =>
  page.evaluate(() => {
    const mm = (px) => Math.round(((parseFloat(px) * 25.4) / 96) * 10) / 10
    const pm = document.querySelector('.ProseMirror')
    const p = pm.querySelector('p')
    const cs = getComputedStyle(p)
    const text = document.createRange()
    text.selectNodeContents(p)
    const pageLeft = pm.getBoundingClientRect().left
    return {
      marginLeft: mm(cs.marginLeft),
      textIndent: mm(cs.textIndent),
      width: mm(p.getBoundingClientRect().width),
      textRight: mm(text.getBoundingClientRect().right - pageLeft),
      paperWidth: mm(pm.getBoundingClientRect().width),
      inlineMargin: p.style.marginLeft,
      inlineIndent: p.style.textIndent,
    }
  })
const stored = () => page.evaluate(() => window.ed.getValue().content.content[0].attrs)
const near = (a, b, msg) => assert.ok(Math.abs(a - b) <= 0.3, `${msg}: ${a} vs ${b}`)

await check('wide paper: an indent that fits is drawn as stored', async () => {
  await create({ indentLeftMm: 100 })
  await settle()
  const d = await drawn()
  near(d.marginLeft, 100, 'margin-left')
  near(d.width, 70, 'paragraph width on A4 (170 mm text area)')
})

await check('narrow paper: the indent is drawn at 70 mm, 10 mm are left for the text, nothing runs past the right margin', async () => {
  await create({ indentLeftMm: 100 }, NARROW)
  await settle()
  const d = await drawn()
  near(d.marginLeft, 70, 'margin-left')
  near(d.width, 10, 'paragraph width')
  assert.ok(d.textRight <= d.paperWidth - 20 + 0.6, `text ends at ${d.textRight} mm, right margin starts at ${d.paperWidth - 20}`)
})

await check('only the drawing changes: stored value, inline style and getValue stay at 100 mm', async () => {
  await create({ indentLeftMm: 100 }, NARROW)
  await settle()
  assert.equal((await stored()).indentLeftMm, 100)
  const d = await drawn()
  assert.equal(d.inlineMargin, '100mm')
})

await check('wide paper again: the indent is back at 100 mm', async () => {
  await create({ indentLeftMm: 100 }, NARROW)
  await settle()
  await page.evaluate(() => window.ed.setLayout({ size: 'A4' }))
  await settle()
  near((await drawn()).marginLeft, 100, 'margin-left after A4')
  await page.evaluate(() => window.ed.setLayout({ size: 'custom', widthMm: 100, heightMm: 200 }))
  await settle()
  near((await drawn()).marginLeft, 50, 'margin-left at 100 mm paper (60 mm text area)')
})

await check('a hanging indent keeps its distance where it fits (left 100, first line -30 on 80 mm text area)', async () => {
  await create({ indentLeftMm: 100, indentFirstLineMm: -30 }, NARROW)
  await settle()
  const d = await drawn()
  near(d.marginLeft, 70, 'margin-left')
  near(d.textIndent, -30, 'text-indent') // first line at 40 mm
})

await check('a first line indent past the limit stops at the limit (left 20, first line +100)', async () => {
  await create({ indentLeftMm: 20, indentFirstLineMm: 100 }, NARROW)
  await settle()
  const d = await drawn()
  near(d.marginLeft, 20, 'margin-left')
  near(d.textIndent, 50, 'text-indent') // first line at 70 mm
})

await check('the first line may not start left of the margin (left 100, first line -150)', async () => {
  await create({ indentLeftMm: 100, indentFirstLineMm: -150 }, NARROW)
  await settle()
  const d = await drawn()
  near(d.marginLeft, 70, 'margin-left')
  near(d.textIndent, -70, 'text-indent')
})

await check('getParagraphIndent gives the drawn indent, the same as the ruler markers', async () => {
  await create({ indentLeftMm: 100, indentFirstLineMm: -30 }, NARROW)
  await settle()
  const indent = await page.evaluate(() => {
    window.ed.tiptap.commands.focus('start')
    return window.ed.getParagraphIndent()
  })
  assert.deepEqual(indent, { leftMm: 70, firstLineMm: -30 })
})

await check('the decrease button starts from the drawn indent: 100 -> 70 -> 57.3', async () => {
  await create({ indentLeftMm: 100 }, NARROW)
  await settle()
  await page.evaluate(() => {
    window.ed.tiptap.commands.focus('start')
    window.ed.tiptap.commands.decreaseIndent()
  })
  await settle()
  const left = (await stored()).indentLeftMm
  assert.ok(Math.abs(left - 57.3) < 0.05, `stored indent ${left}`)
})

await check('copy and paste keep the stored value (the HTML carries 100 mm)', async () => {
  await create({ indentLeftMm: 100 }, NARROW)
  await settle()
  const out = await page.evaluate(() => {
    const html = window.ed.tiptap.getHTML()
    window.ed.tiptap.commands.focus('end')
    window.ed.tiptap.commands.insertContent(html)
    return { html, attrs: window.ed.getValue().content.content.map((n) => n.attrs?.indentLeftMm ?? null) }
  })
  assert.ok(out.html.includes('margin-left: 100mm'), out.html)
  assert.ok(out.attrs.filter((v) => v === 100).length >= 2, JSON.stringify(out.attrs))
})

await check('shrinkIndent: false draws the stored value (the old behaviour)', async () => {
  await create({ indentLeftMm: 100 }, NARROW, { shrinkIndent: false })
  await settle()
  const d = await drawn()
  near(d.marginLeft, 100, 'margin-left')
  assert.ok(d.width < 1, `width ${d.width}`)
  const html = await page.evaluate(() => window.ed.tiptap.getHTML())
  assert.ok(!html.includes('--ddt-il'), html)
})

await q.finish()
