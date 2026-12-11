/**
 * Pure (no DOM, no Tiptap) rules for loading and saving a document.
 *
 *  - `toEditorContent`   : stored JSON -> JSON the editor schema can load
 *                          (anything the editor does not know becomes an opaque "unknown" node)
 *  - `fromEditorContent` : editor JSON -> stored JSON (opaque nodes are restored byte for byte)
 *  - `normalizeDocument` : any input -> a valid `doc@1` document (never throws); it can report what it had to change
 *  - `unreadableReason`  : why an input holds no document at all, if so
 *  - `validateDocument`  : any input -> list of human readable problems
 */
import { DOCUMENT_VERSION, type DocumentJson, type JsonNode } from './document.js'
import {
  PAGE_LINE_HEIGHT_MAX, PAGE_LINE_HEIGHT_MIN, PAGE_MARGIN_MAX_MM, PAGE_MARGIN_MIN_MM,
  normalizeLayout,
  type PageLayout,
} from './layout.js'
import { PAGE_SIZES_MM } from './units.js'

/** Node type names of the editor schema built by `createExtensions()` (a unit test keeps this in sync). */
export const KNOWN_NODE_TYPES: ReadonlySet<string> = new Set([
  'doc',
  'text',
  'paragraph',
  'heading',
  'blockquote',
  'bulletList',
  'orderedList',
  'listItem',
  'horizontalRule',
  'hardBreak',
  'table',
  'tableRow',
  'tableCell',
  'tableHeader',
  'tabStop',
  'unknownBlock',
  'unknownInline',
])

/** Mark type names of the editor schema built by `createExtensions()`. */
export const KNOWN_MARK_TYPES: ReadonlySet<string> = new Set(['bold', 'italic', 'strike', 'code', 'underline', 'textStyle'])

export const UNKNOWN_BLOCK_TYPE = 'unknownBlock'
export const UNKNOWN_INLINE_TYPE = 'unknownInline'

/** Nodes whose children are inline (text-like). Everything else holds blocks. */
const INLINE_CONTAINERS: ReadonlySet<string> = new Set(['paragraph', 'heading'])

/** Containers that only accept specific child types (the schema would reject anything else). */
const STRICT_CHILDREN: Readonly<Record<string, ReadonlySet<string>>> = {
  bulletList: new Set(['listItem']),
  orderedList: new Set(['listItem']),
  table: new Set(['tableRow']),
  tableRow: new Set(['tableCell', 'tableHeader']),
}

const MAX_DEPTH = 200
const MAX_REPORTED_ERRORS = 50

type Mark = NonNullable<JsonNode['marks']>[number]

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Deep clone of JSON-compatible data. `undefined` values are dropped like JSON.stringify does. */
function cloneJson<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => cloneJson(item)) as T
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value)) {
      const v = value[key]
      if (v !== undefined) out[key] = cloneJson(v)
    }
    return out as T
  }
  return value
}

function opaqueNode(original: JsonNode, inline: boolean): JsonNode {
  return {
    type: inline ? UNKNOWN_INLINE_TYPE : UNKNOWN_BLOCK_TYPE,
    attrs: { raw: cloneJson(original) },
  }
}

function isUnknownType(type: unknown): boolean {
  return typeof type !== 'string' || !KNOWN_NODE_TYPES.has(type)
}

/**
 * Replaces everything the editor schema does not know by an opaque `unknownBlock` / `unknownInline`
 * node that carries the original JSON in `attrs.raw`. The input is never mutated.
 *
 * - An unknown node inside a paragraph/heading becomes `unknownInline`, anywhere else `unknownBlock`.
 * - If an unknown node sits where the schema only allows specific children (a list, a table, a table
 *   row, the first child of a list item) the whole container becomes opaque so the document stays valid.
 * - Unknown marks are dropped and the text is kept (marks cannot be carried by an opaque node
 *   without making the text uneditable).
 */
export function toEditorContent(json: JsonNode): JsonNode {
  return convert(json, false, 0) ?? opaqueNode(json, false)
}

