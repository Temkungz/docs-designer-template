import { TextSelection, type Transaction } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { detectShortcutPlatform } from '../spec/shortcuts.js'

type EditableSelection = Selection & { modify?: (alter: string, direction: string, granularity: string) => void }

/**
 * A position where a line wraps is both the end of one line and the start of the next, and only the browser knows on which of them
 * it draws the caret. Asks it by moving to the start of the line and, when that moved, back to the end again.
 */
function atLineEnd(view: EditorView, head: number): boolean {
  const root = view.root as Document & { getSelection?: () => Selection | null }
  const sel = (root.getSelection?.() ?? view.dom.ownerDocument.getSelection()) as EditableSelection | null
  if (!sel?.modify || !sel.isCollapsed || !sel.focusNode) return false
  sel.modify('move', 'backward', 'lineboundary')
  if (!sel.focusNode || view.posAtDOM(sel.focusNode, sel.focusOffset) === head) return false
  sel.modify('move', 'forward', 'lineboundary')
  return true
}

/** Where a page break inside a paragraph ends: its spacer, and below it the strip for the header rows when the paragraph is in a row cut over pages. */
function breakBottom(fill: HTMLElement): number {
  return (fill.parentElement?.querySelector('.ddt-rh-gap') ?? fill).getBoundingClientRect().bottom
}

/** The widget of the in-paragraph page break that stands exactly at this document position, if there is one. */
function breakAt(view: EditorView, pos: number): HTMLElement | null {
  for (const wrap of Array.from(view.dom.querySelectorAll<HTMLElement>('.ddt-pb-line'))) {
    const parent = wrap.parentNode
    if (!parent) continue
    try {
      if (view.posAtDOM(parent, Array.prototype.indexOf.call(parent.childNodes, wrap)) === pos) return wrap
    } catch {
      /* not in the document any more */
    }
  }
  return null
}

/**
 * The key that goes to the start of a line (Home, or Cmd+Left on a Mac) and the key that goes to its end (End, Cmd+Right), when
 * the caret stands exactly at a page break inside a paragraph.
 *
 * That position is the end of the last line of one page and the start of the first line of the next one. WebKit treats the
 * position it is given after the break as the end of the line above, so Cmd+Left at the start of the first line of a page
 * jumped to the start of the last line of the page before. The caret is already where such a key would put it when it stands
 * on the line the key names, so the key is swallowed there; in every other case the browser's own movement is kept.
 * `upstream` is the break position the caret is drawn at the end of the line above (see `PaginationState.upstream`).
 */
export function handleLineBoundaryKey(view: EditorView, event: KeyboardEvent, upstream: number | null): boolean {
  if (event.ctrlKey || event.altKey || event.isComposing) return false
  const mac = detectShortcutPlatform() === 'mac'
  const toStart = mac ? event.key === 'ArrowLeft' && event.metaKey : event.key === 'Home' && !event.metaKey
  const toEnd = mac ? event.key === 'ArrowRight' && event.metaKey : event.key === 'End' && !event.metaKey
  if (!toStart && !toEnd) return false
  const { selection } = view.state
  if (!selection.empty && !event.shiftKey) return false
  const head = selection.head
  if (!breakAt(view, head)) return false
  const onLineAbove = upstream === head
  if (toStart ? onLineAbove : !onLineAbove) return false
  event.preventDefault()
  return true
}

/** Marks a transaction with the side of a page break the caret stands on (see `PaginationState.upstream`). */
export type SideMark = (tr: Transaction, upstream: number | null) => Transaction

/**
 * Vertical caret movement across an in-paragraph page break.
 *
 * Such a break is a non-editable inline widget that takes a whole line (see `.ddt-pb-line`). The line has no caret
 * position, so Chromium's native ArrowDown/ArrowUp/PageDown fall back to the document edge when the caret is next to
 * it. We handle exactly that case ourselves: compute a point just past the spacer, ask ProseMirror which position
 * is there, and move (or extend the selection) to it. In every other case we return false and the browser does its normal thing.
 */
