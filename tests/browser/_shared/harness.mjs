// Shared helpers for browser tests: bundles src/ with esbuild, launches headless Chromium.
import { build } from 'esbuild'
import { chromium, firefox, webkit } from 'playwright'
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

export const root = resolve(import.meta.dirname, '../../..')

export async function bundleLibrary() {
  const out = mkdtempSync(join(tmpdir(), 'ddt-bundle-'))
  const file = join(out, 'ddt.iife.js')
  await build({
    entryPoints: [join(root, 'src/index.ts')],
    bundle: true,
    format: 'iife',
    globalName: 'DDT',
    outfile: file,
    platform: 'browser',
    target: 'es2022',
    logLevel: 'error',
  })
  const code = readFileSync(file, 'utf8')
  rmSync(out, { recursive: true, force: true })
  return code
}

export function chromiumPath() {
  const candidates = [process.env.DDT_CHROMIUM, '/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium/chrome-linux64/chrome'].filter(Boolean)
  return candidates.find((p) => existsSync(p))
}

/**
 * Which engine the browser specs run in: `DDT_BROWSER=chromium` (default), `firefox` or `webkit` (install them with
 * `npx playwright install firefox webkit`). Chromium stays the reference engine; the others are a smoke run.
 */
export const browserName = process.env.DDT_BROWSER || 'chromium'

/**
 * The specs write the Windows / Linux shortcuts (Control+z, Control+End, Control+ArrowLeft ...). On macOS the same actions are Meta+z,
 * Meta+ArrowDown, Alt+ArrowLeft ..., and a browser driven by Playwright does not translate them, so `platformKey` does it for the keys
 * the specs use. It returns the key unchanged on every other system.
 */
export function platformKey(key, platform = process.platform) {
  if (platform !== 'darwin') return key
  return key
    .replace('Control+Shift+Home', 'Meta+Shift+ArrowUp')
    .replace('Control+Shift+End', 'Meta+Shift+ArrowDown')
    .replace('Control+Home', 'Meta+ArrowUp')
    .replace('Control+End', 'Meta+ArrowDown')
    .replace('Shift+Control+ArrowLeft', 'Shift+Alt+ArrowLeft')
    .replace('Shift+Control+ArrowRight', 'Shift+Alt+ArrowRight')
    .replace('Control+ArrowLeft', 'Alt+ArrowLeft')
    .replace('Control+ArrowRight', 'Alt+ArrowRight')
    .replace('Control+Backspace', 'Alt+Backspace')
    .replace('Control+Delete', 'Alt+Delete')
    .replace('Control+A', 'Meta+a')
    .replace('Control+', 'Meta+')
}

function translateKeys(page) {
  const press = page.keyboard.press.bind(page.keyboard)
  page.keyboard.press = (key, options) => press(platformKey(key), options)
}

/**
 * Playwright's WebKit says "Macintosh" in its user agent on Linux and Windows too. Tiptap reads that (with touch support) as an iPad and
 * binds Ctrl+A to "start of line" instead of select all. No real browser on those systems says that, so the pages get the system's own.
 */
function ownSystemUserAgent(browser, system) {
  const userAgent = `Mozilla/5.0 (${system}) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15`
  for (const method of ['newPage', 'newContext']) {
    const create = browser[method].bind(browser)
    browser[method] = (options) => create({ userAgent, ...options })
  }
  return browser
}

function patchBrowser(browser) {
  if (process.platform !== 'darwin') {
    if (browserName !== 'webkit') return browser
    return ownSystemUserAgent(browser, process.platform === 'win32' ? 'Windows NT 10.0; Win64; x64' : 'X11; Linux x86_64')
  }
  const newPage = browser.newPage.bind(browser)
  browser.newPage = async (options) => {
    const page = await newPage(options)
    translateKeys(page)
    return page
  }
  const newContext = browser.newContext.bind(browser)
  browser.newContext = async (options) => {
    const context = await newContext(options)
    context.on('page', translateKeys)
    return context
  }
  return browser
}

export async function launch() {
  if (browserName === 'firefox') return patchBrowser(await firefox.launch())
  if (browserName === 'webkit') return patchBrowser(await webkit.launch())
  if (browserName !== 'chromium') throw new Error(`Unknown DDT_BROWSER "${browserName}" (use chromium, firefox or webkit)`)
  const executablePath = chromiumPath()
  return patchBrowser(await chromium.launch({ executablePath, args: ['--no-sandbox'] }))
}

export async function newPage(browser, { width = 1100, height = 900, deviceScaleFactor } = {}) {
  const code = await bundleLibrary()
  const page = await browser.newPage({ viewport: { width, height }, ...(deviceScaleFactor ? { deviceScaleFactor } : {}) })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"><div id="app"></div></body></html>')
  await page.addScriptTag({ content: code })
  return { page, errors }
}

