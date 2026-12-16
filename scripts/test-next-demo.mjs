// End-to-end check of demo/next-app: packs the lib, installs the tarball into the demo, runs `next build`
// (type-check + production build), starts `next start` and drives the page in headless Chromium.
// Slow (~30 s) and needs network for `npm install`, so it is a separate script:  npm run test:next-demo
import { spawn, execFileSync } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createServer } from 'node:net'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { platformKey } from '../tests/browser/_shared/harness.mjs'

const root = resolve(import.meta.dirname, '..')
const demo = join(root, 'demo/next-app')
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: 'pipe', encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
const freePort = () =>
  new Promise((ok) => {
    const s = createServer().listen(0, () => {
      const { port } = s.address()
      s.close(() => ok(port))
    })
  })

console.log('- pack the library into demo/next-app/vendor')
run('npm', ['run', 'demo:next:pack'], root)
console.log('- install the tarball into the demo (fresh copy of the lib)')
rmSync(join(demo, 'node_modules/docs-designer-template'), { recursive: true, force: true })
run('npm', ['install', '--no-audit', '--no-fund'], demo)
console.log('- next build')
rmSync(join(demo, '.next'), { recursive: true, force: true })
run('npx', ['next', 'build'], demo)

const port = await freePort()
const server = spawn('npx', ['next', 'start', '-p', String(port)], { cwd: demo, stdio: 'pipe', detached: true })
let failed = false
try {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`http://localhost:${port}/`)).ok) break
    } catch {
      await new Promise((r) => setTimeout(r, 500))
    }
  }
  const executablePath = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium/chrome-linux64/chrome'].find((p) => existsSync(p))
  const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] })
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  const ssrHtml = await (await fetch(`http://localhost:${port}/`)).text()
  assert.ok(!ssrHtml.includes('ProseMirror'), 'the editor must not be server-rendered (ssr:false)')
  await page.goto(`http://localhost:${port}/`)
  await page.waitForSelector('.ProseMirror')
  const settle = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))))
  const json = async () => JSON.parse(await page.inputValue('[data-testid=json]'))

  await settle()
  assert.equal((await json()).version, 'doc@1')
  console.log('ok - renders on the client; not in the server HTML')

  await page.click('.ProseMirror p')
  await page.keyboard.press(platformKey('Control+End'))
  await page.keyboard.type(' typed')
  await settle()
  assert.match(JSON.stringify(await json()), /Type here\. The page breaks follow A4, like Word\. typed/)
  console.log('ok - typing updates the controlled value and the JSON box')

  // The toolbar and the rulers are the library's own (the `toolbar` and `ruler` props), not buttons written in the demo.
  assert.ok(await page.isVisible('.ddt-toolbar'), 'the library toolbar is shown')
  assert.ok(await page.isVisible('.ddt-ruler'), 'the library ruler is shown')
  await page.keyboard.press(platformKey('Shift+Control+ArrowLeft'))
  await page.click('button[aria-label="Bold"]')
  await settle()
  assert.match(JSON.stringify(await json()), /"type":"bold"/)
  await page.click('button[aria-label="Page margins"]')
  await page.click('.ddt-tb-panel:not([hidden]) .ddt-tb-item:has-text("Narrow")')
  await settle()
  assert.equal((await json()).layout.marginsMm.left, 12.7)
  console.log('ok - the library toolbar (bold, margins) works through the React component')

  await page.click('button[aria-label="View (read only)"]')
  assert.equal(await page.getAttribute('.ProseMirror', 'contenteditable'), 'false')
  await page.click('button[aria-label="Edit"]')
  assert.equal(await page.getAttribute('.ProseMirror', 'contenteditable'), 'true')
  console.log('ok - view / edit switch of the toolbar')

  await page.click('button:has-text("Save")')
  assert.match(await page.textContent('body'), /Saved \d+ characters of JSON/)
  console.log('ok - Save reads the document through the ref handle')

  const doc = { version: 'doc@1', layout: { size: 'A4', marginsMm: { top: 20, right: 20, bottom: 20, left: 20 }, lineHeight: 1.3 }, content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'loaded json' }] }] } }
  await page.fill('[data-testid=json]', JSON.stringify(doc))
  await page.click('button:has-text("Load JSON")')
  await settle()
  assert.equal(await page.textContent('.ProseMirror'), 'loaded json')
  console.log('ok - Load JSON')

  // A document the editor has to repair is explained on the page (like the main demo), and the box shows what the editor really uses.
  const status = () => page.textContent('[data-testid=status]')
  const bad = { ...doc, layout: { ...doc.layout, marginsMm: { ...doc.layout.marginsMm, top: -5 } } }
  await page.fill('[data-testid=json]', JSON.stringify(bad))
  await page.click('button:has-text("Load JSON")')
  await settle()
  assert.match(await status(), /^Loaded with problems: .*top: -5 is outside .*\[out-of-range\]/)
  assert.equal((await json()).layout.marginsMm.top, 5)
  assert.equal(await page.textContent('.ProseMirror'), 'loaded json')
  // A value that is no document at all is refused and the document stays.
  await page.fill('[data-testid=json]', '"oops"')
  await page.click('button:has-text("Load JSON")')
  await settle()
  assert.match(await status(), /^Not loaded, the document is unchanged: /)
  assert.equal(await page.textContent('.ProseMirror'), 'loaded json')
  console.log('ok - a document that needs repair or is refused is explained on the page')

  assert.deepEqual(errors, [])
  console.log('ok - no console errors')
  await browser.close()
} catch (e) {
  failed = true
  console.error(e)
} finally {
  // `npx` starts `next-server` as a child: kill the whole process group, not just npx.
  try {
    process.kill(-server.pid, 'SIGTERM')
  } catch {
    server.kill('SIGTERM')
  }
}
if (failed) process.exit(1)
console.log('next demo OK')
process.exit(0)