export function handleVerticalKey(view: EditorView, event: KeyboardEvent, markSide?: SideMark): boolean {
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
    const before = view.coordsAtPos(head, -1)
    if (before.bottom <= caret.top + 1 && atLineEnd(view, head)) caret = before
  } catch {
    return false
  }
  const lineHeight = Math.max(caret.bottom - caret.top, 8)
  const page = key === 'PageDown' || key === 'PageUp'
  const view0 = view.dom.ownerDocument.defaultView
  const step = page ? Math.max((view0?.innerHeight ?? 800) * 0.85, lineHeight * 2) : lineHeight
  // Breaks in the other cells of a split table row are beside the caret, not in its way.
  const cellOf = (node: Node | null): Element | null => (node instanceof Element ? node : (node?.parentElement ?? null))?.closest('td,th') ?? null
  const here = cellOf(view.domAtPos(head).node)
  const inPath = fills.filter((fill) => cellOf(fill) === here)

  let targetY: number | null = null
  let past: HTMLElement | null = null
  if (down) {
    const probe = caret.bottom + step * (page ? 1 : 0.5)
    for (const fill of inPath) {
      const r = fill.getBoundingClientRect()
      const bottom = breakBottom(fill)
      const adjacent = !page && r.top - caret.bottom <= Math.max(8, lineHeight * 0.6) && r.top - caret.bottom >= -lineHeight
      const inside = page && probe >= r.top - 1 && probe <= bottom + 1 && r.top >= caret.top
      if (adjacent || inside) {
        targetY = bottom + lineHeight * 0.5
        past = fill
        break
      }
    }
    if (targetY === null && page) targetY = probe
  } else {
    const probe = caret.top - step * (page ? 1 : 0.5)
    for (const fill of inPath) {
      const r = fill.getBoundingClientRect()
      const bottom = breakBottom(fill)
      const adjacent = !page && caret.top - bottom <= Math.max(8, lineHeight * 0.6) && caret.top - bottom >= -lineHeight
      const inside = page && probe >= r.top - 1 && probe <= bottom + 1 && bottom <= caret.bottom
      if (adjacent || inside) {
        targetY = r.top - lineHeight * 0.5
        past = fill
        break
      }
    }
    if (targetY === null && page) targetY = probe
  }
  if (targetY === null) return false

  // A point can only be looked up where it is on screen, and the spacer is as tall as two page margins: bring it into view first.
  if (past && !view.dom.contains(view.root.elementFromPoint(caret.left, targetY))) {
    past.scrollIntoView({ block: 'center' })
    const r = past.getBoundingClientRect()
    targetY = down ? breakBottom(past) + lineHeight * 0.5 : r.top - lineHeight * 0.5
    caret = view.coordsAtPos(head)
  }
  const hit = view.posAtCoords({ left: caret.left, top: targetY })
  if (!hit) return false
  const $target = view.state.doc.resolve(hit.pos)
  const to = $target.parent.inlineContent ? hit.pos : selection.head
  if (to === head) return false

  // One position is the end of a line and the start of the next. Where the caret lands on a point to the right of the end of the line, it
  // belongs at the end of that line, as the browser does it within a page: not at the start of the line below.
  let wantLineEnd = false
  let upstream: number | null = null
  if (!event.shiftKey && !page) {
    const wrap = breakAt(view, to)
    if (wrap) {
      upstream = wrap.getBoundingClientRect().top > targetY ? to : null
    } else if (to > $target.start()) {
      try {
        const a = view.coordsAtPos(to, -1)
        const b = view.coordsAtPos(to, 1)
        wantLineEnd = b.top - a.top > 2 && Math.abs((a.top + a.bottom) / 2 - targetY) < Math.abs((b.top + b.bottom) / 2 - targetY)
      } catch {
        wantLineEnd = false
      }
    }
  }
  // At the end of a line the selection is first put one character before it, so that moving to the end of the line can be asked of the browser.
  const place = wantLineEnd ? to - 1 : to
  const make = (at: number) =>
    event.shiftKey ? TextSelection.create(view.state.doc, selection.anchor, at) : TextSelection.create(view.state.doc, at)
  let tr = view.state.tr.setSelection(make(place))
  if (markSide && !event.shiftKey) tr = markSide(tr, upstream)
  view.dispatch(tr.scrollIntoView())
  if (wantLineEnd) {
    const root = view.root as Document & { getSelection?: () => Selection | null }
    const sel = (root.getSelection?.() ?? view.dom.ownerDocument.getSelection()) as EditableSelection | null
    sel?.modify?.('move', 'forward', 'lineboundary')
    let now: number
    try {
      now = sel?.focusNode ? view.posAtDOM(sel.focusNode, sel.focusOffset) : -1
    } catch {
      now = -1
    }
    // the browser did not take it to the end of the line the point was on: the plain position is the next best
    if (now !== to) view.dispatch(view.state.tr.setSelection(make(to)).scrollIntoView())
  }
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

