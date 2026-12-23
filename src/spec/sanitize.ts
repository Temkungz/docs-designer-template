/** Rules shared by the document and by the header and footer sets: plain JSON checks (pure, no DOM). */
import type { JsonNode } from './document.js'
import { tell, type ReportProblem } from './invalid-data.js'

export const MAX_DEPTH = 200

export type Mark = NonNullable<JsonNode['marks']>[number]

export const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Deep clone of JSON-compatible data. `undefined` values are dropped like JSON.stringify does. */
export function cloneJson<T>(value: T): T {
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


/** Keeps only structurally valid nodes (string `type`, array `content`, string `text`, object `attrs`). */
export function sanitizeNode(value: unknown, depth: number, path: string, report?: ReportProblem): JsonNode | null {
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


