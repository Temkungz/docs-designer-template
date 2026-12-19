/**
 * Pure (no DOM, no Tiptap) rules for loading and saving a document.
 *
 *  - `toEditorContent`   : stored JSON -> JSON the editor schema can load
 *                          (a node the editor does not know becomes an opaque "unknown" node)
 *  - `fromEditorContent` : editor JSON -> stored JSON (opaque nodes are restored byte for byte)
 *  - `normalizeDocument` : any input -> a valid `doc@1` document (never throws); it can report what it had to change
 *  - `unreadableReason`  : why an input holds no document at all, if so
 *  - `validateDocument`  : any input -> list of human readable problems
 */
import { DOCUMENT_VERSION, type DocumentJson, type JsonNode } from './document.js'
import { invalidDataIssue, tell, type InvalidDataIssue, type ReportProblem } from './invalid-data.js'
import {
  CUSTOM_PAGE_MAX_MM, CUSTOM_PAGE_MIN_MM, MIN_CONTENT_MM, PAGE_LINE_HEIGHT_MAX, PAGE_LINE_HEIGHT_MIN, PAGE_MARGIN_MAX_MM, PAGE_MARGIN_MIN_MM,
  isPageSize,
  normalizeLayout,
  pageSizeMm,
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
export const KNOWN_MARK_TYPES: ReadonlySet<string> = new Set(['bold', 'italic', 'strike', 'code', 'underline', 'textStyle', 'unknownMark'])

export const UNKNOWN_BLOCK_TYPE = 'unknownBlock'
export const UNKNOWN_INLINE_TYPE = 'unknownInline'
/** Holds a mark the editor does not know (`attrs.raw` = the mark's own JSON), so it is saved again as it came. */
export const UNKNOWN_MARK_TYPE = 'unknownMark'

/** Nodes whose children are inline (text-like). Everything else holds blocks. */
const INLINE_CONTAINERS: ReadonlySet<string> = new Set(['paragraph', 'heading'])

/** What the editor that loads a document knows. The default is the schema of `createExtensions()`. */
export interface KnownTypes {
  nodes: ReadonlySet<string>
  marks: ReadonlySet<string>
  /** Nodes whose children are inline. */
  textblocks: ReadonlySet<string>
  /** Marks that may sit on one text more than once (`excludes: ''`). */
  repeatableMarks: ReadonlySet<string>
}

const BUILT_IN: KnownTypes = { nodes: KNOWN_NODE_TYPES, marks: KNOWN_MARK_TYPES, textblocks: INLINE_CONTAINERS, repeatableMarks: new Set() }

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
    // fromEntries defines own properties, so a key called `__proto__` in parsed JSON stays data and does not become the prototype.
    return Object.fromEntries(
      Object.keys(value)
        .filter((key) => value[key] !== undefined)
        .map((key) => [key, cloneJson(value[key])]),
    ) as T
  }
  return value
}

function opaqueNode(original: JsonNode, inline: boolean): JsonNode {
  return {
    type: inline ? UNKNOWN_INLINE_TYPE : UNKNOWN_BLOCK_TYPE,
    attrs: { raw: cloneJson(original) },
  }
}

/**
 * Replaces every node the editor schema does not know by an opaque `unknownBlock` / `unknownInline`
 * node that carries the original JSON in `attrs.raw`. The input is never mutated.
 *
 * `known` is what this editor has, so nodes and marks added by a host's own extensions are loaded as themselves.
 *
 * - An unknown node inside a paragraph/heading becomes `unknownInline`, anywhere else `unknownBlock`.
 * - If an unknown node sits where the schema only allows specific children (a list, a table, a table
 *   row, the first child of a list item) the whole container becomes opaque so the document stays valid.
 * - An unknown mark (a `link` from another system, say) stays on its text as an `unknownMark` that carries the mark's JSON in
 *   `attrs.raw`, so it is saved again unchanged and the text stays editable. When `known.marks` has no `unknownMark` (the editor
 *   option `keepUnknownMarks: false`) the mark is removed instead, the text is kept, and `report` hears about each one.
 */
export function toEditorContent(json: JsonNode, known: KnownTypes = BUILT_IN, report?: ReportProblem): JsonNode {
  const removed: InvalidDataIssue[] = []
  const content = convert(json, false, 0, 'content', known, removed)
  if (!content) return opaqueNode(json, false)
  for (const issue of removed) report?.(issue.message, issue)
  return content
}

/**
 * Returns null when `node` cannot live in its parent (the caller then makes the parent opaque).
 * `removed` collects the marks taken off; an opaque node keeps its JSON as it is, so what was noted inside it is forgotten again.
 */
