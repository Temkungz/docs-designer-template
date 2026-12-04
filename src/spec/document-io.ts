/**
 * Pure (no DOM, no Tiptap) rules for loading and saving a document.
 *
 *  - `toEditorContent`   : stored JSON -> JSON the editor schema can load
 *                          (anything the editor does not know becomes an opaque "unknown" node)
 *  - `fromEditorContent` : editor JSON -> stored JSON (opaque nodes are restored byte for byte)
 *  - `normalizeDocument` : any input -> a valid `doc@1` document (never throws)
 *  - `validateDocument`  : any input -> list of human readable problems
 */
import { DOCUMENT_VERSION, type DocumentJson, type JsonNode } from './document.js'
import {
  PAGE_LINE_HEIGHT_MAX, PAGE_LINE_HEIGHT_MIN, PAGE_MARGIN_MAX_MM, PAGE_MARGIN_MIN_MM,
  normalizeLayout,
  type PageLayout,
  type PageMarginsMm,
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

/** Keeps only structurally valid nodes (string `type`, array `content`, string `text`, object `attrs`). */
function sanitizeNode(value: unknown, depth: number): JsonNode | null {
  if (!isPlainObject(value) || typeof value.type !== 'string' || value.type === '' || depth > MAX_DEPTH) return null
  const out: JsonNode = { type: value.type }
  for (const key of Object.keys(value)) {
    const v = value[key]
    if (key === 'type' || v === undefined) continue
    if (key === 'content') {
      if (Array.isArray(v)) {
        const children: JsonNode[] = []
        for (const child of v) {
          const clean = sanitizeNode(child, depth + 1)
          if (clean) children.push(clean)
        }
        out.content = children
      }
    } else if (key === 'attrs') {
      if (isPlainObject(v)) out.attrs = cloneJson(v)
    } else if (key === 'marks') {
      if (Array.isArray(v)) {
        const marks: Mark[] = []
        for (const m of v) {
          if (isPlainObject(m) && typeof m.type === 'string' && m.type !== '') {
            const mark: Mark = { type: m.type }
            if (isPlainObject(m.attrs)) mark.attrs = cloneJson(m.attrs)
            marks.push(mark)
          }
        }
        if (marks.length > 0) out.marks = marks
      }
    } else if (key === 'text') {
      if (typeof v === 'string') out.text = v
    } else {
      out[key] = cloneJson(v)
    }
  }
  // ProseMirror refuses empty text nodes (and would throw away the whole document), so drop them here.
  if (out.type === 'text' && (typeof out.text !== 'string' || out.text === '')) return null
  return out
}

function normalizeContent(value: unknown): JsonNode {
  try {
    if (Array.isArray(value)) value = { type: 'doc', content: value }
    const node = sanitizeNode(value, 0)
    if (!node) return emptyContent()
    const doc: JsonNode = node.type === 'doc' ? node : { type: 'doc', content: [node] }
    if (!doc.content || doc.content.length === 0) doc.content = [{ type: 'paragraph' }]
    return doc
  } catch {
    return emptyContent()
  }
}

/**
 * Turns anything into a valid `doc@1` document. Never throws, never mutates `input`.
 *
 *  - null / undefined / numbers / strings / garbage -> empty document with the default layout
 *  - plain editor JSON (`{ type: 'doc', ... }`) is wrapped into a `doc@1` document
 *  - a missing `version` is filled in, `layout` is completed and clamped by `normalizeLayout`
 *  - `content` that is not an object (or has no usable nodes) becomes one empty paragraph
 */
export function normalizeDocument(input: unknown): DocumentJson {
  if (!isPlainObject(input)) {
    return { version: DOCUMENT_VERSION, layout: normalizeLayout(), content: emptyContent() }
  }
  // Plain Tiptap/ProseMirror JSON passed directly (no wrapper around it).
  if (input.type === 'doc' && input.version === undefined && input.layout === undefined) {
    return { version: DOCUMENT_VERSION, layout: normalizeLayout(), content: normalizeContent(input) }
  }
  const layoutInput: Partial<PageLayout> & { marginsMm?: Partial<PageMarginsMm> } = {}
  if (isPlainObject(input.layout)) {
    const l = input.layout
    if (typeof l.size === 'string') layoutInput.size = l.size as PageLayout['size']
    if (isPlainObject(l.marginsMm)) layoutInput.marginsMm = l.marginsMm as unknown as PageMarginsMm // missing sides are filled in by normalizeLayout
    if (l.lineHeight !== undefined) layoutInput.lineHeight = l.lineHeight as number
  }
  return {
    version: DOCUMENT_VERSION,
    layout: normalizeLayout(layoutInput),
    content: normalizeContent(input.content),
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

