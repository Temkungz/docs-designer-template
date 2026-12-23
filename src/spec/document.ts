/**
 * The JSON a host application stores (and a backend only has to keep as-is).
 *
 * `content` is a ProseMirror/Tiptap JSON document. `version` is the version of THIS
 * format, separate from the npm package version, so old documents can be migrated.
 */
export const DOCUMENT_VERSION = 'doc@1' as const

/** Minimal structural type for Tiptap/ProseMirror JSON (kept DOM- and Tiptap-free). */
export interface JsonNode {
  type?: string
  attrs?: Record<string, unknown>
  content?: JsonNode[]
  marks?: { type: string; attrs?: Record<string, unknown> }[]
  text?: string
  [extra: string]: unknown
}

export interface DocumentJson {
  version: typeof DOCUMENT_VERSION
  layout: import('./layout.js').PageLayout
  content: JsonNode
  /** The header and footer of the pages (since 0.29.0). Left out when the document has none. */
  headerFooter?: import('./header-footer.js').HeaderFooterJson
  /** Other keys of the wrapper (a title, an id, your own data). Kept as they came since 0.24.0, unless `keepExtraKeys` is false. */
  [extra: string]: unknown
}