/** Tiptap's focus() moves the DOM focus in a later frame; keys typed before that are lost. */
export const waitForFocus = (page) =>
  page.waitForFunction(() => {
    let el = document.activeElement
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement
    return !!el?.closest('.ProseMirror')
  })

export function thaiParagraph(i, words = 60) {
  const base = '\u0e2a\u0e31\u0e0d\u0e0d\u0e32\u0e09\u0e1a\u0e31\u0e1a\u0e19\u0e35\u0e49\u0e17\u0e33\u0e02\u0e36\u0e49\u0e19\u0e23\u0e30\u0e2b\u0e27\u0e48\u0e32\u0e07\u0e04\u0e39\u0e48\u0e2a\u0e31\u0e0d\u0e0d\u0e32\u0e17\u0e31\u0e49\u0e07\u0e2a\u0e2d\u0e07\u0e1d\u0e48\u0e32\u0e22\u0e40\u0e1e\u0e37\u0e48\u0e2d\u0e01\u0e33\u0e2b\u0e19\u0e14\u0e2a\u0e34\u0e17\u0e18\u0e34\u0e41\u0e25\u0e30\u0e2b\u0e19\u0e49\u0e32\u0e17\u0e35\u0e48\u0e15\u0e32\u0e21\u0e17\u0e35\u0e48\u0e15\u0e01\u0e25\u0e07\u0e01\u0e31\u0e19\u0e44\u0e27\u0e49\u0e43\u0e19\u0e02\u0e49\u0e2d\u0e01\u0e33\u0e2b\u0e19\u0e14\u0e41\u0e25\u0e30\u0e40\u0e07\u0e37\u0e48\u0e2d\u0e19\u0e44\u0e02\u0e14\u0e31\u0e07\u0e15\u0e48\u0e2d\u0e44\u0e1b\u0e19\u0e35\u0e49 '
  let s = `\u0e02\u0e49\u0e2d ${i + 1} `
  for (let w = 0; w < words / 10; w++) s += base.replace('\u0e17\u0e31\u0e49\u0e07\u0e2a\u0e2d\u0e07', `\u0e17\u0e31\u0e49\u0e07\u0e2a\u0e2d\u0e07[${i}.${w}]`)
  return s
}

export function makeDoc(paragraphs, extra = {}) {
  return {
    version: 'doc@1',
    layout: { size: 'A4', marginsMm: { top: 20, right: 20, bottom: 20, left: 20 }, lineHeight: 1.3, ...extra },
    content: {
      type: 'doc',
      content: paragraphs.map((t) => (typeof t === 'string' ? { type: 'paragraph', content: [{ type: 'text', text: t }] } : t)),
    },
  }
}

/** Runs INSIDE the page: checks every page break lands on a page top and no text overflows a page's bottom margin. */
export const pageInvariant = () => {
    const ed = window.ed
    const pm = document.querySelector('.ProseMirror')
    const px = (mm) => (mm * 96) / 25.4
    // The sheet height of the layout in use (A4 when the page has no library global).
    const sheetMm = window.DDT?.pageSizeMm?.(ed.getLayout()).height ?? 297
    const pitch = px(sheetMm) + 38
    const originTop = pm.getBoundingClientRect().top + px(ed.getLayout().marginsMm.top)
    const sp = [...pm.querySelectorAll('.ddt-pagebreak')]
    const bad = sp
      .map((s, i) => ({ i, d: s.getBoundingClientRect().bottom - originTop - (i + 1) * pitch }))
      .filter((x) => Math.abs(x.d) > 1.5)
    // nothing may overflow into the page bottom margin: every visible text line bottom must be within its page content area
    const contentH = px(sheetMm - ed.getLayout().marginsMm.top - ed.getLayout().marginsMm.bottom)
    let overflow = 0
    const walker = document.createTreeWalker(pm, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.parentElement?.closest('.ddt-pagebreak')) continue
      // Some Thai fonts draw a text box taller than the line box; it sticks out evenly above and below the line.
      const lineH = ed.getLayout().lineHeight * parseFloat(getComputedStyle(n.parentElement).fontSize)
      const range = document.createRange()
      range.selectNodeContents(n)
      for (const r of range.getClientRects()) {
        if (r.height === 0) continue
        const y = r.bottom - originTop - Math.max(0, (r.height - lineH) / 2) // bottom of the line, not of the glyph box
        const p = Math.floor(((r.top + r.bottom) / 2 - originTop) / pitch) // the page that holds the middle of the text
        if (y > p * pitch + contentH + 2) overflow++
      }
    }
    return { pages: ed.getPageCount(), spacers: sp.length, bad, overflow }
  }
