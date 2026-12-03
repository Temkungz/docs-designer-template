// Browser test for src/ruler. Run with plain node:  node tests/browser/ruler/ruler.spec.mjs
// It bundles src/ruler with esbuild (IIFE) into a temp dir, opens it in headless Chromium and drives it
// with a real mouse and keyboard.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, copyFileSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { chromium } from 'playwright'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..', '..')
const screens = join(here, '__screens__')
const PX_PER_MM = 96 / 25.4

function findChrome() {
  const candidates = [process.env.CHROME_PATH, '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', '/opt/pw-browsers/chromium/chrome-linux64/chrome']
  for (const c of candidates) if (c && existsSync(c) && !isDir(c)) return c
  const base = '/opt/pw-browsers'
  if (existsSync(base)) {
    for (const d of readdirSync(base)) {
      const p = join(base, d, 'chrome-linux64', 'chrome')
      if (existsSync(p)) return p
    }
  }
  return undefined // let playwright use its own download, if any
}
function isDir(p) {
  try {
    return readdirSync(p) && true
  } catch {
    return false
  }
}

const tmp = mkdtempSync(join(tmpdir(), 'ddt-ruler-'))
await build({
  entryPoints: [join(root, 'src/ruler/index.ts')],
  bundle: true,
  format: 'iife',
  globalName: 'DDTRuler',
  target: 'es2022',
  outfile: join(tmp, 'ruler.bundle.js'),
  logLevel: 'warning',
})
copyFileSync(join(here, 'index.html'), join(tmp, 'index.html'))
mkdirSync(screens, { recursive: true })

const browser = await chromium.launch({ executablePath: findChrome(), args: ['--no-sandbox'], headless: true })
const context = await browser.newContext({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 1 })
const page = await context.newPage()
const pageErrors = []
page.on('pageerror', (e) => pageErrors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && pageErrors.push(m.text()))

let passed = 0
const failures = []
async function check(name, fn) {
  try {
    await page.goto(pathToFileURL(join(tmp, 'index.html')).href)
    await page.waitForFunction(() => window.__rulers && window.__rulers.length === 2)
    await fn()
    passed++
    console.log(`  ok   ${name}`)
  } catch (e) {
    failures.push(name)
    console.log(`  FAIL ${name}\n       ${String(e.message ?? e).split('\n').join('\n       ')}`)
  }
}

const events = () => page.evaluate(() => window.__events)
const handle = (axis, edge) => page.locator(`.ddt-ruler--${axis} [data-edge="${edge}"]`)
const mount = (opts) => page.evaluate((o) => window.mount(o), opts)
async function center(loc) {
  await loc.scrollIntoViewIfNeeded()
  const b = await loc.boundingBox()
  assert.ok(b, 'handle has a box')
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}
async function dragBy(loc, dx, dy, { steps = 8 } = {}) {
  const c = await center(loc)
  await page.mouse.move(c.x, c.y)
  await page.mouse.down()
  await page.mouse.move(c.x + dx, c.y + dy, { steps })
  return c
}
const approx = (actual, expected, tol, msg) => assert.ok(Math.abs(actual - expected) <= tol, `${msg ?? ''} expected ~${expected}, got ${actual}`)

console.log('ruler browser tests')

