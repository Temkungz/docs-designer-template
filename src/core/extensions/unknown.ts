import { Node, mergeAttributes } from '@tiptap/core'

/**
 * Opaque holders for content the editor schema does not know. The original JSON lives in `attrs.raw`
 * and is written back unchanged by `fromEditorContent` (see spec/document-io.ts).
 */

const CHIP_STYLE =
  'display: inline-block; padding: 0 6px; border: 1px dashed #9ca3af; border-radius: 4px; background: #f3f4f6; color: #4b5563; font: 12px/1.6 sans-serif; user-select: none'

// Pasted HTML is untrusted: a web page could carry `data-raw='{...}'` and smuggle arbitrary JSON into the stored
// document. Only HTML that this very page session produced (copy/paste or drag inside the editors) carries the
// matching token, anything else becomes an empty chip.
const SESSION_TOKEN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`

function rawFromElement(element: HTMLElement): unknown {
  if (element.getAttribute('data-ddt-session') !== SESSION_TOKEN) return null
  const text = element.getAttribute('data-raw')
  if (!text) return null
  try {
    return JSON.parse(text) as unknown
  } catch {
    return null
  }
}

function typeLabel(raw: unknown): string {
  const type = raw && typeof raw === 'object' ? (raw as { type?: unknown }).type : undefined
  return typeof type === 'string' && type ? type : 'unknown'
}

const rawAttribute = {
  default: null,
  // Stored in the DOM so copy/paste between two editors keeps the original content.
  parseHTML: rawFromElement,
  renderHTML: () => ({}),
}

export const UnknownBlock = Node.create({
  name: 'unknownBlock',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return { raw: rawAttribute }
  },

  parseHTML() {
    return [{ tag: 'div[data-unknown-block]' }]
  },

  renderHTML({ node, HTMLAttributes }) {
    const raw = node.attrs.raw as unknown
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-unknown-block': 'true',
        'data-unknown-type': typeLabel(raw),
        'data-raw': JSON.stringify(raw ?? null),
        'data-ddt-session': SESSION_TOKEN,
        contenteditable: 'false',
      }),
      ['span', { style: CHIP_STYLE }, typeLabel(raw)],
    ]
  },
})

export const UnknownInline = Node.create({
  name: 'unknownInline',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return { raw: rawAttribute }
  },

  parseHTML() {
    return [{ tag: 'span[data-unknown-inline]', priority: 60 }]
  },

  renderHTML({ node, HTMLAttributes }) {
    const raw = node.attrs.raw as unknown
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-unknown-inline': 'true',
        'data-unknown-type': typeLabel(raw),
        'data-raw': JSON.stringify(raw ?? null),
        'data-ddt-session': SESSION_TOKEN,
        contenteditable: 'false',
        style: CHIP_STYLE,
      }),
      typeLabel(raw),
    ]
  },
})
