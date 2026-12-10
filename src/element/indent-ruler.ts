import type { DocumentEditor } from '../core/index.js'
import type { ParagraphIndentMm } from '../spec/index.js'
import type { RulerFactory, RulerHookInstance, RulerHookOptions } from './ruler-hook.js'

/** Blocks whose own style moves the text away from the margin: the markers would point beside it, so they are hidden there. */
const INDENTING_BLOCKS = new Set(['listItem', 'blockquote', 'tableCell', 'tableHeader'])

/** Whether the paragraph `getParagraphIndent()` reports (the caret's, or the first of the selection) is inside such a block. */
function inIndentingBlock({ doc, selection }: DocumentEditor['tiptap']['state']): boolean {
  let $pos = selection.$from
  if (!selection.empty) {
    let first: number | null = null
    doc.nodesBetween(selection.from, selection.to, (node, pos) => {
      if (first === null && node.isTextblock) first = pos
      return first === null
    })
    if (first !== null) $pos = doc.resolve(first + 1)
  }
  for (let depth = $pos.depth; depth > 0; depth--) {
    if (INDENTING_BLOCKS.has($pos.node(depth).type.name)) return true
  }
  return false
}

/**
 * Builds a horizontal ruler whose indent markers follow the paragraph the caret is in and write back to it.
 * The element and the React component both use this, so the markers behave the same everywhere. With `indent: false` it is just
 * `factory(options)`.
 *
 * Lives in the element layer: the ruler arrives through `factory` and is never imported here.
 */
export function createIndentRuler(
  editor: DocumentEditor,
  factory: RulerFactory,
  options: Omit<RulerHookOptions, 'indent' | 'onIndentChange'> & { indent?: boolean },
): RulerHookInstance {
  if (options.indent === false) return factory({ ...options, indent: false })
  const ruler = factory({
    ...options,
    indent: true,
    // Live changes only move the markers; the document changes once, when the drag ends (one undo step).
    onIndentChange: (indent, final) => {
      if (final) editor.setParagraphIndent(indent)
    },
  })
  const tiptap = editor.tiptap
  let last = ''
  let destroyed = false
  const keyOf = (indent: ParagraphIndentMm | null): string => (indent ? `${indent.leftMm}|${indent.firstLineMm}` : '')
  const follow = (): void => {
    if (destroyed) return
    const indent = inIndentingBlock(tiptap.state) ? null : editor.getParagraphIndent()
    const key = keyOf(indent)
    if (key === last) return
    last = key
    ruler.setIndent?.(indent)
  }
  tiptap.on('transaction', follow)
  follow()
  return {
    setLayout: (layout) => ruler.setLayout(layout),
    setIndent: (indent) => ruler.setIndent?.(indent),
    destroy() {
      if (destroyed) return
      destroyed = true
      tiptap.off('transaction', follow)
      ruler.destroy()
    },
  }
}
