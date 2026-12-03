// Bridge to the spec-level document IO (kept in one place so the editor has one import).
import { DEFAULT_LAYOUT, DOCUMENT_VERSION, fromEditorContent, normalizeDocument, toEditorContent } from '../spec/index.js'
import type { DocumentJson, JsonNode } from '../spec/index.js'

export function emptyDocument(): DocumentJson {
  return {
    version: DOCUMENT_VERSION,
    layout: { ...DEFAULT_LAYOUT, marginsMm: { ...DEFAULT_LAYOUT.marginsMm } },
    content: { type: 'doc', content: [{ type: 'paragraph' }] },
  }
}

/** Accepts anything (null, garbage, bare Tiptap JSON, doc@1) and always returns a valid document. */
export function toDocument(input: unknown): DocumentJson {
  return normalizeDocument(input)
}

export const contentToEditor = (content: JsonNode): JsonNode => toEditorContent(content)
export const contentFromEditor = (content: JsonNode): JsonNode => fromEditorContent(content)