await check('renders ticks, numbers, zones and handles at the right place', async () => {
  const n = await page.locator('.ddt-ruler--horizontal .ddt-ruler__tick').count()
  assert.equal(n, 211)
  assert.equal(await page.locator('.ddt-ruler--horizontal .ddt-ruler__tick--label').count(), 22)
  assert.equal(await page.locator('.ddt-ruler--vertical .ddt-ruler__tick').count(), 298)
  const labels = await page.locator('.ddt-ruler--horizontal .ddt-ruler__label').allTextContents()
  assert.deepEqual(labels.slice(0, 4), ['0', '1', '2', '3'])
  const ruler = await page.locator('.ddt-ruler--horizontal').boundingBox()
  approx(ruler.width, 210 * PX_PER_MM, 0.5, 'ruler width = A4 width at 96 dpi')
  const vr = await page.locator('.ddt-ruler--vertical').boundingBox()
  approx(vr.height, 297 * PX_PER_MM, 0.5, 'vertical ruler height')
  // the 10 cm tick sits 100 mm from the ruler's left edge
  const tick = await page.locator('.ddt-ruler--horizontal .ddt-ruler__tick').nth(100).boundingBox()
  approx(tick.x - ruler.x, 100 * PX_PER_MM, 1, '10 cm tick position')
  const c = await center(handle('horizontal', 'left'))
  approx(c.x - ruler.x, 20 * PX_PER_MM, 1, 'left handle at 20 mm')
  const r = await center(handle('horizontal', 'right'))
  approx(r.x - ruler.x, 190 * PX_PER_MM, 1, 'right handle at 190 mm')
  const zone = await page.locator('.ddt-ruler--horizontal .ddt-ruler__zone--start').boundingBox()
  approx(zone.width, 20 * PX_PER_MM, 0.5, 'left shaded zone')
  await page.screenshot({ path: join(screens, 'ruler-initial.png'), clip: { x: 0, y: 0, width: 900, height: 260 } })
})

await check('dragging the left handle by 40 px changes the margin by ~10.6 mm (snapped to 1 mm)', async () => {
  await dragBy(handle('horizontal', 'left'), 40, 0)
  const live = await events()
  assert.ok(live.length > 0 && live.every((e) => e.final === false), 'only non-final events while dragging')
  assert.equal(live.at(-1).margins.left, 31) // 20 + 40/3.7795 = 30.58 -> 31
  assert.equal(live.at(-1).axis, 'horizontal')
  // handle follows the pointer
  const tip = await handle('horizontal', 'left').locator('.ddt-ruler__tip').textContent()
  assert.match(tip, /^31 mm/)
  await page.screenshot({ path: join(screens, 'ruler-dragging.png'), clip: { x: 0, y: 0, width: 900, height: 260 } })
  await page.mouse.up()
  const all = await events()
  assert.equal(all.filter((e) => e.final).length, 1, 'exactly one final event')
  assert.equal(all.at(-1).final, true)
  assert.equal(all.at(-1).margins.left, 31)
  assert.deepEqual(Object.keys(all.at(-1).margins).sort(), ['bottom', 'left', 'right', 'top'])
  assert.equal(await handle('horizontal', 'left').getAttribute('aria-valuenow'), '31')
  const ruler = await page.locator('.ddt-ruler--horizontal').boundingBox()
  const c = await center(handle('horizontal', 'left'))
  approx(c.x - ruler.x, 31 * PX_PER_MM, 1, 'handle moved to 31 mm')
})

await check('dragging left by 40 px shrinks; right handle works in the opposite sense', async () => {
  await dragBy(handle('horizontal', 'right'), 40, 0)
  await page.mouse.up()
  let ev = await events()
  assert.equal(ev.at(-1).margins.right, 9) // 20 - 10.58 = 9.42 -> 9
  await mount()
  await dragBy(handle('horizontal', 'right'), -40, 0)
  await page.mouse.up()
  ev = await events()
  assert.equal(ev.at(-1).margins.right, 31)
})

await check('Alt while dragging snaps to 0.5 mm', async () => {
  await page.keyboard.down('Alt')
  await dragBy(handle('horizontal', 'left'), 40, 0)
  await page.mouse.up()
  await page.keyboard.up('Alt')
  const ev = await events()
  assert.equal(ev.at(-1).margins.left, 30.5)
})

