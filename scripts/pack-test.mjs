// Packs the library, installs the tarball into empty temp projects and checks it the way a real consumer would:
//   - the tarball contains only allowed files, every `exports` target exists
//   - ESM import and CJS require of ".", "./element", "./full", "./react" (React 19, and React 18 for SSR)
//     and "./vue" (the newest Vue 3, and Vue 3.3 for SSR and types)
//   - TypeScript resolves types for all subpaths, and `toolbarOptions` rejects unknown keys (moduleResolution NodeNext, Bundler and Node10)
//   - the standalone <script> bundle loads in headless Chromium and registers <docs-designer-template>
// Never imports from src/. Everything lives in a temp dir that is removed at the end.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = resolve(import.meta.dirname, '..')
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: 'pipe', encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
const step = (msg) => console.log('-', msg)
const assert = (cond, msg) => {
  if (!cond) throw new Error(msg)
}

const out = mkdtempSync(join(tmpdir(), 'ddt-pack-'))
try {
  step('build + npm pack')
  run('npm', ['run', 'build'], root)
  const packed = JSON.parse(run('npm', ['pack', '--json', '--pack-destination', out], root))[0]
  const tgz = join(out, packed.filename)
  const files = packed.files.map((f) => f.path)

  // ---- 1. tarball content ------------------------------------------------------------------------------------
  const allowed = /^(dist\/[\w./-]+\.(js|cjs|d\.ts|d\.cts|map)|package\.json|README\.md|CHANGELOG\.md|LICENSE|THIRD_PARTY_LICENSES\.md|docs\/USAGE\.md|docs\/FEATURES\.md|docs\/FONTS\.md|docs\/THAI-INPUT\.md)$/
  const leaked = files.filter((p) => !allowed.test(p))
  assert(!leaked.length, 'Unexpected files in tarball: ' + leaked.join(', '))
  for (const required of ['dist/index.js', 'dist/index.cjs', 'dist/element.js', 'dist/element.cjs', 'dist/full.js', 'dist/full.cjs', 'dist/react.js', 'dist/react.cjs', 'dist/vue.js', 'dist/vue.cjs', 'dist/standalone/docs-designer-template.global.js', 'README.md', 'CHANGELOG.md', 'LICENSE']) {
    assert(files.includes(required), 'Missing from tarball: ' + required)
  }
  step(`tarball ok (${files.length} files, ${(packed.size / 1024).toFixed(0)} kB packed)`)

  // ---- 2. install into an empty project (React 19) -------------------------------------------------------------
  const app = join(out, 'app')
  mkdirSync(app)
  writeFileSync(join(app, 'package.json'), JSON.stringify({ name: 'consumer', private: true, type: 'module' }))
  run('npm', ['install', tgz, 'typescript@~5.9.3', 'react@19', 'react-dom@19', '@types/react@19', 'vue@3', '--no-audit', '--no-fund'], app)
  const pkgDir = join(app, 'node_modules/docs-designer-template')
  const pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'))

  // every file an `exports` entry points to must exist
  const targets = []
  const collect = (v) => (typeof v === 'string' ? targets.push(v) : v && Object.values(v).forEach(collect))
  collect(pkg.exports)
  for (const t of targets.filter((t) => t !== './package.json')) assert(existsSync(join(pkgDir, t)), `exports target missing: ${t}`)
  assert(['.', './element', './full', './react', './vue', './standalone', './package.json'].every((k) => k in pkg.exports), 'exports must list ., ./element, ./full, ./react, ./vue, ./standalone, ./package.json')
  assert(pkg.unpkg && pkg.jsdelivr, 'unpkg/jsdelivr fields missing')
  step('exports map ok')

  // ---- 2b. a bundler must keep the tag registration ------------------------------------------------------------------
  // `import 'docs-designer-template/element'` has no named import, so a bundler may only keep the code that registers the tag when
  // package.json `sideEffects` covers the shared chunk it lives in (0.2.4 shipped without it: Vite / Rollup / esbuild bundled nothing).
  const { build } = await import(pathToFileURL(join(root, 'node_modules/esbuild/lib/main.js')).href)
  const bundled = async (name, source) => {
    writeFileSync(join(app, `${name}.js`), source)
    const result = await build({ entryPoints: [join(app, `${name}.js`)], bundle: true, write: false, format: 'esm', platform: 'browser', logLevel: 'error' })
    return result.outputFiles[0].text
  }
  assert((await bundled('bare-element', "import 'docs-designer-template/element'\n")).includes('customElements.define'), "a bundle of a bare import of 'docs-designer-template/element' must register the tag (sideEffects)")
  assert((await bundled('bare-full', "import 'docs-designer-template/full'\n")).includes('customElements.define'), "a bundle of a bare import of 'docs-designer-template/full' must register the tag")
  assert(!(await bundled('core-only', "import { createDocumentEditor } from 'docs-designer-template'\nconsole.log(createDocumentEditor)\n")).includes('customElements.define'), 'importing only the core must not pull in the web component')
  step('bundler keeps the tag registration (bare element / full import), core-only import stays free of it')

  // 'use client' must be the very first thing in the React entry (Next.js app router)
  for (const f of ['dist/react.js', 'dist/react.cjs']) assert(readFileSync(join(pkgDir, f), 'utf8').startsWith("'use client'"), `${f} must start with 'use client'`)
  for (const f of ['dist/index.js', 'dist/element.js']) assert(!readFileSync(join(pkgDir, f), 'utf8').startsWith("'use client'"), `${f} must not be a client module`)

  // ---- 3. ESM + CJS at runtime (Node, no DOM = what a server render sees) --------------------------------------------
  writeFileSync(
    join(app, 'esm.mjs'),
    `import { mmToPx, createDocumentEditor } from 'docs-designer-template'
import { DocsDesignerTemplateElement, defineDocsDesignerTemplate, registerRuler } from 'docs-designer-template/element'
import { DocsDesigner } from 'docs-designer-template/react'
import 'docs-designer-template/full'
import { createToolbar, iconSvg, DEFAULT_FONTS } from 'docs-designer-template'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { DocsDesigner as VueDesigner } from 'docs-designer-template/vue'
import { createSSRApp, h } from 'vue'
import { renderToString as renderVue } from 'vue/server-renderer'
const vueHtml = await renderVue(createSSRApp({ render: () => h(VueDesigner, { class: 'ssr-vue', toolbar: true }) }))
if (!vueHtml.includes('class="ssr-vue"')) throw new Error('Vue SSR render: ' + vueHtml)
if (typeof createDocumentEditor !== 'function') throw new Error('createDocumentEditor')
if (typeof DocsDesignerTemplateElement !== 'function' || typeof registerRuler !== 'function') throw new Error('element exports')
if (defineDocsDesignerTemplate() !== undefined) throw new Error('define must be a no-op without a DOM')
if (typeof createToolbar !== 'function' || !iconSvg('bold').startsWith('<svg') || DEFAULT_FONTS.length < 19) throw new Error('toolbar exports')
const html = renderToString(createElement(DocsDesigner, { className: 'ssr' }))
if (!html.includes('class="ssr"')) throw new Error('SSR render: ' + html)
console.log(Math.round(mmToPx(210)))
`,
  )
  writeFileSync(
    join(app, 'cjs.cjs'),
    `const { mmToPx, createDocumentEditor } = require('docs-designer-template')
const { DocsDesignerTemplateElement, defineDocsDesignerTemplate } = require('docs-designer-template/element')
const { DocsDesigner } = require('docs-designer-template/react')
require('docs-designer-template/full')
const { createToolbar } = require('docs-designer-template')
if (typeof createToolbar !== 'function') throw new Error('toolbar export')
const React = require('react')
const { renderToString } = require('react-dom/server')
if (typeof createDocumentEditor !== 'function') throw new Error('createDocumentEditor')
if (typeof DocsDesignerTemplateElement !== 'function') throw new Error('element export')
if (defineDocsDesignerTemplate() !== undefined) throw new Error('define must be a no-op without a DOM')
if (!renderToString(React.createElement(DocsDesigner)).includes('<div')) throw new Error('SSR render')
const { DocsDesigner: VueDesigner } = require('docs-designer-template/vue')
const { createSSRApp, h } = require('vue')
require('vue/server-renderer')
  .renderToString(createSSRApp({ render: () => h(VueDesigner) }))
  .then((html) => {
    if (!html.includes('data-ddt-vue')) throw new Error('Vue SSR render: ' + html)
    console.log(Math.round(mmToPx(210)))
  })
`,
  )
  const esm = run('node', ['esm.mjs'], app).trim()
  const cjs = run('node', ['cjs.cjs'], app).trim()
  assert(esm === '794' && cjs === '794', `Unexpected output esm=${esm} cjs=${cjs}`)
  step('ESM + CJS import of ".", "./element", "./full", "./react", "./vue" ok (React 19 and Vue 3, SSR render ok)')

  // ---- 4. types, three module resolution modes -----------------------------------------------------------------------
  writeFileSync(
    join(app, 'types.ts'),
    `import { mmToPx, PAGE_SIZES_MM, createDocumentEditor, type PageSizeName, type DocumentJson, type DocumentEditor } from 'docs-designer-template'
import { DocsDesignerTemplateElement, defineDocsDesignerTemplate } from 'docs-designer-template/element'
import { DocsDesigner, type DocsDesignerHandle, type DocsDesignerProps } from 'docs-designer-template/react'
import { createElement, createRef } from 'react'
import { DocsDesigner as VueDesigner, type DocsDesignerProps as VueProps } from 'docs-designer-template/vue'
import { h } from 'vue'
import 'docs-designer-template/full'
import { createToolbar, type ToolbarOptions, type FontOption } from 'docs-designer-template'

const opts: Pick<ToolbarOptions, 'items'> = { items: ['bold', 'separator', 'mode'] }
const font: FontOption | undefined = undefined
const mk: typeof createToolbar = createToolbar
const n: number = mmToPx(PAGE_SIZES_MM.A4.width)
const s: PageSizeName = 'A4'
const make: typeof createDocumentEditor = createDocumentEditor
const ctor: typeof DocsDesignerTemplateElement | undefined = defineDocsDesignerTemplate()
const ref = createRef<DocsDesignerHandle>()
const props: DocsDesignerProps = { value: null, editable: true, onChange: (v: DocumentJson) => void v.version }
const node = createElement(DocsDesigner, { ref, ...props })
declare const el: DocsDesignerTemplateElement
const doc: DocumentJson = el.getValue()
const editor: DocumentEditor | null = el.editor
const tag: DocsDesignerTemplateElement = document.createElement('docs-designer-template')
el.addEventListener('change', (e) => void e)
el.toolbarOptions = { items: ['bold'], fontSizes: [12, 14] }
// @ts-expect-error a misspelled key must not compile (toolbarOptions is typed as the toolbar options, 0.2.10)
el.toolbarOptions = { item: ['bold'] }
const vueProps: VueProps = { value: null, editable: true, ruler: true, thaiInputCheck: { paste: false }, onChange: (v: DocumentJson) => void v.version }
// @ts-expect-error a wrong prop type must not compile
const wrongVueProps: VueProps = { editable: 'yes' }
const vueNode = h(VueDesigner, vueProps)
export { opts, font, mk, n, s, make, ctor, node, doc, editor, tag, vueNode, wrongVueProps }
`,
  )
  const modes = {
    NodeNext: { module: 'NodeNext', moduleResolution: 'NodeNext' },
    Bundler: { module: 'ESNext', moduleResolution: 'Bundler' },
    Node10: { module: 'CommonJS', moduleResolution: 'Node10' },
  }
  for (const [name, opts] of Object.entries(modes)) {
    writeFileSync(
      join(app, `tsconfig.${name}.json`),
      JSON.stringify({ compilerOptions: { ...opts, strict: true, noEmit: true, skipLibCheck: false, lib: ['ES2022', 'DOM'], types: [] }, files: ['types.ts'] }),
    )
    run(join(app, 'node_modules/.bin/tsc'), ['-p', `tsconfig.${name}.json`], app)
  }
  step('types compile for all five subpaths (NodeNext, Bundler, Node10)')

  // ---- 5. React 18 (peer range is >=18): server render of the CJS and ESM entries ------------------------------------------
  const app18 = join(out, 'app18')
  mkdirSync(app18)
  writeFileSync(join(app18, 'package.json'), JSON.stringify({ name: 'consumer18', private: true, type: 'module' }))
  run('npm', ['install', tgz, 'react@18', 'react-dom@18', '--no-audit', '--no-fund'], app18)
  writeFileSync(
    join(app18, 'check.mjs'),
    `import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { DocsDesigner } from 'docs-designer-template/react'
import { createRequire } from 'node:module'
const { DocsDesigner: Cjs } = createRequire(import.meta.url)('docs-designer-template/react')
for (const C of [DocsDesigner, Cjs]) if (!renderToString(createElement(C, { className: 'r18' })).includes('class="r18"')) throw new Error('React 18 SSR')
console.log('react18 ok')
`,
  )
  assert(run('node', ['check.mjs'], app18).trim() === 'react18 ok', 'React 18 check failed')
  step('React 18 server render ok')

  // ---- 5b. the oldest Vue of the peer range (>=3.3): server render and types -----------------------------------------------
  const vue33 = join(out, 'vue33')
  mkdirSync(vue33)
  writeFileSync(join(vue33, 'package.json'), JSON.stringify({ name: 'consumer-vue33', private: true, type: 'module' }))
  run('npm', ['install', tgz, 'typescript@~5.9.3', 'vue@~3.3.0', '--no-audit', '--no-fund'], vue33)
  writeFileSync(
    join(vue33, 'check.mjs'),
    `import { createSSRApp, h, version } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { DocsDesigner } from 'docs-designer-template/vue'
if (!version.startsWith('3.3.')) throw new Error('wrong Vue ' + version)
const html = await renderToString(createSSRApp({ render: () => h(DocsDesigner, { class: 'v33' }) }))
if (!html.includes('class="v33"')) throw new Error('Vue 3.3 SSR: ' + html)
console.log('vue33 ok')
`,
  )
  assert(run('node', ['check.mjs'], vue33).trim() === 'vue33 ok', 'Vue 3.3 check failed')
  writeFileSync(
    join(vue33, 'types.ts'),
    `import { DocsDesigner, type DocsDesignerProps } from 'docs-designer-template/vue'
import { h } from 'vue'
const props: DocsDesignerProps = { value: null, editable: true }
// @ts-expect-error a wrong prop type must not compile
const wrong: DocsDesignerProps = { editable: 'yes' }
export const node = h(DocsDesigner, props)
export { wrong }
`,
  )
  writeFileSync(
    join(vue33, 'tsconfig.json'),
    JSON.stringify({ compilerOptions: { module: 'ESNext', moduleResolution: 'Bundler', strict: true, noEmit: true, skipLibCheck: false, lib: ['ES2022', 'DOM'], types: [] }, files: ['types.ts'] }),
  )
  run(join(vue33, 'node_modules/.bin/tsc'), ['-p', 'tsconfig.json'], vue33)
  step('Vue 3.3: server render and types ok')

  // ---- 6. standalone bundle in a real browser ---------------------------------------------------------------------------------
  const standalone = join(pkgDir, 'dist/standalone/docs-designer-template.global.js')
  const { chromium } = await import(pathToFileURL(join(root, 'node_modules/playwright/index.mjs')).href)
  const executablePath = [process.env.DDT_CHROMIUM, '/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium/chrome-linux64/chrome'].filter(Boolean).find((p) => existsSync(p))
  const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] })
  try {
    const page = await browser.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    await page.setContent('<!doctype html><html><body><docs-designer-template id="a" toolbar ruler></docs-designer-template></body></html>')
    await page.addScriptTag({ path: standalone })
    const result = await page.evaluate(() => {
      const el = document.getElementById('a')
      el.value = { version: 'doc@1', layout: { size: 'A4', marginsMm: { top: 20, right: 20, bottom: 20, left: 20 }, lineHeight: 1.3 }, content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'packed' }] }] } }
      return {
        defined: Boolean(customElements.get('docs-designer-template')),
        upgraded: el instanceof customElements.get('docs-designer-template'),
        hasEditor: Boolean(el.querySelector('.ProseMirror')),
        text: el.querySelector('.ProseMirror')?.textContent,
        api: typeof window.DocsDesignerTemplate?.createDocumentEditor,
        pages: el.getPageCount(),
        toolbar: Boolean(el.querySelector('.ddt-toolbar button[aria-label="Bold"]')),
        ruler: Boolean(el.querySelector('.ddt-ruler')),
      }
    })
    assert(result.defined && result.upgraded && result.hasEditor && result.text === 'packed' && result.api === 'function' && result.pages >= 1 && result.toolbar && result.ruler, 'standalone bundle did not work: ' + JSON.stringify(result))
    assert(errors.length === 0, 'console errors from the standalone bundle: ' + errors.join(' | '))
  } finally {
    await browser.close()
  }
  step('standalone bundle loads in headless Chromium and registers <docs-designer-template>')

  console.log('pack test OK:', packed.filename, '| tarball files:', files.length, '| installed:', readdirSync(join(app, 'node_modules')).filter((n) => !n.startsWith('.')).length, 'packages')
} finally {
  rmSync(out, { recursive: true, force: true })
}
