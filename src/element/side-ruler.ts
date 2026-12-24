import type { DocumentEditor } from '../core/index.js'
import { pageMetricsPx, type PageMarginsMm, type RulerUnit } from '../spec/index.js'
import type { RulerFactory, RulerHookInstance, RulerTextOptions } from './ruler-hook.js'

/**
 * The styles a host of the side ruler adds. `topRulerWithRail` selects the top ruler's box while a side ruler is on the page.
 * The rail stands outside the paper, so the pages keep room for it on both sides (without it a paper as wide as its room would cut
 * the rail off), and the top ruler gets the same room to stay over the page. The rail is not printed.
 */
export const sideRulerCss = (topRulerWithRail: string): string => {
  const room = 'var(--ddt-ruler-thickness,24px)'
  return `@media screen{.ddt-root:has(.ddt-element-vrail),${topRulerWithRail}{padding-left:${room};padding-right:${room}}}@media print{.ddt-element-vrail{display:none}}`
}

export interface SideRuler {
  /** Call after the layout, the page count or the editable state changed. */
  update(): void
  /** Call after another document was loaded: the ruler goes back to page 1. */
  reset(): void
  destroy(): void
}

/**
 * The vertical ruler that stands left of the paper. It is as tall as one page and sits next to the page the person is working on:
 * the page they last clicked, or the page that holds the caret after they typed or moved it with the keyboard. It stays there while
 * the person scrolls (it moves with the paper). Page 1 when a document is loaded. Its top and bottom handles change the page
 * margins (the same margins for every page).
 *
 * Lives in the element layer: the ruler itself arrives through `registerRuler` and is never imported here.
 */
export function createSideRuler(options: {
  editor: DocumentEditor
  /** The element that holds the editor (the editor's `.ddt-paper` is looked up inside it). */
  body: HTMLElement
  factory: RulerFactory
  /** The scale of the ruler (`cm` when left out). */
  unit?: RulerUnit
  /** Names of the top and bottom margin handles. */
  labels?: RulerTextOptions['labels']
  onMarginsChange: (margins: PageMarginsMm, final: boolean) => void
  /** Page (0-based) to start on, e.g. the one the ruler had before it was switched off. */
  initialPage?: number
  /** Called when the ruler moves to another page (0-based). */
  onPageChange?: (page: number) => void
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
    unit: options.unit,
    labels: options.labels,
    layout: editor.getLayout(),
    onMarginsChange: options.onMarginsChange,
  })

  /** The page the ruler wants to stand on (0-based). It is clamped to the pages that exist when it is drawn. */
  let wanted = Math.max(0, Math.floor(options.initialPage ?? 0))
  let shown = -1
  let destroyed = false
  /** True while a pointer is down: the click decides the page, not the caret it moves. */
  let pointerDown = false

  const pageCount = (): number => Math.max(1, Math.ceil((paper.offsetHeight + 1) / pageMetricsPx(editor.getLayout()).pitch))
  const pageAt = (clientY: number): number => {
    const index = Math.floor((clientY - paper.getBoundingClientRect().top) / pageMetricsPx(editor.getLayout()).pitch)
    return Number.isFinite(index) ? Math.max(0, index) : 0
  }
  /** Index of the page that holds the caret; the current page when it cannot be measured. */
  const caretPage = (): number => {
    try {
      return pageAt(editor.tiptap.view.coordsAtPos(editor.tiptap.state.selection.head).top)
    } catch {
      return wanted
    }
  }

  const place = (): void => {
    if (destroyed) return
    const layout = editor.getLayout()
    const next = Math.min(wanted, pageCount() - 1)
    ruler.setLayout(layout)
    ruler.setBodyReserve?.(editor.getHeaderFooterReserveMm())
    // Written every time: the same page starts at another height when the paper size changes.
    rail.style.top = `${next * pageMetricsPx(layout).pitch}px`
    if (next !== shown) {
      shown = next
      rail.setAttribute('data-ddt-page', String(next + 1))
      options.onPageChange?.(next)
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
  /** Typing, arrow keys and Tab into the editor: the caret's page. A mouse click is handled by its pointer position instead. */
  const onCaret = (): void => {
    if (pointerDown) return
    wanted = caretPage()
    schedule()
  }
  const onTransaction = ({ transaction }: { transaction: { docChanged: boolean } }): void => {
    if (transaction.docChanged) onCaret()
  }
  const onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || (event.target as Element).closest('.ddt-element-vrail')) return
    pointerDown = true
    wanted = pageAt(event.clientY)
    schedule()
  }
  const onPointerUp = (): void => {
    pointerDown = false
  }
  paper.addEventListener('pointerdown', onPointerDown)
  doc.addEventListener('pointerup', onPointerUp, true)
  doc.addEventListener('pointercancel', onPointerUp, true)
  /** A header or footer was opened, moved to another page or closed: the ruler stands on the page of the box, else on the caret's page. */
  const onActive = (): void => {
    const editing = editor.getHeaderFooterEditing()
    if (editing) {
      wanted = editing.page
      schedule()
    } else onCaret()
  }
  const stopActive = editor.onActiveEditorChange(onActive)
  t.on('selectionUpdate', onCaret)
  t.on('focus', onCaret)
  t.on('transaction', onTransaction)
  place()

  return {
    update: place,
    reset() {
      wanted = 0
      place()
    },
    destroy() {
      if (destroyed) return
      destroyed = true
      paper.removeEventListener('pointerdown', onPointerDown)
      doc.removeEventListener('pointerup', onPointerUp, true)
      doc.removeEventListener('pointercancel', onPointerUp, true)
      stopActive()
      t.off('selectionUpdate', onCaret)
      t.off('focus', onCaret)
      t.off('transaction', onTransaction)
      ruler.destroy()
      rail.remove()
    },
  }
}
