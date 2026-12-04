// @chromium-only (uses page.pdf, which Firefox and WebKit do not have)
// Spike: can the editor live in a Shadow DOM? Run: node tests/browser/element-shadow-spike.spec.mjs
// We compare Light DOM and Shadow DOM (adoptedStyleSheets) for the three things a print-ready editor needs:
//   1. the page-break CSS (`break-after: page`) works when printing (page.pdf)
//   2. `@page { size; margin }` is honoured
//   3. `@font-face` declared next to the component is usable
// The result decides the design (see docs/journal/M4-distribution.md). Observations are printed as `info -`;
// only the facts the design relies on are asserted.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { launch } from './_shared/harness.mjs'

const browser = await launch()
const fontFile = ['/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'].find((p) => existsSync(p))
const fontUrl = fontFile ? `data:font/ttf;base64,${readFileSync(fontFile).toString('base64')}` : null

const css = `
@page { size: 100mm 100mm; margin: 5mm }
.sec { height: 60mm; break-after: page; background: #def }
.t { font-family: SpikeMono, serif; font-size: 20px }
${fontUrl ? `@font-face { font-family: SpikeMono; src: url(${fontUrl}) format('truetype') }` : ''}
`

async function run(mode) {
  const page = await browser.newPage()
  await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"><div id="host"></div></body></html>')
  await page.evaluate(
    ({ mode, css }) => {
      const host = document.getElementById('host')
      const html = '<div class="sec">1</div><div class="sec">2</div><div class="sec">3</div><span class="t" id="w">iiiiiiii</span><br><span class="t" id="m">WWWWWWWW</span>'
      if (mode === 'light') {
        const style = document.createElement('style')
        style.textContent = css
        document.head.appendChild(style)
        host.innerHTML = html
      } else {
        const root = host.attachShadow({ mode: 'open' })
        const sheet = new window.CSSStyleSheet()
        sheet.replaceSync(css)
        root.adoptedStyleSheets = [sheet]
        root.innerHTML = html
      }
    },
    { mode, css },
  )
  await page.evaluate(() => document.fonts.ready)
  const widths = await page.evaluate((mode) => {
    const scope = mode === 'light' ? document : document.getElementById('host').shadowRoot
    const w = scope.getElementById('w').getBoundingClientRect().width
    const m = scope.getElementById('m').getBoundingClientRect().width
    return { w, m, monospaceApplied: Math.abs(w - m) < 0.5, documentFonts: document.fonts.size }
  }, mode)
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true })
  const text = pdf.toString('latin1')
  const pages = (text.match(/\/Type\s*\/Page[^s]/g) ?? []).length
  const box = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(text)
  const sizeMm = box ? [Math.round((Number(box[1]) / 72) * 25.4), Math.round((Number(box[2]) / 72) * 25.4)] : null
  await page.close()
  return { pages, sizeMm, ...widths }
}

const light = await run('light')
const shadow = await run('shadow')
console.log('info - light DOM :', JSON.stringify(light))
console.log('info - shadow DOM:', JSON.stringify(shadow))
console.log(`info - page breaks work in shadow: ${shadow.pages === light.pages}`)
console.log(`info - @page honoured in shadow (adoptedStyleSheets): ${JSON.stringify(shadow.sizeMm) === JSON.stringify(light.sizeMm)}`)
console.log(`info - @font-face in shadow style usable: ${shadow.monospaceApplied}`)

// What the design relies on: Light DOM gives page breaks + @page + @font-face with ordinary document CSS.
assert.equal(light.pages, 4, 'light DOM: three page-broken sections + the text after them = 4 pages')
assert.deepEqual(light.sizeMm, [100, 100], 'light DOM: @page size is honoured')
if (fontUrl) assert.equal(light.monospaceApplied, true, 'light DOM: @font-face is usable')
console.log('ok - light DOM supports page breaks, @page and @font-face (decision: no Shadow DOM)')
await browser.close()
