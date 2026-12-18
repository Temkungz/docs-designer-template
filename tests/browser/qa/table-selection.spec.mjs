// QA: dragging across table cells tints them and keeps every table border line drawn (0.19.1; a positioned selected cell had hidden the lines).
// Run: node tests/browser/qa/table-selection.spec.mjs
import assert from 'node:assert/strict'
import { createQa, makeDoc } from './_qa.mjs'
import { newPage } from '../_shared/harness.mjs'

const q = await createQa('table-selection')
const { browser, check } = q

const para = (text) => ({ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] })
const cell = (content, type = 'tableCell') => ({ type, content })
const row = (...cells) => ({ type: 'tableRow', content: cells })
const table = (...rows) => ({ type: 'table', content: rows })
const doc = makeDoc([])
doc.content.content = [
  para('before'),
  table(
    row(cell([para('Feature')], 'tableHeader'), cell([para('Button')], 'tableHeader'), cell([para('Shortcut')], 'tableHeader')),
    row(cell([para('Heading')]), cell([para('Text style')]), cell([para('1 to 6')])),
    row(cell([para('Table')]), cell([table(row(cell([para('a')], 'tableHeader'), cell([para('b')], 'tableHeader')), row(cell([para('c')]), cell([para('d')])))]), cell([para('Tab moves')])),
  ),
  para('after'),
]

const settle = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))))
const rect = (page, selector, index) =>
  page.evaluate(([s, i]) => {
    const r = document.querySelectorAll(s)[i].getBoundingClientRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height }
  }, [selector, index])
/** Drags from one cell to another like a person does. */
const drag = async (page, from, to) => {
  await page.mouse.move(from.x + 8, from.y + 6)
  await page.mouse.down()
  await page.mouse.move(to.x + to.w - 8, to.y + to.h - 6, { steps: 8 })
  await page.mouse.up()
  await settle(page)
}
/** The border pixels (the border colour, #444) of the first picture must still be dark in the second; and a cell's inside must be tinted. */
const compare = (page, before, after, tinted) =>
  page.evaluate(
    async ([b64a, b64b, tint]) => {
      const read = async (b64) => {
        const img = new Image()
        img.src = 'data:image/png;base64,' + b64
        await img.decode()
        const c = document.createElement('canvas')
        c.width = img.width
        c.height = img.height
        const g = c.getContext('2d')
        g.drawImage(img, 0, 0)
        return { data: g.getImageData(0, 0, img.width, img.height).data, width: img.width, height: img.height }
      }
      const a = await read(b64a)
      const b = await read(b64b)
      let border = 0
      let lost = 0
      for (let i = 0; i < a.data.length; i += 4) {
        if (a.data[i] === 68 && a.data[i + 1] === 68 && a.data[i + 2] === 68) {
          border++
          if (b.data[i] + b.data[i + 1] + b.data[i + 2] > 300) lost++
        }
      }
      // a point inside the first selected cell (its left padding, no text) is bluer than before
      const at = (img, x, y) => {
        const i = (Math.round(y * img.height) * img.width + Math.round(x * img.width)) * 4
        return [img.data[i], img.data[i + 1], img.data[i + 2]]
      }
      return { border, lost, before: at(a, tint[0], tint[1]), after: at(b, tint[0], tint[1]) }
    },
    [before.toString('base64'), after.toString('base64'), tinted],
  )

for (const dpr of [1, 2]) {
  const { page } = dpr === 1 ? q : await newPage(browser, { width: 900, height: 700, deviceScaleFactor: dpr })
  await page.evaluate((doc) => {
    window.ed?.destroy()
    window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc })
    window.ed.layoutNow()
  }, doc)
  await settle(page)
  const th = await rect(page, '.ProseMirror th', 0)
  const clip = { x: Math.max(0, th.x - 20), y: th.y - 20, width: 700, height: 220 }

  const scenario = async (name, from, to, expectCells) => {
    await page.evaluate(() => window.ed.tiptap.commands.setTextSelection(2)) // a caret in the first paragraph: no cell is selected
    await settle(page)
    const before = await page.screenshot({ clip })
    await drag(page, await from(), await to())
    const cells = await page.evaluate(() => ({ kind: window.ed.tiptap.state.selection.constructor.name, count: document.querySelectorAll('.selectedCell').length }))
    assert.equal(cells.count, expectCells, `${name}: ${cells.kind} selects ${cells.count} cells`)
    const after = await page.screenshot({ clip })
    const first = await from()
    const mark = [(first.x + 3 - clip.x) / clip.width, (first.y + first.h - 4 - clip.y) / clip.height]
    const r = await compare(page, before, after, mark)
    assert.ok(r.border > 400, `${name}: only ${r.border} border pixels found, the picture does not show the table`)
    assert.equal(r.lost, 0, `${name}: ${r.lost} of ${r.border} border pixels are no longer dark`)
    assert.ok(r.after[2] > r.before[2] || r.after[0] < r.before[0], `${name}: the selected cell is not tinted (${r.before} -> ${r.after})`)
  }

  await check(`drag across the cells of a table with a nested table keeps its border lines (device pixel ratio ${dpr})`, () =>
    scenario('outer', () => rect(page, '.ProseMirror th', 0), () => rect(page, '.ProseMirror td', 4), 6))
  await check(`drag across the cells of the nested table keeps its border lines (device pixel ratio ${dpr})`, () =>
    scenario('nested', () => rect(page, '.ProseMirror table table th', 0), () => rect(page, '.ProseMirror table table td', 1), 4))
}

await q.finish()