/** Returns null when `node` cannot live in its parent (the caller then makes the parent opaque). */
function convert(node: JsonNode, inInlineContext: boolean, depth: number): JsonNode | null {
  if (depth > MAX_DEPTH || isUnknownType(node.type)) return opaqueNode(node, inInlineContext)

  const type = node.type as string
  const out: JsonNode = { ...cloneShallowWithoutChildren(node) }

  if (type === 'text' && Array.isArray(node.marks)) {
    // Unknown marks are dropped; a second mark of the same type is dropped too (the editor schema allows one per type).
    const seen = new Set<string>()
    const marks = node.marks.filter((m) => {
      if (!isPlainObject(m) || typeof m.type !== 'string' || !KNOWN_MARK_TYPES.has(m.type) || seen.has(m.type)) return false
      seen.add(m.type)
      return true
    })
    if (marks.length > 0) out.marks = cloneJson(marks)
    else delete out.marks
  }

  if (Array.isArray(node.content)) {
    const childInline = INLINE_CONTAINERS.has(type)
    const allowed = STRICT_CHILDREN[type]
    const children: JsonNode[] = []
    for (const child of node.content) {
      const converted = isPlainObject(child) ? convert(child, childInline, depth + 1) : null
      if (!converted) return opaqueNode(node, inInlineContext)
      if (allowed && !allowed.has(converted.type ?? '')) return opaqueNode(node, inInlineContext)
      children.push(converted)
    }
    // A list item must start with a paragraph.
    if (type === 'listItem' && children[0] && children[0].type !== 'paragraph') return opaqueNode(node, inInlineContext)
    out.content = children
  }
  return out
}

function cloneShallowWithoutChildren(node: JsonNode): JsonNode {
  const out: JsonNode = {}
  for (const key of Object.keys(node)) {
    if (key === 'content') continue
    const v = node[key]
    if (v !== undefined) out[key] = cloneJson(v)
  }
  return out
}

/** Reverse of `toEditorContent`: opaque nodes are replaced by the exact JSON they carry. */
export function fromEditorContent(json: JsonNode): JsonNode {
  return restore(json, 0) ?? { type: 'doc', content: [{ type: 'paragraph' }] }
}

function restore(node: JsonNode, depth: number): JsonNode | null {
  if (node.type === UNKNOWN_BLOCK_TYPE || node.type === UNKNOWN_INLINE_TYPE) {
    const raw = node.attrs?.raw
    return isPlainObject(raw) ? (cloneJson(raw) as JsonNode) : null
  }
  if (depth > MAX_DEPTH) return cloneJson(node)
  const out = cloneShallowWithoutChildren(node)
  if (Array.isArray(node.content)) {
    const children: JsonNode[] = []
    for (const child of node.content) {
      const restored = isPlainObject(child) ? restore(child, depth + 1) : null
      if (restored) children.push(restored)
    }
    out.content = children
  }
  return out
}

// ---------------------------------------------------------------------------------------------
// normalize / validate
// ---------------------------------------------------------------------------------------------

function emptyContent(): JsonNode {
  return { type: 'doc', content: [{ type: 'paragraph' }] }
}

/** What a load tells about the data it was given. */
export interface InvalidDataReport {
  /**
   * `rejected`: nothing could be read, the document was not replaced. `repaired`: it was used, with the parts listed in `errors`
   * changed, left out or locked. `invalid-json`: an attribute did not hold JSON and was ignored.
   */
  code: 'rejected' | 'repaired' | 'invalid-json'
  /** One line per problem: where, what is wrong and what was done. */
  errors: string[]
}

type Report = (problem: string) => void

