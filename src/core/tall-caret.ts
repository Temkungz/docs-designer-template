import type { EditorView } from '@tiptap/pm/view'
import type { PageMetricsPx } from '../spec/index.js'

/**
 * The caret of a very tall line.
 *
 * The browser draws the caret as tall as the font box (about 1.2 times the font size), whatever the line height is. With a 400pt font
 * that is taller than a small page, so the line is drawn on one sheet but its caret runs over the gap and onto the next sheet. A clip
 * on the text block cannot stop that: the block stands on both sheets, and it is the same for the glyphs of every line in it.
 *
 * So for such a line the browser's caret is hidden and this one is drawn instead: a thin line the same height, cut at the paper edge of the
 * sheet its line is on. It is also used where the browser puts the caret on the wrong line (the caret that was clicked at the end of the
 * last line of a page, see `upstream` of the pagination plugin, which the browser draws at the start of the next line).
 */

/** Where the caret is, in client pixels, and the page metrics (in the page's own pixels) it is placed on. */
export interface CaretPlacement {
  /** `top` and `bottom` of the caret as the browser would draw it, in client pixels. */
  top: number
  bottom: number
  /** Client Y of the top of the first page's content area, and the zoom of the page. */
  originY: number
  scale: number
}

/**
 * The part of the caret that is on the paper of the sheet it belongs to, in client pixels. The sheet is the one that holds the middle of
 * the caret (a tall line is centred on its box). `overflows` tells whether anything of the caret was outside that paper.
 */
export function caretOnPaper(c: CaretPlacement, metrics: PageMetricsPx): { top: number; bottom: number; overflows: boolean } {
  const middle = (c.top + c.bottom) / 2
  const y = (middle - c.originY) / c.scale
  const sheet = Math.max(0, Math.floor((y + metrics.marginTop) / metrics.pitch))
  const paperTop = c.originY + (sheet * metrics.pitch - metrics.marginTop) * c.scale
  const paperBottom = paperTop + metrics.pageHeight * c.scale
  const top = Math.max(c.top, paperTop)
  const bottom = Math.min(c.bottom, paperBottom)
  return { top, bottom, overflows: c.top < paperTop - 0.5 || c.bottom > paperBottom + 0.5 }
}

export interface TallCaretOptions {
  getMetrics: () => PageMetricsPx
  /** Whether tall lines are capped (`tallLineOverflow: 'clip'`). Off: the browser's caret is always used. */
  enabled: () => boolean
  /** The position the caret was clicked at the end of the last line before a page break, if it still is (see `upstream` of the pagination plugin). */
  upstream: () => number | null
}

export interface TallCaret {
  update(): void
  destroy(): void
}

const HIDE = 'data-ddt-own-caret'

export function createTallCaret(view: EditorView, options: TallCaretOptions): TallCaret {
  const doc = view.dom.ownerDocument
  const host = view.dom.parentElement
  let el: HTMLElement | null = null
  let shown = ''

  const hide = (): void => {
    view.dom.removeAttribute(HIDE)
    el?.remove()
    el = null
    shown = ''
  }

  const update = (): void => {
    const win = doc.defaultView
    if (!host || !win || !options.enabled()) return hide()
    const { selection } = view.state
    if (!view.editable || !selection.empty || view.composing || !view.hasFocus()) return hide()
    const upstream = options.upstream() === selection.head
    let c: { left: number; top: number; bottom: number }
    try {
      c = view.coordsAtPos(selection.head, upstream ? -1 : 1)
    } catch {
      return hide()
    }
    const rect = view.dom.getBoundingClientRect()
    if (!(rect.width > 0)) return hide()
    const offsetWidth = view.dom.offsetWidth
    const rough = offsetWidth > 0 ? rect.width / offsetWidth : 1
    const scale = Math.abs(rough - 1) < 0.003 ? 1 : rough
    const padTop = parseFloat(win.getComputedStyle(view.dom).paddingTop) || 0
    const fit = caretOnPaper({ top: c.top, bottom: c.bottom, originY: rect.top + padTop * scale, scale }, options.getMetrics())
    // The browser's own caret does everything right while it stays on its paper, except at an upstream position.
    if (!fit.overflows && !upstream) return hide()
    if (fit.bottom - fit.top < 1) return hide()
    view.dom.setAttribute(HIDE, '')
    if (!el) {
      el = doc.createElement('div')
      el.className = 'ddt-own-caret'
      el.setAttribute('aria-hidden', 'true')
      host.appendChild(el)
    }
    const hostRect = host.getBoundingClientRect()
    const target = view.domAtPos(selection.head).node
    const colorOf = target instanceof Element ? target : target.parentElement
    const round = (n: number): number => Math.round(n * 100) / 100
    const css =
      `left:${round((c.left - hostRect.left) / scale)}px;top:${round((fit.top - hostRect.top) / scale)}px;` +
      `height:${round((fit.bottom - fit.top) / scale)}px;` +
      (colorOf ? `background-color:${win.getComputedStyle(colorOf).color}` : '')
    if (css === shown) return
    el.style.cssText = css
    // a caret that moved is solid for a moment, then blinks again
    if (shown) {
      el.style.animation = 'none'
      void el.offsetWidth
      el.style.animation = ''
    }
    shown = css
  }

  const onFocus = (): void => update()
  view.dom.addEventListener('focus', onFocus)
  view.dom.addEventListener('blur', onFocus)

  return {
    update,
    destroy() {
      view.dom.removeEventListener('focus', onFocus)
      view.dom.removeEventListener('blur', onFocus)
      hide()
    },
  }
}
