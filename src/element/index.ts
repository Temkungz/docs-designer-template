// element may import core + spec only (the ruler comes in through ruler-hook.ts).
import { defineDocsDesignerTemplate } from './element.js'

export { DocsDesignerTemplateElement, defineDocsDesignerTemplate, DEFAULT_TAG_NAME } from './element.js'
export type { DocsDesignerMode, DocsDesignerEventMap } from './element.js'
export { registerRuler } from './ruler-hook.js'
export type { RulerFactory, RulerHookOptions, RulerHookInstance, RulerTextOptions } from './ruler-hook.js'
export { registerToolbar } from './toolbar-hook.js'
export type { ToolbarFactory, ToolbarHookOptions, ToolbarHookInstance, ElementToolbarOptions } from './toolbar-hook.js'

// Importing this entry registers <docs-designer-template> (a no-op on the server).
defineDocsDesignerTemplate()
