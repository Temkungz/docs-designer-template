import type { DocumentEditor } from '../core/index.js'
import type { ParagraphIndentMm } from '../spec/index.js'
import type { RulerFactory, RulerHookInstance, RulerHookOptions } from './ruler-hook.js'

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
    const indent = editor.getParagraphIndent()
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
