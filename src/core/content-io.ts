// Bridge to the spec-level document IO (kept in one place so the editor has one import).
import type { Schema } from '@tiptap/pm/model'
import { DEFAULT_LAYOUT, DOCUMENT_VERSION, UNKNOWN_BLOCK_TYPE, fromEditorContent, normalizeDocument, toEditorContent } from '../spec/index.js'
import { unreadableIssue } from '../spec/document-io.js'
import { invalidDataIssue, invalidDataReport } from '../spec/invalid-data.js'
import type { DocumentJson, InvalidDataIssue, InvalidDataReport, JsonNode, KnownTypes } from '../spec/index.js'

const MAX_REPORTED = 50

export function emptyDocument(): DocumentJson {
  return {
    version: DOCUMENT_VERSION,
    layout: { ...DEFAULT_LAYOUT, marginsMm: { ...DEFAULT_LAYOUT.marginsMm } },
    content: { type: 'doc', content: [{ type: 'paragraph' }] },
  }
}

/** What this editor has, the host's own extensions included. */
export function knownTypes(schema: Schema): KnownTypes {
  const nodes = Object.values(schema.nodes)
  const marks = Object.values(schema.marks)
  return {
    nodes: new Set(nodes.map((node) => node.name)),
    marks: new Set(marks.map((mark) => mark.name)),
    textblocks: new Set(nodes.filter((node) => node.inlineContent).map((node) => node.name)),
    repeatableMarks: new Set(marks.filter((mark) => !mark.excludes(mark)).map((mark) => mark.name)),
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
function lockMisplacedBlocks(original: JsonNode, converted: JsonNode, schema: Schema, issues: InvalidDataIssue[]): JsonNode {
  if (fits(schema, converted)) return converted
  const content = (converted.content ?? []).map((block, i) => {
    if (fits(schema, { type: 'doc', content: [block] })) return block
    const path = `content.content[${i}]`
    // The locked block keeps its JSON, so no mark was removed from it after all.
    for (let at = issues.length - 1; at >= 0; at--) {
      const issue = issues[at] as InvalidDataIssue
      if (issue.path.startsWith(`${path}.`) && (issue.code === 'unknown-mark' || issue.code === 'repeated-mark')) issues.splice(at, 1)
    }
    issues.push(invalidDataIssue('misplaced-block', path))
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
export function loadDocument(input: unknown, schema: Schema, options: { keepExtraKeys?: boolean; headerFooter?: boolean } = {}): LoadedDocument {
  const unreadable = unreadableIssue(input)
  if (unreadable) {
    const document = emptyDocument()
    return { document, content: document.content, report: invalidDataReport('rejected', [unreadable]) }
  }
  const issues: InvalidDataIssue[] = []
  const collect = (_message: string, issue: InvalidDataIssue): void => void issues.push(issue)
  const document = normalizeDocument(input, collect, options)
  const content = lockMisplacedBlocks(document.content, toEditorContent(document.content, knownTypes(schema), collect), schema, issues)
  return { document, content, report: issues.length > 0 ? invalidDataReport('repaired', issues.slice(0, MAX_REPORTED)) : null }
}

/** What happens to a report when the host gives no handler of its own. */
export function warnInvalidData(report: InvalidDataReport, source = 'docs-designer-template'): void {
  console.warn(`${source}: invalid data (${report.code})\n- ${report.errors.join('\n- ')}`)
}

export const contentFromEditor = (content: JsonNode): JsonNode => fromEditorContent(content)