/** The length (in UTF-16 units) of the first grapheme cluster of `text`, so one arrow press steps over a whole Thai syllable mark group. */
function firstClusterLength(text: string): number {
  if (!text) return 0
  const Segmenter = (Intl as unknown as { Segmenter?: new (l?: string, o?: { granularity: string }) => { segment(s: string): Iterable<{ segment: string }> } }).Segmenter
  if (Segmenter) {
    for (const part of new Segmenter(undefined, { granularity: 'grapheme' }).segment(text)) return part.segment.length
  }
  const cp = text.codePointAt(0)
  return cp !== undefined && cp > 0xffff ? 2 : 1
}

/**
 * ArrowRight at the end of the last line before an in-paragraph page break.
 *
 * Firefox first parks the caret on an element-level position next to the non-editable break widget, which is the same ProseMirror position as before,
 * so the next ArrowRight press seems to do nothing (two presses to leave the line). When the caret is parked exactly there, we step to the next
 * character ourselves. Chromium and WebKit never park the caret there, so for them this returns false and the browser does its normal thing.
 */
export function handleHorizontalKey(view: EditorView, event: KeyboardEvent): boolean {
  if (event.key !== 'ArrowRight' || event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return false
  const { selection } = view.state
  if (!selection.empty && !event.shiftKey) return false // without Shift the browser collapses the selection itself
  const doc = view.dom.ownerDocument
  const dom = doc.getSelection()
  const node = dom?.focusNode // the moving end of the selection (the caret itself when the selection is empty)
  if (!dom || !node || node.nodeType !== 1) return false
  const parent = node as HTMLElement
  const wraps = Array.from(parent.children).filter((el) => el.classList.contains('ddt-pb-line'))
  if (wraps.length === 0 || !view.dom.contains(parent)) return false
  const head = selection.head
  const $head = view.state.doc.resolve(head)
  if (!$head.parent.isTextblock) return false

  const wrap = wraps.find((w) => {
    const index = Array.prototype.indexOf.call(parent.childNodes, w)
    // The caret sits on the element-level position just before or just after the widget.
    if (dom.focusOffset !== index && dom.focusOffset !== index + 1) return false
    try {
      return view.posAtDOM(parent, index) === head
    } catch {
      return false
    }
  })
  if (!wrap) return false

  const blockEnd = $head.end()
  if (head >= blockEnd) return false
  const step = firstClusterLength(view.state.doc.textBetween(head, Math.min(blockEnd, head + 16), '\0', '\0'))
  if (step === 0) return false
  const to = head + step
  event.preventDefault()
  const tr = view.state.tr.setSelection(
    event.shiftKey ? TextSelection.create(view.state.doc, selection.anchor, to) : TextSelection.create(view.state.doc, to),
  )
  view.dispatch(tr.scrollIntoView())
  return true
}
