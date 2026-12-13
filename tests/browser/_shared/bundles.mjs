// Bundles for the distribution browser tests (element + React). Kept apart from harness.mjs on purpose.
import { build } from 'esbuild'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { root } from './harness.mjs'

/** The same entry as dist/standalone/docs-designer-template.global.js, but unminified and built on the fly. */
export async function bundleStandalone() {
  const out = mkdtempSync(join(tmpdir(), 'ddt-standalone-'))
  const file = join(out, 'standalone.js')
  await build({
    entryPoints: [join(root, 'src/standalone.ts')],
    bundle: true,
    format: 'iife',
    outfile: file,
    platform: 'browser',
    target: 'es2022',
    logLevel: 'error',
  })
  const code = readFileSync(file, 'utf8')
  rmSync(out, { recursive: true, force: true })
  return code
}

/** Bundles a small app (source string) that may import 'react', 'react-dom/client' and the library's React entry. */
export async function bundleReactApp(appSource) {
  const out = mkdtempSync(join(tmpdir(), 'ddt-react-'))
  const entry = join(out, 'app.jsx')
  const file = join(out, 'app.js')
  writeFileSync(entry, appSource)
  await build({
    entryPoints: [entry],
    bundle: true,
    format: 'iife',
    outfile: file,
    platform: 'browser',
    target: 'es2022',
    jsx: 'automatic',
    nodePaths: [join(root, 'node_modules')],
    alias: { 'docs-designer-template/react': join(root, 'src/react/index.ts') },
    define: { 'process.env.NODE_ENV': '"development"' },
    logLevel: 'error',
  })
  const code = readFileSync(file, 'utf8')
  rmSync(out, { recursive: true, force: true })
  return code
}

export async function openBlankPage(browser, { width = 1100, height = 900 } = {}) {
  const page = await browser.newPage({ viewport: { width, height } })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"><div id="app"></div></body></html>')
  return { page, errors }
}

export function makeChecker() {
  const state = { failures: 0 }
  const check = async (name, fn) => {
    try {
      await fn()
      console.log('ok -', name)
    } catch (e) {
      state.failures++
      console.log('FAIL -', name, '\n    ', e.message)
    }
  }
  return { state, check }
}

/** Bundles a small app (source string) that may import 'vue' and the library's Vue entry. */
export async function bundleVueApp(appSource) {
  const out = mkdtempSync(join(tmpdir(), 'ddt-vue-'))
  const entry = join(out, 'app.js')
  const file = join(out, 'bundle.js')
  writeFileSync(entry, appSource)
  await build({
    entryPoints: [entry],
    bundle: true,
    format: 'iife',
    outfile: file,
    platform: 'browser',
    target: 'es2022',
    nodePaths: [join(root, 'node_modules')],
    alias: { 'docs-designer-template/vue': join(root, 'src/vue/index.ts') },
    define: {
      'process.env.NODE_ENV': '"development"',
      __VUE_OPTIONS_API__: 'true',
      __VUE_PROD_DEVTOOLS__: 'false',
      __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
    },
    logLevel: 'error',
  })
  const code = readFileSync(file, 'utf8')
  rmSync(out, { recursive: true, force: true })
  return code
}
