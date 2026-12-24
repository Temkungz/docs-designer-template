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
 * Keeps the top ruler over the page when the paper is wider than its room and the pages are scrolled sideways.
 * The ruler is moved, not scrolled: a scrolling box would also cut off the guide line that hangs below it.
 */
function followPageScroll(editor: DocumentEditor, host: HTMLElement): () => void {
  const root = editor.tiptap.view.dom.closest<HTMLElement>('.ddt-root')
  const ruler = host.lastElementChild as HTMLElement | null
  const view = host.ownerDocument.defaultView
  if (!root || !ruler || !view) return () => {}
  const update = (): void => {
    const clipped = root.scrollWidth > root.clientWidth && view.getComputedStyle(root).overflowX !== 'visible'
    host.style.overflowX = clipped ? 'clip' : ''
    ruler.style.position = 'relative'
    ruler.style.left = clipped ? `${-root.scrollLeft}px` : ''
  }
  root.addEventListener('scroll', update, { passive: true })
  // The paper changes width with the paper size; the room changes with the window.
  const observer = view.ResizeObserver ? new view.ResizeObserver(update) : null
  observer?.observe(root)
  const paper = root.querySelector('.ddt-paper')
  if (paper) observer?.observe(paper)
  update()
  return () => {
    root.removeEventListener('scroll', update)
    observer?.disconnect()
    host.style.overflowX = ''
  }
}

/**
 * Builds a horizontal ruler whose indent markers follow the paragraph the caret is in and write back to it.
 * The element and the React component both use this, so the ruler behaves the same everywhere: it also follows the pages when they
 * are scrolled sideways. With `indent: false` there are no markers.
 *
 * Lives in the element layer: the ruler arrives through `factory` and is never imported here.
 */
export function createIndentRuler(
  editor: DocumentEditor,
  factory: RulerFactory,
  options: Omit<RulerHookOptions, 'indent' | 'onIndentChange'> & { indent?: boolean },
): RulerHookInstance {
  if (options.indent === false) {
    const plain = factory({ ...options, indent: false })
    const stop = followPageScroll(editor, options.element)
    return {
      setLayout: (layout) => plain.setLayout(layout),
      destroy() {
        stop()
        plain.destroy()
      },
    }
  }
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
    // A header or footer has no indent of its own: the markers rest while one is open (the margin handles still work).
    const indent = editor.getHeaderFooterEditing() || inIndentingBlock(tiptap.state) ? null : editor.getParagraphIndent()
    const key = keyOf(indent)
    if (key === last) return
    last = key
    ruler.setIndent?.(indent)
  }
  tiptap.on('transaction', follow)
  const stopActive = editor.onActiveEditorChange(follow)
  follow()
  const stop = followPageScroll(editor, options.element)
  return {
    setLayout: (layout) => ruler.setLayout(layout),
    setIndent: (indent) => ruler.setIndent?.(indent),
    destroy() {
      if (destroyed) return
      destroyed = true
      tiptap.off('transaction', follow)
      stopActive()
      stop()
      ruler.destroy()
    },
  }
}