await check('Escape during a drag cancels and restores', async () => {
  await dragBy(handle('horizontal', 'left'), 60, 0)
  assert.equal((await events()).at(-1).margins.left > 20, true)
  await page.keyboard.press('Escape')
  const ev = await events()
  assert.deepEqual(ev.at(-1), { axis: 'horizontal', margins: { top: 20, right: 20, bottom: 20, left: 20 }, final: true })
  assert.equal(ev.filter((e) => e.final).length, 1)
  assert.equal(await handle('horizontal', 'left').getAttribute('aria-valuenow'), '20')
  const before = ev.length
  await page.mouse.move(600, 100, { steps: 3 }) // pointer still "down" physically: nothing may happen
  await page.mouse.up()
  assert.equal((await events()).length, before, 'no events after the cancelled drag ended')
  assert.equal(await page.locator('[data-dragging]').count(), 0, 'no dragging flag left behind')
})

await check('keyboard: arrows 1 mm, shift+arrows 5 mm, Home/End, right handle inverted, aria updates', async () => {
  const left = handle('horizontal', 'left')
  await left.focus()
  await page.keyboard.press('ArrowRight')
  assert.equal(await left.getAttribute('aria-valuenow'), '21')
  await page.keyboard.press('Shift+ArrowRight')
  assert.equal(await left.getAttribute('aria-valuenow'), '26')
  await page.keyboard.press('ArrowLeft')
  assert.equal(await left.getAttribute('aria-valuenow'), '25')
  let ev = await events()
  assert.deepEqual(ev.map((e) => e.final), [true, true, true])
  assert.equal(ev.at(-1).margins.left, 25)
  const right = handle('horizontal', 'right')
  await right.focus()
  await page.keyboard.press('ArrowLeft') // handle moves left => right margin grows
  assert.equal(await right.getAttribute('aria-valuenow'), '21')
  await page.keyboard.press('Shift+ArrowRight')
  assert.equal(await right.getAttribute('aria-valuenow'), '16')
  await left.focus()
  await page.keyboard.press('Home')
  assert.equal(await left.getAttribute('aria-valuenow'), '5')
  await page.keyboard.press('ArrowLeft')
  assert.equal(await left.getAttribute('aria-valuenow'), '5')
  ev = await events()
  const n = ev.length
  await page.keyboard.press('ArrowLeft')
  assert.equal((await events()).length, n, 'no event when nothing changes')
  await page.keyboard.press('End')
  assert.equal(await left.getAttribute('aria-valuenow'), '60')
  // vertical handle
  const top = handle('vertical', 'top')
  await top.focus()
  await page.keyboard.press('ArrowDown')
  assert.equal(await top.getAttribute('aria-valuenow'), '21')
  assert.equal(await top.getAttribute('role'), 'slider')
  await page.screenshot({ path: join(screens, 'ruler-keyboard-focus.png'), clip: { x: 0, y: 0, width: 900, height: 260 } })
})

await check('margins are clamped at 5/60 mm and the handles can never cross', async () => {
  await dragBy(handle('horizontal', 'left'), 900, 0, { steps: 4 })
  await page.mouse.up()
  let ev = await events()
  assert.equal(ev.at(-1).margins.left, 60)
  const l = await center(handle('horizontal', 'left'))
  const r = await center(handle('horizontal', 'right'))
  assert.ok(l.x < r.x - 20 * PX_PER_MM, 'left handle stays at least 20 mm left of the right handle')
  await mount()
  await dragBy(handle('horizontal', 'left'), -500, 0, { steps: 4 })
  await page.mouse.up()
  ev = await events()
  assert.equal(ev.at(-1).margins.left, 5)
  await mount()
  await dragBy(handle('horizontal', 'right'), -900, 0, { steps: 4 })
  await page.mouse.up()
  ev = await events()
  assert.equal(ev.at(-1).margins.right, 60)
  const l2 = await center(handle('horizontal', 'left'))
  const r2 = await center(handle('horizontal', 'right'))
  assert.ok(r2.x - l2.x >= 20 * PX_PER_MM - 1, 'content width >= 20 mm')
})

