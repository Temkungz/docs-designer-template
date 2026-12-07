import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import importX from 'eslint-plugin-import-x'
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript'

// Layer order (low -> high): spec < core < ruler < toolbar < element < react.
// A layer may only import from layers below it.
const layers = ['spec', 'core', 'ruler', 'toolbar', 'element', 'react']
const boundary = layers.map((layer, i) => ({
  files: [`src/${layer}/**/*.ts`],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: layers.slice(i + 1).map((upper) => ({
          group: [`**/${upper}`, `**/${upper}/**`],
          message: `${layer}/ must not import from ${upper}/ (layer boundary).`,
        })),
      },
    ],
  },
}))

export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**', 'demo/**', 'scripts/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    plugins: { 'import-x': importX },
    rules: { 'import-x/no-cycle': 'error' },
    settings: {
      'import-x/extensions': ['.ts', '.js'],
      'import-x/parsers': { '@typescript-eslint/parser': ['.ts'] },
      'import-x/resolver-next': [createTypeScriptImportResolver({ project: './tsconfig.json' })],
    },
  },
  ...boundary,
  {
    // Browser tests are plain Node scripts that also run code inside the page (window, document, ...).
    files: ['tests/**/*.mjs'],
    languageOptions: {
      globals: Object.fromEntries(
        [
          'window', 'document', 'console', 'process', 'performance', 'NodeFilter', 'getComputedStyle',
          'requestAnimationFrame', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'HTMLElement', 'Event',
          'KeyboardEvent', 'PointerEvent', 'CustomEvent', 'DataTransfer', 'ClipboardEvent', 'Node', 'navigator', 'DDT', 'DocsDesignerTemplate', 'Buffer', 'URL',
        ].map((g) => [g, 'readonly']),
      ),
    },
  },
  {
    // QA specs are exploratory scripts: they run in the browser context a lot, and keep helpers around for debugging.
    files: ['tests/browser/qa/**/*.mjs'],
    rules: {
      '@typescript-eslint/no-unused-vars': 'off',
      'no-empty': 'off',
      'no-irregular-whitespace': 'off',
      'no-misleading-character-class': 'off',
      'no-undef': 'off',
    },
  },
)
