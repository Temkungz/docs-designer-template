// core may import from ../spec only. It must never import ruler/, element/ or react/.
export { createDocumentEditor } from './editor.js'
export { warnInvalidData } from './content-io.js'
export type { DocumentEditor, DocumentEditorOptions, SetHeaderFooterOptions, SetLayoutOptions } from './types.js'
export type { HeaderFooterEditing } from './header-footer-edit.js'
export * from './extensions/index.js'
export {
  TABLE_DEFAULT_MAX_DEPTH,
  TABLE_DEFAULT_SIZE,
  TABLE_SIZE_LIMITS,
  canInsertTable,
  insertTable,
  normalizeTableMaxDepth,
  normalizeTableSize,
  tableDepth,
  type ResolvedTableSize,
  type TableSize,
} from './table-insert.js'
