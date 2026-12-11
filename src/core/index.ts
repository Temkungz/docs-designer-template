// core may import from ../spec only. It must never import ruler/, element/ or react/.
export { createDocumentEditor } from './editor.js'
export { warnInvalidData } from './content-io.js'
export type { DocumentEditor, DocumentEditorOptions } from './types.js'
export * from './extensions/index.js'