function convert(node: JsonNode, inInlineContext: boolean, depth: number, path: string, known: KnownTypes, removed: InvalidDataIssue[]): JsonNode | null {
  const noted = removed.length
  const opaque = (): JsonNode => {
    removed.length = noted
    return opaqueNode(node, inInlineContext)
  }
  if (depth > MAX_DEPTH || typeof node.type !== 'string' || !known.nodes.has(node.type)) return opaque()

  const type = node.type
  const out: JsonNode = { ...cloneShallowWithoutChildren(node) }

  if (Array.isArray(node.marks)) {
    // A second mark of the same type is removed too, unless the mark allows it (the editor schema otherwise holds one per type).
    const seen = new Set<string>()
    const marks: Mark[] = []
    for (const m of node.marks) {
      if (!isPlainObject(m) || typeof m.type !== 'string') continue
      // A mark called `unknownMark` in the input is wrapped like any other it does not know, so what comes back is what went in.
      if (!known.marks.has(m.type) || m.type === UNKNOWN_MARK_TYPE) {
        if (known.marks.has(UNKNOWN_MARK_TYPE)) marks.push({ type: UNKNOWN_MARK_TYPE, attrs: { raw: cloneJson(m) } })
        else removed.push(invalidDataIssue('unknown-mark', `${path}.marks`, { mark: m.type }))
        continue
      }
      if (seen.has(m.type) && !known.repeatableMarks.has(m.type)) removed.push(invalidDataIssue('repeated-mark', `${path}.marks`, { mark: m.type }))
      else marks.push(m)
      seen.add(m.type)
    }
    if (marks.length > 0) out.marks = cloneJson(marks)
    else delete out.marks
  }

  if (Array.isArray(node.content)) {
    const childInline = known.textblocks.has(type)
    const allowed = STRICT_CHILDREN[type]
    const children: JsonNode[] = []
    for (const [i, child] of node.content.entries()) {
      const converted = isPlainObject(child) ? convert(child, childInline, depth + 1, `${path}.content[${i}]`, known, removed) : null
      if (!converted) return opaque()
      if (allowed && !allowed.has(converted.type ?? '')) return opaque()
      children.push(converted)
    }
    // A list item must start with a paragraph.
    if (type === 'listItem' && children[0] && children[0].type !== 'paragraph') return opaque()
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
  // An `unknownMark` is the mark it carries, as it came in (one with nothing usable in it is dropped).
  if (Array.isArray(out.marks)) {
    const marks = out.marks.flatMap((m): Mark[] => {
      if (m.type !== UNKNOWN_MARK_TYPE) return [m]
      const raw = m.attrs?.raw
      return isPlainObject(raw) && typeof raw.type === 'string' ? [cloneJson(raw) as Mark] : []
    })
    if (marks.length > 0) out.marks = marks
    else delete out.marks
  }
  // A table that does not repeat its header row is stored as it always was, without the attribute.
  if (node.type === 'table' && isPlainObject(out.attrs) && out.attrs.repeatHeader !== true && 'repeatHeader' in out.attrs) {
    const rest = { ...out.attrs }
    delete rest.repeatHeader
    if (Object.keys(rest).length) out.attrs = rest
    else delete out.attrs
  }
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
function sanitizeNode(value: unknown, depth: number, path: string, report?: ReportProblem): JsonNode | null {
  if (!isPlainObject(value) || typeof value.type !== 'string' || value.type === '') {
    tell(report, 'not-a-node', path)
    return null
  }
  if (depth > MAX_DEPTH) {
    tell(report, 'too-deep', path, { max: MAX_DEPTH })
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
      } else if (v !== null) tell(report, 'not-an-array', `${path}.content`)
    } else if (key === 'attrs') {
      if (isPlainObject(v)) out.attrs = cloneJson(v)
      else if (v !== null) tell(report, 'attrs-not-an-object', `${path}.attrs`)
    } else if (key === 'marks') {
      if (Array.isArray(v)) {
        const marks: Mark[] = []
        for (const m of v) {
          if (isPlainObject(m) && typeof m.type === 'string' && m.type !== '') {
            const mark: Mark = { type: m.type }
            if (isPlainObject(m.attrs)) mark.attrs = cloneJson(m.attrs)
            marks.push(mark)
          } else tell(report, 'mark-without-type', `${path}.marks`)
        }
        if (marks.length > 0) out.marks = marks
      } else if (v !== null) tell(report, 'not-an-array', `${path}.marks`)
    } else if (key === 'text') {
      if (typeof v === 'string') out.text = v
    } else {
      out[key] = cloneJson(v)
    }
  }
  // ProseMirror refuses empty text nodes (and would throw away the whole document), so drop them here.
  if (out.type === 'text' && (typeof out.text !== 'string' || out.text === '')) {
    if (value.text !== '') tell(report, 'text-not-a-string', `${path}.text`)
    return null
  }
  return out
}

