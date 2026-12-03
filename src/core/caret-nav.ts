import { TextSelection } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'

/**
 * Vertical caret movement across an in-paragraph page break.
 *
 * Such a break is a non-editable inline widget that takes a whole line (see `.ddt-pb-line`). The line has no caret
 * position, so Chromium's native ArrowDown/ArrowUp/PageDown fall back to the document edge when the caret is next to
 * it. We handle exactly that case ourselves: compute a point just past the spacer, ask ProseMirror which position
 * is there, and move (or extend the selection) to it. In every other case we return false and the browser does its normal thing.
 */
export function handleVerticalKey(view: EditorView, event: KeyboardEvent): boolean {
  const key = event.key
  const down = key === 'ArrowDown' || key === 'PageDown'
  const up = key === 'ArrowUp' || key === 'PageUp'
  if ((!down && !up) || event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return false

  const fills = Array.from(view.dom.querySelectorAll<HTMLElement>('.ddt-pb-fill'))
  if (fills.length === 0) return false

  const { selection } = view.state
  const head = selection.head
  let caret: { left: number; right: number; top: number; bottom: number }
  try {
    caret = view.coordsAtPos(head)
  } catch {
    return false
  }
  const lineHeight = Math.max(caret.bottom - caret.top, 8)
  const page = key === 'PageDown' || key === 'PageUp'
  const view0 = view.dom.ownerDocument.defaultView
  const step = page ? Math.max((view0?.innerHeight ?? 800) * 0.85, lineHeight * 2) : lineHeight

  let targetY: number | null = null
  if (down) {
    const probe = caret.bottom + step * (page ? 1 : 0.5)
    for (const fill of fills) {
      const r = fill.getBoundingClientRect()
      const adjacent = !page && r.top - caret.bottom <= Math.max(8, lineHeight * 0.6) && r.top - caret.bottom >= -lineHeight
      const inside = page && probe >= r.top - 1 && probe <= r.bottom + 1 && r.top >= caret.top
      if (adjacent || inside) {
        targetY = r.bottom + lineHeight * 0.5
        break
      }
    }
    if (targetY === null && page) targetY = probe
  } else {
    const probe = caret.top - step * (page ? 1 : 0.5)
    for (const fill of fills) {
      const r = fill.getBoundingClientRect()
      const adjacent = !page && caret.top - r.bottom <= Math.max(8, lineHeight * 0.6) && caret.top - r.bottom >= -lineHeight
      const inside = page && probe >= r.top - 1 && probe <= r.bottom + 1 && r.bottom <= caret.bottom
      if (adjacent || inside) {
        targetY = r.top - lineHeight * 0.5
        break
      }
    }
    if (targetY === null && page) targetY = probe
  }
  if (targetY === null) return false

  const hit = view.posAtCoords({ left: caret.left, top: targetY })
  if (!hit) return false
  const $target = view.state.doc.resolve(hit.pos)
  const to = $target.parent.inlineContent ? hit.pos : selection.head
  if (to === head) return false
  const tr = view.state.tr.setSelection(
    event.shiftKey ? TextSelection.create(view.state.doc, selection.anchor, to) : TextSelection.create(view.state.doc, to),
  )
  view.dispatch(tr.scrollIntoView())
  return true
}

/** A Thai (or other) combining mark: drawn on the character before it. */
const COMBINING = /^\p{M}$/u

/**
 * Delete with the caret right before combining marks that end exactly at an in-paragraph page break (for example the tone mark
 * and the vowel of a word at the end of a page).
 *
 * The page break is a non-editable inline widget. When the characters that Delete would remove end right at that widget,
 * Chromium removes nothing and only moves the caret past it. We delete those marks ourselves; in every other case we return
 * false and the browser does its normal thing.
 */
export function handleDeleteKey(view: EditorView, event: KeyboardEvent): boolean {
  if (event.key !== 'Delete' || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || event.isComposing) return false
  const { selection } = view.state
  if (!selection.empty) return false
  const wraps = view.dom.querySelectorAll<HTMLElement>('.ddt-pb-line')
  if (wraps.length === 0) return false
  const head = selection.head
  const $head = view.state.doc.resolve(head)
  if (!$head.parent.isTextblock) return false

  // The marks that follow the caret, up to the first character that is not a mark.
  let end = head
  const blockEnd = $head.end()
  while (end < blockEnd && COMBINING.test(view.state.doc.textBetween(end, end + 1, '\0', '\0'))) end++
  if (end === head) return false

  // Is a page break exactly there?
  const atBreak = Array.from(wraps).some((wrap) => {
    const parent = wrap.parentNode
    if (!parent) return false
    try {
      return view.posAtDOM(parent, Array.prototype.indexOf.call(parent.childNodes, wrap)) === end
    } catch {
      return false
    }
  })
  if (!atBreak) return false

  event.preventDefault()
  view.dispatch(view.state.tr.delete(head, end).scrollIntoView())
  return true
}
