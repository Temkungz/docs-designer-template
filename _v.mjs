import { writeFileSync } from 'node:fs'
import { createQa, makeDoc } from './tests/browser/qa/_qa.mjs'
const q = await createQa('v'); const { page } = q
const text = (t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })
const cell = (content, header = false) => ({ type: header ? 'tableHeader' : 'tableCell', content })
const row = (...cells) => ({ type: 'tableRow', content: cells })
const sentence = (i) => `${i}. The supplier reports progress in writing every week and corrects any defect within seven days.`
const filler = (tag, n) => Array.from({ length: n }, (_, i) => text(`${tag} ${i} ` + 'lorem ipsum dolor sit amet '.repeat(9)))
const doc = makeDoc([]); doc.content.content = [...filler('Intro', 4), { type: 'table', attrs: { repeatHeader: process.argv[4] !== 'norep' }, content: [row(cell([text('Clause')], true), cell([text('Terms')], true)), row(cell([text('Scope')]), cell(Array.from({ length: 56 }, (_, i) => text(sentence(i + 1))))), ...Array.from({ length: 6 }, (_, i) => row(cell([text('Row ' + i)]), cell([text('Open')])))] }, ...filler('After', 3)]
await page.evaluate((doc) => { window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc, layout: { marginsMm: { top: 25.4, right: 25.4, bottom: 25.4, left: 25.4 } } }); window.ed.layoutNow() }, doc)
if (process.argv[3]) await page.addStyleTag({ content: '@media print{' + process.argv[3] + '}' })
writeFileSync(process.argv[2], await page.pdf({ preferCSSPageSize: true }))
await q.finish()
