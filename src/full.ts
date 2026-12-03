// "Batteries included" entry for bundler users: `import 'docs-designer-template/full'` registers the ruler and the toolbar
// and defines <docs-designer-template>, so the `ruler` and `toolbar` attributes work. Like standalone.ts it sits outside the
// layers, so it is allowed to join element + ruler + toolbar.
import { createRuler } from './ruler/index.js'
import { createToolbar } from './toolbar/index.js'
import { registerRuler, registerToolbar, defineDocsDesignerTemplate } from './element/index.js'

registerRuler(createRuler)
registerToolbar(createToolbar)
defineDocsDesignerTemplate()

export { DocsDesignerTemplateElement, defineDocsDesignerTemplate, DEFAULT_TAG_NAME } from './element/index.js'
