import { Editor } from '@tiptap/core'
import { createExtensions } from '../../src/core/extensions/index.js'
import type { JsonNode } from '../../src/spec/index.js'

/** Creates a real Tiptap editor (needs a DOM: use `// @vitest-environment jsdom` in the test file). */
export function makeEditor(content: JsonNode | string = { type: 'doc', content: [{ type: 'paragraph' }] }): Editor {
  return new Editor({ extensions: createExtensions(), content })
}

export function para(text: string, attrs?: Record<string, unknown>): JsonNode {
  return { type: 'paragraph', ...(attrs ? { attrs } : {}), content: [{ type: 'text', text }] }
}

export function docOf(...content: JsonNode[]): JsonNode {
  return { type: 'doc', content }
}

/** Every paragraph/heading in the editor, in document order. */
export function textBlocks(json: JsonNode): JsonNode[] {
  const out: JsonNode[] = []
  const walk = (n: JsonNode): void => {
    if (n.type === 'paragraph' || n.type === 'heading') out.push(n)
    else n.content?.forEach(walk)
  }
  walk(json)
  return out
}

const DEFAULT_ATTRS: Record<string, unknown> = { colspan: 1, rowspan: 1, start: 1 }

/**
 * Strips what the editor adds on its own (null attributes, schema defaults, paraId) and sorts marks, so a
 * document that went through a real editor can be compared with the JSON that was fed in.
 */
export function canon(node: JsonNode): JsonNode {
  const out: JsonNode = { ...node }
  if (node.attrs) {
    const attrs: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(node.attrs)) {
      if (v === null || k === 'paraId' || DEFAULT_ATTRS[k] === v) continue
      attrs[k] = v
    }
    if (Object.keys(attrs).length > 0) out.attrs = attrs
    else delete out.attrs
  }
  if (node.marks) out.marks = [...node.marks].sort((a, b) => a.type.localeCompare(b.type)).map((m) => (m.attrs ? { ...m, attrs: canon({ attrs: m.attrs }).attrs ?? {} } : m))
  if (node.content) out.content = node.content.map(canon)
  return out
}