function normalizeContent(value: unknown, report?: ReportProblem): JsonNode {
  try {
    if (Array.isArray(value)) value = { type: 'doc', content: value }
    const node = sanitizeNode(value, 0, 'content', report)
    if (!node) return emptyContent()
    const doc: JsonNode = node.type === 'doc' ? node : { type: 'doc', content: [node] }
    if (!doc.content || doc.content.length === 0) doc.content = [{ type: 'paragraph' }]
    return doc
  } catch {
    tell(report, 'content-unreadable', 'content')
    return emptyContent()
  }
}

/** Plain Tiptap/ProseMirror JSON passed directly (no wrapper around it). */
const isBareDoc = (input: Record<string, unknown>): boolean => input.type === 'doc' && input.version === undefined && input.layout === undefined

/** Why nothing at all can be read from `input` (it would only give an empty page), or `null`. `null` / `undefined` mean "empty" on purpose. */
export function unreadableIssue(input: unknown): InvalidDataIssue | null {
  if (input === null || input === undefined) return null
  if (!isPlainObject(input)) return invalidDataIssue(typeof input === 'string' ? 'document-is-a-string' : 'document-not-an-object', 'document')
  const content = isBareDoc(input) ? input : input.content
  if (Array.isArray(content) || (isPlainObject(content) && typeof content.type === 'string' && content.type !== '')) return null
  return invalidDataIssue(content === undefined ? 'content-missing' : 'content-not-a-node', 'content')
}

/** `unreadableIssue` as its English line. */
export function unreadableReason(input: unknown): string | null {
  return unreadableIssue(input)?.message ?? null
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
/** The keys of the wrapper that this library owns; every other key is the host's. */
const WRAPPER_KEYS: ReadonlySet<string> = new Set(['version', 'layout', 'content'])

/**
 * The host's own keys next to `version` / `layout` / `content`, copied (JSON data only). `__proto__` is never copied, whatever the input says.
 */
export function documentExtras(input: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.keys(input)
      .filter((key) => !WRAPPER_KEYS.has(key) && key !== '__proto__' && input[key] !== undefined)
      .map((key) => [key, cloneJson(input[key])]),
  )
}

export interface NormalizeDocumentOptions {
  /** Keep the keys next to `version` / `layout` / `content` (default true). `false` writes only those three, as before 0.24.0. */
  keepExtraKeys?: boolean
}

export function normalizeDocument(input: unknown, report?: ReportProblem, options: NormalizeDocumentOptions = {}): DocumentJson {
  if (!isPlainObject(input)) {
    if (input !== null && input !== undefined) tell(report, 'document-not-an-object', 'document')
    return { version: DOCUMENT_VERSION, layout: normalizeLayout(), content: emptyContent() }
  }
  if (isBareDoc(input)) {
    return { version: DOCUMENT_VERSION, layout: normalizeLayout(), content: normalizeContent(input, report) }
  }
  if (input.version !== undefined && input.version !== DOCUMENT_VERSION) {
    tell(report, 'wrong-version', 'version', { expected: DOCUMENT_VERSION })
  }
  if (input.layout !== undefined && !isPlainObject(input.layout)) tell(report, 'not-an-object', 'layout')
  return {
    ...(options.keepExtraKeys === false ? {} : documentExtras(input)),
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
    if (l.widowControl !== undefined && typeof l.widowControl !== 'boolean') errors.push('layout.widowControl: must be true or false')
    if (!isPageSize(l.size)) errors.push(`layout.size: must be one of ${[...Object.keys(PAGE_SIZES_MM), 'custom'].join(', ')}`)
    if (l.orientation !== undefined && l.orientation !== 'portrait' && l.orientation !== 'landscape') errors.push('layout.orientation: must be "portrait" or "landscape"')
    for (const name of ['widthMm', 'heightMm'] as const) {
      const v = l[name]
      if (l.size !== 'custom') {
        if (v !== undefined) errors.push(`layout.${name}: only used with size "custom"`)
      } else if (!isFiniteNumber(v) || v < CUSTOM_PAGE_MIN_MM || v > CUSTOM_PAGE_MAX_MM) {
        errors.push(`layout.${name}: must be a number from ${CUSTOM_PAGE_MIN_MM} to ${CUSTOM_PAGE_MAX_MM}`)
      }
    }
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
      // The two margins of an axis must leave room for text on this paper.
      if (isPageSize(l.size)) {
        const page = pageSizeMm(l as unknown as PageLayout)
        const m = l.marginsMm as Record<string, unknown>
        for (const [a, b, span] of [['left', 'right', page.width], ['top', 'bottom', page.height]] as const) {
          if (Number(m[a]) + Number(m[b]) > Number(span) - MIN_CONTENT_MM + 1e-9) errors.push(`layout.marginsMm.${a} and ${b}: leave less than ${MIN_CONTENT_MM} mm for text`)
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

