// QA: keys of the document JSON next to version, layout and content (a title, an id, your own data) are kept, given back by getValue and
// onChange after real typing, replaced by setValue, and left out with keepExtraKeys: false. Run: node tests/browser/qa/extra-keys.spec.mjs
import assert from 'node:assert/strict'
import { createQa, makeDoc } from './_qa.mjs'

const q = await createQa('extra-keys')
const { page, check, settle, focusEditor } = q

const withExtras = () => ({ ...makeDoc(['hello']), title: 'Contract', meta: { id: 7, tags: ['a', 'b'] } })
const create = (doc, options = {}) =>
  page.evaluate(
    ({ doc, options }) => {
      window.ed?.destroy()
      window.changes = []
      window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc, onChange: (v) => window.changes.push(v), ...options })
      window.ed.layoutNow()
    },
    { doc, options },
  )

await check('load: getValue gives the extra keys back, unchanged', async () => {
  await create(withExtras())
  await settle()
  const value = await page.evaluate(() => window.ed.getValue())
  assert.equal(value.title, 'Contract')
  assert.deepEqual(value.meta, { id: 7, tags: ['a', 'b'] })
  assert.deepEqual(Object.keys(value).slice(-3), ['version', 'layout', 'content'])
})

await check('typing: the next onChange still carries the extra keys', async () => {
  await create(withExtras())
  await settle()
  await focusEditor()
  await page.keyboard.type('abc')
  const last = await page.evaluate(() => window.changes.at(-1))
  assert.equal(last.title, 'Contract')
  assert.deepEqual(last.meta, { id: 7, tags: ['a', 'b'] })
  assert.ok(JSON.stringify(last.content).includes('abc'))
})

await check('setValue replaces the extra keys with those of the new document', async () => {
  await create(withExtras())
  await settle()
  await page.evaluate((doc) => window.ed.setValue(doc), { ...makeDoc(['second']), title: 'Second' })
  await settle()
  const value = await page.evaluate(() => window.ed.getValue())
  assert.equal(value.title, 'Second')
  assert.equal(value.meta, undefined)
})

await check('keepExtraKeys: false writes only version, layout and content', async () => {
  await create(withExtras(), { keepExtraKeys: false })
  await settle()
  await focusEditor()
  await page.keyboard.type('x')
  const keys = await page.evaluate(() => [Object.keys(window.ed.getValue()), Object.keys(window.changes.at(-1))])
  assert.deepEqual(keys[0].sort(), ['content', 'layout', 'version'])
  assert.deepEqual(keys[1].sort(), ['content', 'layout', 'version'])
})

await q.finish()