/** Keeps only structurally valid nodes (string `type`, array `content`, string `text`, object `attrs`). */
function sanitizeNode(value: unknown, depth: number, path: string, report?: Report): JsonNode | null {
  if (!isPlainObject(value) || typeof value.type !== 'string' || value.type === '') {
    report?.(`${path}: not a node (it needs a "type"), left out`)
    return null
  }
  if (depth > MAX_DEPTH) {
    report?.(`${path}: nested deeper than ${MAX_DEPTH} levels, left out`)
    return null
  }
  const out: JsonNode = { type: value.type }
  for (const key of Object.keys(value)) {
    const v = value[key]
    if (key === 'type' || v === undefined) continue
    if (key === 'content') {
      if (Array.isArray(v)) {
        const children: JsonNode[] = []
        v.forEach((child, i) => {
          const clean = sanitizeNode(child, depth + 1, `${path}.content[${i}]`, report)
          if (clean) children.push(clean)
        })
        out.content = children
      } else if (v !== null) report?.(`${path}.content: must be an array, left out`)
    } else if (key === 'attrs') {
      if (isPlainObject(v)) out.attrs = cloneJson(v)
      else if (v !== null) report?.(`${path}.attrs: must be an object, left out`)
    } else if (key === 'marks') {
      if (Array.isArray(v)) {
        const marks: Mark[] = []
        for (const m of v) {
          if (isPlainObject(m) && typeof m.type === 'string' && m.type !== '') {
            const mark: Mark = { type: m.type }
            if (isPlainObject(m.attrs)) mark.attrs = cloneJson(m.attrs)
            marks.push(mark)
          } else report?.(`${path}.marks: a mark without a "type", left out`)
        }
        if (marks.length > 0) out.marks = marks
      } else if (v !== null) report?.(`${path}.marks: must be an array, left out`)
    } else if (key === 'text') {
      if (typeof v === 'string') out.text = v
    } else {
      out[key] = cloneJson(v)
    }
  }
  // ProseMirror refuses empty text nodes (and would throw away the whole document), so drop them here.
  if (out.type === 'text' && (typeof out.text !== 'string' || out.text === '')) {
    if (value.text !== '') report?.(`${path}.text: a text node needs a string, left out`)
    return null
  }
  return out
}

function normalizeContent(value: unknown, report?: Report): JsonNode {
  try {
    if (Array.isArray(value)) value = { type: 'doc', content: value }
    const node = sanitizeNode(value, 0, 'content', report)
    if (!node) return emptyContent()
    const doc: JsonNode = node.type === 'doc' ? node : { type: 'doc', content: [node] }
    if (!doc.content || doc.content.length === 0) doc.content = [{ type: 'paragraph' }]
    return doc
  } catch {
    report?.('content: could not be read, an empty page is used')
    return emptyContent()
  }
}

/** Plain Tiptap/ProseMirror JSON passed directly (no wrapper around it). */
const isBareDoc = (input: Record<string, unknown>): boolean => input.type === 'doc' && input.version === undefined && input.layout === undefined

/** Why nothing at all can be read from `input` (it would only give an empty page), or `null`. `null` / `undefined` mean "empty" on purpose. */
export function unreadableReason(input: unknown): string | null {
  if (input === null || input === undefined) return null
  if (!isPlainObject(input)) return `document: must be an object${typeof input === 'string' ? ' (parse a JSON string first)' : ''}`
  const content = isBareDoc(input) ? input : input.content
  if (Array.isArray(content) || (isPlainObject(content) && typeof content.type === 'string' && content.type !== '')) return null
  return content === undefined ? 'content: is missing' : 'content: must be a document node (it needs a "type")'
}

/**
 * Turns anything into a valid `doc@1` document. Never throws, never mutates `input`.
 *
 *  - null / undefined / numbers / strings / garbage -> empty document with the default layout
 *  - plain editor JSON (`{ type: 'doc', ... }`) is wrapped into a `doc@1` document
 *  - a missing `version` is filled in, `layout` is completed and clamped by `normalizeLayout`
 *  - `content` that is not an object (or has no usable nodes) becomes one empty paragraph
 *
 * `report` hears about everything that was given but could not be kept as it is.
 */
export function normalizeDocument(input: unknown, report?: Report): DocumentJson {
  if (!isPlainObject(input)) {
    if (input !== null && input !== undefined) report?.('document: must be an object')
    return { version: DOCUMENT_VERSION, layout: normalizeLayout(), content: emptyContent() }
  }
  if (isBareDoc(input)) {
    return { version: DOCUMENT_VERSION, layout: normalizeLayout(), content: normalizeContent(input, report) }
  }
  if (input.version !== undefined && input.version !== DOCUMENT_VERSION) {
    report?.(`version: expected "${DOCUMENT_VERSION}", read as that`)
  }
  if (input.layout !== undefined && !isPlainObject(input.layout)) report?.('layout: must be an object, ignored')
  return {
    version: DOCUMENT_VERSION,
    layout: normalizeLayout(isPlainObject(input.layout) ? (input.layout as Partial<PageLayout>) : {}, report),
    content: normalizeContent(input.content, report),
  }
}

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