await check('vertical ruler: drag top/bottom handles on a 20-page document, release outside the ruler and outside the window', async () => {
  const docHeight = await page.evaluate(() => document.documentElement.scrollHeight)
  assert.ok(docHeight > 20 * 1100, `document is ${docHeight}px high (20 pages)`)
  const top = handle('vertical', 'top')
  const c = await dragBy(top, 300, 40) // diagonal, far away from the 24px wide ruler
  let ev = await events()
  assert.ok(ev.length > 0 && ev.every((e) => e.axis === 'vertical' && e.final === false), 'vertical only reacts to vertical movement')
  assert.equal(ev.at(-1).margins.top, 31) // 40 px = 10.58 mm
  // release outside the window entirely
  await page.mouse.move(1200, 900, { steps: 4 })
  await page.mouse.up()
  ev = await events()
  assert.equal(ev.filter((e) => e.final).length, 1)
  const n = ev.length
  await page.mouse.move(c.x, c.y + 200, { steps: 5 })
  await page.mouse.move(c.x + 50, c.y - 50)
  assert.equal((await events()).length, n, 'handle is not stuck: moves after release do nothing')
  assert.equal(await top.evaluate((el) => el.hasPointerCapture(1)), false)
  assert.equal(await page.locator('[data-dragging]').count(), 0)
  // bottom handle moves the other way
  await mount()
  await dragBy(handle('vertical', 'bottom'), 0, -40)
  await page.mouse.up()
  ev = await events()
  assert.equal(ev.at(-1).margins.bottom, 31)
  await page.screenshot({ path: join(screens, 'ruler-vertical.png'), clip: { x: 0, y: 0, width: 320, height: 700 } })
})

await check('scrolling the page during a drag keeps the handle under the pointer', async () => {
  await page.evaluate(() => window.scrollTo(0, 0))
  const top = handle('vertical', 'top')
  const c = await center(top)
  await page.mouse.move(c.x, c.y)
  await page.mouse.down()
  await page.mouse.move(c.x, c.y + 20, { steps: 3 })
  await page.evaluate(() => window.scrollBy(0, 100)) // ruler moves 100 px up under the still pointer
  await page.waitForTimeout(50)
  await page.mouse.move(c.x, c.y + 21)
  await page.mouse.up()
  const ev = await events()
  // pointer is now (20 + 100 + 1) px = 121 px below where the handle was grabbed (relative to the ruler)
  const expected = Math.round(20 + 121 / PX_PER_MM)
  assert.equal(ev.at(-1).margins.top, expected)
})

await check('zoom 200 % halves the mm per pixel; inch unit renders inch labels', async () => {
  await mount({ zoom: 2, unit: 'in' })
  const ruler = await page.locator('.ddt-ruler--horizontal').boundingBox()
  approx(ruler.width, 2 * 210 * PX_PER_MM, 1, 'zoomed width')
  assert.equal(await page.locator('.ddt-ruler--horizontal .ddt-ruler__tick--label').count(), 9)
  await dragBy(handle('horizontal', 'left'), 40, 0)
  await page.mouse.up()
  const ev = await events()
  assert.equal(ev.at(-1).margins.left, 25) // 40 px at 200 % = 5.29 mm
  await page.screenshot({ path: join(screens, 'ruler-inch-zoom2.png'), clip: { x: 0, y: 0, width: 1000, height: 120 } })
})

await check('destroy removes the nodes and listeners', async () => {
  const left = await center(handle('horizontal', 'left'))
  await page.evaluate(() => window.__rulers.forEach((r) => r.destroy()))
  assert.equal(await page.locator('.ddt-ruler').count(), 0)
  assert.equal(await page.locator('style[data-ddt-ruler]').count(), 0)
  await page.mouse.move(left.x, left.y)
  await page.mouse.down()
  await page.mouse.move(left.x + 50, left.y)
  await page.mouse.up()
  assert.equal((await events()).length, 0)
})

await browser.close()
rmSync(tmp, { recursive: true, force: true })

if (pageErrors.length) {
  failures.push('page errors')
  console.log('  FAIL browser console/page errors:\n       ' + pageErrors.join('\n       '))
}
console.log(`\n${passed} passed, ${failures.length} failed`)
console.log(`screenshots: ${screens}`)
if (failures.length) process.exit(1)
