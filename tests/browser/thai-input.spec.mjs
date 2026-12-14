// Thai input sequence check (WTT 2.0) with real keyboard input and a real paste event. Run: node tests/browser/thai-input.spec.mjs
import assert from 'node:assert/strict'
import { launch, newPage, waitForFocus } from './_shared/harness.mjs'

const KO = 'ก'
const THO = '้'
const EK = '่'
const SARA_E = 'เ'
const SARA_AA = 'า'

const browser = await launch()
const { page, errors } = await newPage(browser)
let failures = 0
const check = async (name, fn) => {
  try {
    await fn()
    console.log('  ok  -', name)
  } catch (e) {
    failures++
    console.log('  FAIL-', name, '\n      ', e.message)
  }
}
const mount = (opts = {}, text = '') =>
  page.evaluate(
    ({ opts, text }) => {
      window.ed?.destroy()
      const doc = { version: 'doc@1', layout: { size: 'A4', marginsMm: { top: 20, right: 20, bottom: 20, left: 20 }, lineHeight: 1.3 }, content: { type: 'doc', content: [text ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' }] } }
      window.ed = DDT.createDocumentEditor({ element: document.getElementById('app'), value: doc, ...opts })
      window.ed.focus()
      window.ed.tiptap.commands.focus('end')
    },
    { opts, text },
  ).then(() => waitForFocus(page)).then(() => page.waitForTimeout(60))
const text = () => page.evaluate(() => window.ed.tiptap.getText())
// Firefox ignores the clipboardData option of the ClipboardEvent constructor (the event keeps an empty one), so the data is attached as a property instead.
const pasteText = (value) =>
  page.evaluate((value) => {
    const dt = new DataTransfer()
    dt.setData('text/plain', value)
    const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'clipboardData', { value: dt })
    document.querySelector('.ProseMirror').dispatchEvent(event)
  }, value)

await check('a repeated tone mark is ignored while typing', async () => {
  await mount()
  await page.keyboard.type(KO + THO + THO + THO + EK, { delay: 5 })
  assert.equal(await text(), KO + THO)
})

await check('a tone mark at the start of a paragraph and after a space is ignored', async () => {
  await mount()
  await page.keyboard.type(THO + ' ' + EK + KO + EK, { delay: 5 })
  assert.equal(await text(), ' ' + KO + EK)
})

await check('ordinary Thai words are typed as they are', async () => {
  await mount()
  const words = 'สวัสดี น้ำ เกาะ สิทธิ์ กุ้ง'
  await page.keyboard.type(words, { delay: 5 })
  assert.equal(await text(), words)
})

await check('pasted text loses the characters that break the rules, and one undo removes the whole paste', async () => {
  await mount({}, KO)
  await pasteText(THO + THO + EK + 'ab')
  await page.waitForTimeout(30)
  assert.equal(await text(), KO + THO + 'ab')
  await page.keyboard.press('Control+z')
  assert.equal(await text(), KO)
})

await check('strict mode refuses a following vowel after a leading vowel, basic mode accepts it', async () => {
  await mount({ thaiInputCheck: 'strict' })
  await page.keyboard.type(SARA_E + SARA_AA, { delay: 5 })
  assert.equal(await text(), SARA_E)
  await mount({ thaiInputCheck: 'basic' })
  await page.keyboard.type(SARA_E + SARA_AA, { delay: 5 })
  assert.equal(await text(), SARA_E + SARA_AA)
})

await check('the check can be switched off', async () => {
  await mount({ thaiInputCheck: false })
  await page.keyboard.type(KO + THO + THO, { delay: 5 })
  assert.equal(await text(), KO + THO + THO)
  await pasteText(THO)
  await page.waitForTimeout(30)
  assert.equal(await text(), KO + THO + THO + THO)
})

await check('no console / page errors', async () => {
  assert.deepEqual(errors, [])
})

await browser.close()
if (failures) {
  console.log(`\n${failures} failing`)
  process.exit(1)
}
console.log('\nthai input browser checks passed')