function validateNode(value: unknown, path: string, depth: number, errors: string[]): void {
  if (errors.length >= MAX_REPORTED_ERRORS) return
  if (!isPlainObject(value)) {
    errors.push(`${path}: must be an object`)
    return
  }
  if (depth > MAX_DEPTH) {
    errors.push(`${path}: nested deeper than ${MAX_DEPTH} levels`)
    return
  }
  if (typeof value.type !== 'string' || value.type === '') errors.push(`${path}.type: must be a non-empty string`)
  if (value.type === 'text' && typeof value.text !== 'string') errors.push(`${path}.text: a text node needs a string`)
  if (value.text !== undefined && typeof value.text !== 'string') errors.push(`${path}.text: must be a string`)
  if (value.attrs !== undefined && !isPlainObject(value.attrs)) errors.push(`${path}.attrs: must be an object`)
  if (value.marks !== undefined) {
    if (!Array.isArray(value.marks)) errors.push(`${path}.marks: must be an array`)
    else
      value.marks.forEach((m, i) => {
        if (!isPlainObject(m) || typeof m.type !== 'string' || m.type === '') errors.push(`${path}.marks[${i}].type: must be a non-empty string`)
      })
  }
  if (value.content !== undefined) {
    if (!Array.isArray(value.content)) errors.push(`${path}.content: must be an array`)
    else value.content.forEach((child, i) => validateNode(child, `${path}.content[${i}]`, depth + 1, errors))
  }
}

/** Reports every structural problem it finds. Unknown node/mark types are allowed (they are passed through). */
export function validateDocument(input: unknown): { ok: boolean; errors: string[] } {
  const errors: string[] = []
  if (!isPlainObject(input)) return { ok: false, errors: ['document: must be an object'] }

  if (input.version !== DOCUMENT_VERSION) errors.push(`version: expected "${DOCUMENT_VERSION}"`)

  if (input.layout === undefined) {
    errors.push('layout: is required')
  } else if (!isPlainObject(input.layout)) {
    errors.push('layout: must be an object')
  } else {
    const l = input.layout
    if (typeof l.size !== 'string' || !Object.hasOwn(PAGE_SIZES_MM, l.size)) errors.push(`layout.size: must be one of ${Object.keys(PAGE_SIZES_MM).join(', ')}`)
    if (!isFiniteNumber(l.lineHeight) || l.lineHeight < PAGE_LINE_HEIGHT_MIN || l.lineHeight > PAGE_LINE_HEIGHT_MAX) {
      errors.push(`layout.lineHeight: must be a number from ${PAGE_LINE_HEIGHT_MIN} to ${PAGE_LINE_HEIGHT_MAX}`)
    }
    if (!isPlainObject(l.marginsMm)) {
      errors.push('layout.marginsMm: must be an object')
    } else {
      for (const side of ['top', 'right', 'bottom', 'left'] as const) {
        const v = l.marginsMm[side]
        if (!isFiniteNumber(v) || v < PAGE_MARGIN_MIN_MM || v > PAGE_MARGIN_MAX_MM) {
          errors.push(`layout.marginsMm.${side}: must be a number from ${PAGE_MARGIN_MIN_MM} to ${PAGE_MARGIN_MAX_MM}`)
        }
      }
    }
  }

  if (input.content === undefined) {
    errors.push('content: is required')
  } else if (!isPlainObject(input.content)) {
    errors.push('content: must be an object')
  } else {
    if (input.content.type !== 'doc') errors.push('content.type: must be "doc"')
    if (!Array.isArray(input.content.content) || input.content.content.length === 0) {
      errors.push('content.content: must be a non-empty array')
    }
    validateNode(input.content, 'content', 0, errors)
  }

  return { ok: errors.length === 0, errors: errors.slice(0, MAX_REPORTED_ERRORS) }
}

