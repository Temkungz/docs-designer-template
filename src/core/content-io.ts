// Bridge to the spec-level document IO (kept in one place so the editor has one import).
import type { Schema } from '@tiptap/pm/model'
import { DEFAULT_LAYOUT, DOCUMENT_VERSION, UNKNOWN_BLOCK_TYPE, fromEditorContent, normalizeDocument, toEditorContent, unreadableReason } from '../spec/index.js'
import type { DocumentJson, InvalidDataReport, JsonNode } from '../spec/index.js'

const MAX_REPORTED = 50

export function emptyDocument(): DocumentJson {
  return {
    version: DOCUMENT_VERSION,
    layout: { ...DEFAULT_LAYOUT, marginsMm: { ...DEFAULT_LAYOUT.marginsMm } },
    content: { type: 'doc', content: [{ type: 'paragraph' }] },
  }
}

const fits = (schema: Schema, json: JsonNode): boolean => {
  try {
    schema.nodeFromJSON(json).check()
    return true
  } catch {
    return false
  }
}

/**
 * A node of a known type in a place the schema does not allow (text outside a paragraph, a list item outside a list) would give an
 * invalid editor document. Such a top-level block is kept as an opaque node instead, so `getValue()` returns it exactly as it came in.
 */
function lockMisplacedBlocks(original: JsonNode, converted: JsonNode, schema: Schema, errors: string[]): JsonNode {
  if (fits(schema, converted)) return converted
  const content = (converted.content ?? []).map((block, i) => {
    if (fits(schema, { type: 'doc', content: [block] })) return block
    errors.push(`content.content[${i}]: does not fit the document structure, kept as a locked block`)
    return { type: UNKNOWN_BLOCK_TYPE, attrs: { raw: original.content?.[i] ?? block } }
  })
  return { type: 'doc', content }
}

export interface LoadedDocument {
  /** The `doc@1` form of the input. */
  document: DocumentJson
  /** The content the editor schema can load without losing anything. */
  content: JsonNode
  /** `null` when the input was used exactly as it came. */
  report: InvalidDataReport | null
}

/** The one way a value gets into the editor, at creation and in `setValue`. Never throws; `null` / `undefined` give an empty page. */
export function loadDocument(input: unknown, schema: Schema): LoadedDocument {
  const unreadable = unreadableReason(input)
  if (unreadable) {
    const document = emptyDocument()
    return { document, content: document.content, report: { code: 'rejected', errors: [unreadable] } }
  }
  const errors: string[] = []
  const document = normalizeDocument(input, (problem) => errors.push(problem))
  const content = lockMisplacedBlocks(document.content, toEditorContent(document.content), schema, errors)
  return { document, content, report: errors.length > 0 ? { code: 'repaired', errors: errors.slice(0, MAX_REPORTED) } : null }
}

/** What happens to a report when the host gives no handler of its own. */
export function warnInvalidData(report: InvalidDataReport, source = 'docs-designer-template'): void {
  console.warn(`${source}: invalid data (${report.code})\n- ${report.errors.join('\n- ')}`)
}

export const contentFromEditor = (content: JsonNode): JsonNode => fromEditorContent(content)
