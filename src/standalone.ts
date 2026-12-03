// Entry of the browser bundle `dist/standalone/docs-designer-template.global.js` (IIFE, everything bundled).
// Loading it with a plain <script> registers <docs-designer-template> and exposes `window.DocsDesignerTemplate`.
// This file sits next to src/index.ts, outside the layers, so it is the one place allowed to join element + ruler.
import * as core from './index.js'
import { createRuler } from './ruler/index.js'
import { createToolbar } from './toolbar/index.js'
import { DocsDesignerTemplateElement, defineDocsDesignerTemplate, registerRuler, registerToolbar } from './element/index.js'

registerRuler(createRuler)
registerToolbar(createToolbar)
defineDocsDesignerTemplate()

export const api = { ...core, DocsDesignerTemplateElement, defineDocsDesignerTemplate, registerRuler, registerToolbar }

if (typeof globalThis !== 'undefined') {
  ;(globalThis as { DocsDesignerTemplate?: typeof api }).DocsDesignerTemplate = api
}
