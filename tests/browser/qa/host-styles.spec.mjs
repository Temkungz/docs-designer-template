// QA: the text styles of the web page around the editor do not reach the paper. A page that centres its text (a new Vite app does), spaces its letters or
// writes rules for elements (p, h1, td, ul, strong, div, *...) must get the same paper as a page without any of it; a host that styles the paper on purpose, with a
// rule that names the editor, still can. Run: node tests/browser/qa/host-styles.spec.mjs
import assert from 'node:assert/strict'
import { createQa, makeDoc } from './_qa.mjs'

const q = await createQa('host-styles')
const { page, check, mount } = q

const t = (text) => ({ type: 'text', text })
const p = (text) => ({ type: 'paragraph', content: [t(text)] })
const h = (level, text) => ({ type: 'heading', attrs: { level }, content: [t(text)] })
const cell = (text, type = 'tableCell') => ({ type, content: [p(text)] })
const row = (...cells) => ({ type: 'tableRow', content: cells })
const item = (text, ...more) => ({ type: 'listItem', content: [p(text), ...more] })
const long = 'The supplier reports progress in writing every week and corrects any defect within seven days. '.repeat(3)

const doc = makeDoc([])
doc.content.content = [
  h(1, 'One'),
  h(2, 'Two'),
  p(long),
  { type: 'paragraph', attrs: { textAlign: 'center' }, content: [t('Centred')] },
  { type: 'bulletList', content: [item('first', { type: 'bulletList', content: [item('inner')] }), item('second')] },
  { type: 'orderedList', content: [item('one'), item('two')] },
  { type: 'blockquote', content: [p('Quoted')] },
  { type: 'table', content: [row(cell('Head', 'tableHeader'), cell('Head', 'tableHeader')), row(cell('a'), cell('b'))] },
  { type: 'paragraph', content: ['bold', 'italic', 'underline', 'strike', 'code'].map((type) => ({ ...t(`${type} `), marks: [{ type }] })) },
]
const one = (text) => ({ default: { type: 'doc', content: [p(text)] } })
doc.headerFooter = { header: one('Header text'), footer: one('Footer text') }

// What a page hands down to everything in it, and what it writes for plain elements.
const HOST = `body{text-align:center;text-transform:uppercase;letter-spacing:3px;word-spacing:8px;font-weight:700;font-style:italic;text-indent:2em;text-shadow:1px 1px red;line-height:3;white-space:nowrap;font-variant:small-caps}
p{font-size:9px;color:red;font-family:serif;line-height:2.5;letter-spacing:2px;text-align:right;text-indent:3em}
h1,h2,h3{font-weight:300;letter-spacing:-.05em;line-height:1;text-transform:uppercase;text-align:right}
ul,ol{list-style:none}li{color:blue}td{font-size:8px;text-align:right}th{text-align:left;font-weight:300}table{font-size:8px}blockquote{font-style:italic;color:#888}`
// Rules that reach the marks in a line and the boxes around the text: a reset sheet, or a rule for every element.
const HOST_ALL = `${HOST}
span,strong,em,u,s,code{font:inherit;text-decoration:none;color:red;letter-spacing:3px}
div{text-align:center;letter-spacing:2px;line-height:2}
*{text-align:center;letter-spacing:2px;line-height:2;text-transform:uppercase;font-weight:300}`

/** What every element with text on the paper looks like and where it stands. */
const paper = () =>
  page.evaluate(() => {
    window.ed.layoutNow()
    const root = document.querySelector('.ddt-paper')
    const area = root.getBoundingClientRect()
    return [...root.querySelectorAll('p,h1,h2,h3,ul,ol,li,blockquote,td,th,strong,em,u,s,code,.ddt-hf-box')].map((el) => {
      const s = getComputedStyle(el)
      const r = el.getBoundingClientRect()
      return [
        el.tagName,
        el.textContent.slice(0, 12),
        ...['text-align', 'text-indent', 'text-transform', 'letter-spacing', 'word-spacing', 'font-family', 'font-size', 'font-style', 'font-weight', 'font-variant', 'line-height', 'color', 'white-space', 'list-style-type', 'text-shadow', 'text-decoration-line'].map((name) => s.getPropertyValue(name)),
        Math.round(r.left - area.left),
        Math.round(r.top - area.top),
        Math.round(r.width),
        Math.round(r.height),
      ].join('|')
    })
  })
const withStyle = async (css, fn) => {
  const tag = await page.addStyleTag({ content: css })
  try {
    return await fn()
  } finally {
    await tag.evaluate((el) => el.remove())
  }
}

for (const [name, css] of [
  ['the styles of the page around the editor, inherited or written for plain elements, change nothing on the paper', HOST],
  ['rules of the page for the marks, for div and for every element change nothing on the paper', HOST_ALL],
]) {
  await check(name, async () => {
    await mount(doc)
    const clean = await paper()
    assert.ok(clean.length > 20, `elements read: ${clean.length}`)
    // after the styles of the library, the harder order: a style sheet of the page that loads late
    const styled = await withStyle(css, async () => {
      await mount(doc)
      return paper()
    })
    assert.deepEqual(styled, clean)
  })
}

await check('a rule that names the editor still styles the paper', async () => {
  await mount(doc)
  const seen = await withStyle(`${HOST_ALL}.ddt-host .ProseMirror{text-align:justify;letter-spacing:1px}.ddt-host .ProseMirror h1{letter-spacing:4px;font-style:italic}`, async () => {
    await mount(doc)
    return page.evaluate(() => {
      const of = (sel) => getComputedStyle(document.querySelector(`.ddt-host .ProseMirror ${sel}`))
      return { p: [of('p').textAlign, of('p').letterSpacing], h1: [of('h1').letterSpacing, of('h1').fontStyle], li: of('li').textAlign }
    })
  })
  assert.deepEqual(seen, { p: ['justify', '1px'], h1: ['4px', 'italic'], li: 'justify' })
})

await q.finish()
