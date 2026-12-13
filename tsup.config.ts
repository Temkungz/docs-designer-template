import { defineConfig } from 'tsup'
import type { Options } from 'tsup'
import { readFile, writeFile } from 'node:fs/promises'

const DIRECTIVE = "'use client';"

// 1) The npm entries: ESM + CJS + types for ".", "./element", "./full", "./react" and "./vue".
// 2) A self-contained browser bundle for plain HTML / PHP / Go templates (no bundler needed).
// `clean` is done by the "build" npm script (rm -rf dist) because the two configs run in parallel.

const common: Options = {
  sourcemap: true,
  clean: false,
  target: 'es2022',
}

const packageEntries: Options = {
  ...common,
  entry: { index: 'src/index.ts', element: 'src/element/index.ts', full: 'src/full.ts', react: 'src/react/index.ts', vue: 'src/vue/index.ts' },
  format: ['esm', 'cjs'],
  dts: true,
  treeshake: true,
  // React components must be client components in the Next.js app router, so dist/react.* starts with the
  // 'use client' directive. It is added after the build because esbuild drops directives it finds in a bundle.
  // Only the react entry gets it: the shared chunks stay plain so the core can still be imported on the server.
  async onSuccess() {
    for (const file of ['dist/react.js', 'dist/react.cjs']) {
      const code = await readFile(file, 'utf8')
      if (!code.startsWith(DIRECTIVE)) await writeFile(file, DIRECTIVE + code)
    }
  },
}

const standalone: Options = {
  ...common,
  entry: { 'docs-designer-template': 'src/standalone.ts' },
  sourcemap: false,
  outDir: 'dist/standalone',
  format: ['iife'],
  platform: 'browser',
  minify: true,
  dts: false,
  // Bundle everything (Tiptap, ProseMirror, ...): a <script> tag has no module resolver.
  noExternal: [/.*/],
  banner: {
    js: '/*! docs-designer-template (MIT). Bundles Tiptap, ProseMirror and other MIT-licensed packages: see THIRD_PARTY_LICENSES.md in the npm package. */',
  },
}

export default defineConfig([packageEntries, standalone])
