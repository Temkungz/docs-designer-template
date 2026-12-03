import type { DocumentEditor } from '../core/index.js'
import { pageMetricsPx, type PageMarginsMm } from '../spec/index.js'
import type { RulerFactory, RulerHookInstance } from './ruler-hook.js'

export interface SideRuler {
  /** Call after the layout, the page count or the editable state changed. */
  update(): void
  /** Call after another document was loaded: the ruler goes back to page 1. */
  reset(): void
  destroy(): void
}

/**
 * The vertical ruler that stands left of the paper. It is as tall as one page and sits next to the "focused" page, so it moves
 * with the paper while scrolling. The focused page is the one that holds the caret after the user clicked or typed, and the
 * page that fills most of the window after the user scrolled. Its top and bottom handles change the page margins (the same
 * margins for every page).
 *
 * Lives in the element layer: the ruler itself arrives through `registerRuler` and is never imported here.
 */
export function createSideRuler(options: {
  editor: DocumentEditor
  /** The element that holds the editor (the editor's `.ddt-paper` is looked up inside it). */
  body: HTMLElement
  factory: RulerFactory
  onMarginsChange: (margins: PageMarginsMm, final: boolean) => void
}): SideRuler | null {
  const { editor, body, factory } = options
  const paper = body.querySelector<HTMLElement>('.ddt-paper')
  if (!paper) return null
  const doc = body.ownerDocument

  const rail = doc.createElement('div')
  rail.className = 'ddt-element-vrail'
  rail.style.cssText = 'position:absolute;z-index:4;left:calc(-1 * var(--ddt-ruler-thickness, 24px));top:0'
  paper.appendChild(rail)

  const ruler: RulerHookInstance = factory({
    element: rail,
    orientation: 'vertical',
    layout: editor.getLayout(),
    onMarginsChange: options.onMarginsChange,
  })

  let page = -1
  let destroyed = false
  /** What decided the page last: the caret (click, typing) or the scroll position. */
  let by: 'caret' | 'scroll' = 'caret'
  /** True once the user clicked or typed after the document was loaded; before that the caret of a freshly loaded document does not count. */
  let touched = false
  const win = doc.defaultView

  /** Index of the page that holds the caret; 0 when it cannot be measured. */
  const focusedPage = (): number => {
    const count = Math.max(1, Math.ceil((paper.offsetHeight + 1) / pageMetricsPx(editor.getLayout()).pitch))
    try {
      const view = editor.tiptap.view
      const top = view.coordsAtPos(editor.tiptap.state.selection.head).top - paper.getBoundingClientRect().top
      const index = Math.floor(top / pageMetricsPx(editor.getLayout()).pitch)
      return Math.min(count - 1, Math.max(0, Number.isFinite(index) ? index : 0))
    } catch {
      return 0
    }
  }

  /** Index of the page that fills most of the window. */
  const visiblePage = (): number => {
    const layout = editor.getLayout()
    const { pitch, pageHeight } = pageMetricsPx(layout)
    const viewport = win?.innerHeight ?? 0
    const paperTop = paper.getBoundingClientRect().top
    const count = Math.max(1, Math.ceil((paper.offsetHeight + 1) / pitch))
    let best = 0
    let bestOverlap = -Infinity
    for (let i = 0; i < count; i++) {
      const top = paperTop + i * pitch
      const overlap = Math.min(top + pageHeight, viewport) - Math.max(top, 0)
      if (overlap > bestOverlap) {
        best = i
        bestOverlap = overlap
      }
    }
    return best
  }

  const place = (): void => {
    if (destroyed) return
    // The caret decides after a click or typing (an editor without focus keeps the page it had: page 1 on first show);
    // scrolling decides after the user scrolled.
    const next = page < 0 ? 0 : by === 'scroll' ? visiblePage() : touched && editor.tiptap.isFocused ? focusedPage() : page
    const layout = editor.getLayout()
    ruler.setLayout(layout)
    if (next !== page) {
      page = next
      rail.style.top = `${next * pageMetricsPx(layout).pitch}px`
      rail.setAttribute('data-ddt-page', String(next + 1))
    }
  }

  let scheduled = false
  const schedule = (): void => {
    if (scheduled || destroyed) return
    scheduled = true
    queueMicrotask(() => {
      scheduled = false
      place()
    })
  }
  const t = editor.tiptap
  const onCaret = (): void => {
    by = 'caret'
    touched = true
    schedule()
  }
  const onTransaction = ({ transaction }: { transaction: { docChanged: boolean } }): void => {
    if (transaction.docChanged) onCaret()
  }
  let scrollFrame = 0
  const onScroll = (): void => {
    if (scrollFrame || destroyed || !win) return
    scrollFrame = win.requestAnimationFrame(() => {
      scrollFrame = 0
      by = 'scroll'
      place()
    })
  }
  t.on('selectionUpdate', onCaret)
  t.on('focus', onCaret)
  t.on('transaction', onTransaction)
  // Capture phase: also hears a scrolling container around the element, not only the window.
  doc.addEventListener('scroll', onScroll, { capture: true, passive: true })
  win?.addEventListener('scroll', onScroll, { passive: true })
  place()

  return {
    update: place,
    reset() {
      page = -1
      by = 'caret'
      touched = false
      place()
    },
    destroy() {
      if (destroyed) return
      destroyed = true
      t.off('selectionUpdate', onCaret)
      t.off('focus', onCaret)
      t.off('transaction', onTransaction)
      doc.removeEventListener('scroll', onScroll, { capture: true })
      win?.removeEventListener('scroll', onScroll)
      if (scrollFrame) win?.cancelAnimationFrame(scrollFrame)
      ruler.destroy()
      rail.remove()
    },
  }
}
