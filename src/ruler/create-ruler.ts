import {
  PAGE_MARGIN_MIN_MM,
  PAGE_SIZES_MM,
  buildRulerTicks,
  clampZoom,
  formatMarginValue,
  marginDirectionForMove,
  marginHandlePositionPx,
  marginsEqual,
  maxMarginMm,
  mmToRulerPx,
  normalizeRulerUnit,
  nudgeMarginMm,
  normalizeLayout,
  resolveMarginDrag,
  setMarginMm,
  type MarginEdge,
  type PageDimensionsMm,
  type PageLayout,
  type PageMarginsMm,
  type RulerAxis,
  type RulerUnit,
} from '../spec/index.js'
import { mountRulerStyles } from './css.js'
import type { Ruler, RulerOptions } from './types.js'

const DEFAULT_LABELS: Record<MarginEdge, string> = {
  left: 'Left margin',
  right: 'Right margin',
  top: 'Top margin',
  bottom: 'Bottom margin',
}

const EDGES: Record<RulerAxis, readonly [MarginEdge, MarginEdge]> = {
  horizontal: ['left', 'right'],
  vertical: ['top', 'bottom'],
}

interface AxisView {
  axis: RulerAxis
  root: HTMLElement
  ticks: HTMLElement
  zoneStart: HTMLElement
  zoneEnd: HTMLElement
  handles: Map<MarginEdge, { el: HTMLElement; tip: HTMLElement }>
  /** What the tick nodes were built for, so they are only rebuilt when this changes. */
  ticksKey: string
}

interface DragState {
  view: AxisView
  edge: MarginEdge
  handle: HTMLElement
  pointerId: number
  /** Pointer position relative to the ruler's start edge when the drag began. */
  startOffset: number
  startMargins: PageMarginsMm
  lastReported: PageMarginsMm
  /** True once at least one non-final change was reported. */
  moved: boolean
}

function el(doc: Document, className: string, tag = 'div'): HTMLElement {
  const node = doc.createElement(tag)
  node.className = className
  return node
}

export function createRuler(options: RulerOptions): Ruler {
  const host = options.element
  const doc = host.ownerDocument
  const win = doc.defaultView ?? window
  const orientation = options.orientation ?? 'horizontal'
  const labels = { ...DEFAULT_LABELS, ...options.labels }

  let layout: PageLayout = normalizeLayout(options.layout)
  let zoom = clampZoom(options.zoom, 1)
  let unit: RulerUnit = normalizeRulerUnit(options.unit)
  let destroyed = false
  let drag: DragState | null = null

  const releaseStyles = options.injectStyles === false ? null : mountRulerStyles(doc)

  const root = el(doc, `ddt-ruler-root${orientation === 'both' ? ' ddt-ruler-root--both' : ''}`)
  const views: AxisView[] = []

  const page = (): PageDimensionsMm => PAGE_SIZES_MM[layout.size]
  const margins = (): PageMarginsMm => layout.marginsMm

  function createView(axis: RulerAxis): AxisView {
    const rootEl = el(doc, `ddt-ruler ddt-ruler--${axis}`)
    rootEl.dataset.axis = axis
    const ticks = el(doc, 'ddt-ruler__ticks')
    const zoneStart = el(doc, 'ddt-ruler__zone ddt-ruler__zone--start')
    const zoneEnd = el(doc, 'ddt-ruler__zone ddt-ruler__zone--end')
    rootEl.append(zoneStart, zoneEnd, ticks)
    const view: AxisView = { axis, root: rootEl, ticks, zoneStart, zoneEnd, handles: new Map(), ticksKey: '' }
    for (const edge of EDGES[axis]) {
      const handle = el(doc, 'ddt-ruler__handle')
      handle.dataset.edge = edge
      handle.tabIndex = 0
      handle.setAttribute('role', 'slider')
      handle.setAttribute('aria-orientation', axis)
      handle.setAttribute('aria-label', labels[edge])
      handle.setAttribute('aria-valuemin', String(PAGE_MARGIN_MIN_MM))
      const tip = el(doc, 'ddt-ruler__tip')
      tip.setAttribute('aria-hidden', 'true')
      handle.appendChild(tip)
      handle.addEventListener('pointerdown', onPointerDown)
      handle.addEventListener('keydown', onKeyDown)
      handle.addEventListener('lostpointercapture', onLostCapture)
      rootEl.appendChild(handle)
      view.handles.set(edge, { el: handle, tip })
    }
    return view
  }

  function buildTicks(view: AxisView): void {
    const length = view.axis === 'horizontal' ? page().width : page().height
    // Zero stands at the start margin (like Word), so the ticks are drawn again when that margin moves.
    const origin = margins()[EDGES[view.axis][0]]
    const key = `${layout.size}|${unit}|${origin}`
    if (view.ticksKey === key) return
    view.ticksKey = key
    const frag = doc.createDocumentFragment()
    for (const tick of buildRulerTicks(length, unit, origin)) {
      const node = el(doc, `ddt-ruler__tick ddt-ruler__tick--${tick.kind}`)
      // Percent of the ruler length: zooming only resizes the ruler, the ticks follow for free.
      const pct = `${Math.round((tick.mm / length) * 1e6) / 1e4}%`
      if (view.axis === 'horizontal') node.style.left = pct
      else node.style.top = pct
      if (tick.label !== null) {
        const text = el(doc, 'ddt-ruler__label', 'span')
        text.textContent = tick.label
        node.appendChild(text)
      }
      frag.appendChild(node)
    }
    view.ticks.replaceChildren(frag)
  }

  function render(): void {
    for (const view of views) {
      buildTicks(view)
      const horizontal = view.axis === 'horizontal'
      const p = page()
      const lengthPx = mmToRulerPx(horizontal ? p.width : p.height, zoom)
      view.root.style[horizontal ? 'width' : 'height'] = `${lengthPx}px`
      const [startEdge, endEdge] = EDGES[view.axis]
      const startPx = marginHandlePositionPx(startEdge, margins(), p, zoom)
      const endPx = marginHandlePositionPx(endEdge, margins(), p, zoom)
      if (horizontal) {
        view.zoneStart.style.width = `${startPx}px`
        view.zoneStart.style.left = '0px'
        view.zoneEnd.style.left = `${endPx}px`
        view.zoneEnd.style.width = `${Math.max(0, lengthPx - endPx)}px`
      } else {
        view.zoneStart.style.height = `${startPx}px`
        view.zoneStart.style.top = '0px'
        view.zoneEnd.style.top = `${endPx}px`
        view.zoneEnd.style.height = `${Math.max(0, lengthPx - endPx)}px`
      }
      for (const edge of EDGES[view.axis]) {
        const h = view.handles.get(edge)
        if (!h) continue
        const px = edge === startEdge ? startPx : endPx
        h.el.style[horizontal ? 'left' : 'top'] = `${px}px`
        const value = margins()[edge]
        h.el.setAttribute('aria-valuenow', String(value))
        h.el.setAttribute('aria-valuemax', String(maxMarginMm(edge, margins(), p)))
        h.el.setAttribute('aria-valuetext', formatMarginValue(value, unit))
        h.tip.textContent = formatMarginValue(value, unit)
      }
    }
  }

  function setMargins(next: PageMarginsMm): void {
    layout = { ...layout, marginsMm: next }
    render()
  }

  function report(next: PageMarginsMm, final: boolean): void {
    options.onMarginsChange?.({ ...next }, final)
  }

  // ---- pointer dragging -------------------------------------------------------------------

  const coordOf = (view: AxisView, e: PointerEvent): number => {
    const rect = view.root.getBoundingClientRect()
    return view.axis === 'horizontal' ? e.clientX - rect.left : e.clientY - rect.top
  }

  function viewOfHandle(handle: HTMLElement): { view: AxisView; edge: MarginEdge } | null {
    const edge = handle.dataset.edge as MarginEdge | undefined
    const view = views.find((v) => v.root === handle.parentElement)
    return edge && view ? { view, edge } : null
  }

  function onPointerDown(event: PointerEvent): void {
    if (destroyed || drag || event.button !== 0 || event.isPrimary === false) return
    const handle = event.currentTarget as HTMLElement
    const found = viewOfHandle(handle)
    if (!found) return
    event.preventDefault()
    handle.focus({ preventScroll: true })
    try {
      handle.setPointerCapture(event.pointerId)
    } catch {
      // Not supported / pointer already gone: the window listeners below still end the drag.
    }
    drag = {
      view: found.view,
      edge: found.edge,
      handle,
      pointerId: event.pointerId,
      startOffset: coordOf(found.view, event),
      startMargins: { ...margins() },
      lastReported: { ...margins() },
      moved: false,
    }
    handle.dataset.dragging = ''
    found.view.root.dataset.dragging = ''
    win.addEventListener('pointermove', onPointerMove)
    win.addEventListener('pointerup', onPointerUp)
    win.addEventListener('pointercancel', onPointerCancel)
    doc.addEventListener('keydown', onDocKeyDown, true)
  }

  function onPointerMove(event: PointerEvent): void {
    if (!drag || event.pointerId !== drag.pointerId) return
    const deltaPx = coordOf(drag.view, event) - drag.startOffset
    const next = resolveMarginDrag({
      edge: drag.edge,
      startMarginsMm: drag.startMargins,
      deltaPx,
      zoom,
      page: page(),
      fine: event.altKey,
    })
    if (!marginsEqual(next, margins())) setMargins(next)
    if (!marginsEqual(next, drag.lastReported)) {
      drag.lastReported = next
      drag.moved = true
      report(next, false)
    }
  }

  /** Ends the drag; `commit` reports the result, otherwise the start margins are restored. */
  function endDrag(commit: boolean): void {
    const d = drag
    if (!d) return
    drag = null // first, so the lostpointercapture fired by the release below is ignored
    win.removeEventListener('pointermove', onPointerMove)
    win.removeEventListener('pointerup', onPointerUp)
    win.removeEventListener('pointercancel', onPointerCancel)
    doc.removeEventListener('keydown', onDocKeyDown, true)
    delete d.handle.dataset.dragging
    delete d.view.root.dataset.dragging
    try {
      if (d.handle.hasPointerCapture(d.pointerId)) d.handle.releasePointerCapture(d.pointerId)
    } catch {
      // ignore
    }
    if (commit) {
      if (d.moved) report(margins(), true)
    } else {
      setMargins({ ...d.startMargins })
      if (d.moved) report(d.startMargins, true)
    }
  }

  function onPointerUp(event: PointerEvent): void {
    if (drag && event.pointerId === drag.pointerId) endDrag(true)
  }

  function onPointerCancel(event: PointerEvent): void {
    if (drag && event.pointerId === drag.pointerId) endDrag(false)
  }

  /** The browser took the pointer away without a pointerup (e.g. the handle was re-parented). */
  function onLostCapture(event: PointerEvent): void {
    if (drag && event.pointerId === drag.pointerId) endDrag(true)
  }

  function onDocKeyDown(event: KeyboardEvent): void {
    if (drag && event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      endDrag(false)
    }
  }

  // ---- keyboard ---------------------------------------------------------------------------

  function onKeyDown(event: KeyboardEvent): void {
    if (destroyed || drag) return
    const handle = event.currentTarget as HTMLElement
    const found = viewOfHandle(handle)
    if (!found) return
    const { view, edge } = found
    const p = page()
    const key = event.key
    const move =
      view.axis === 'horizontal'
        ? key === 'ArrowLeft'
          ? -1
          : key === 'ArrowRight'
            ? 1
            : 0
        : key === 'ArrowUp'
          ? -1
          : key === 'ArrowDown'
            ? 1
            : 0
    let next: PageMarginsMm
    if (move !== 0) {
      next = nudgeMarginMm(margins(), edge, marginDirectionForMove(edge, move), p, event.shiftKey)
    } else if (key === 'Home') {
      next = setMarginMm(margins(), edge, PAGE_MARGIN_MIN_MM, p, 0)
    } else if (key === 'End') {
      next = setMarginMm(margins(), edge, maxMarginMm(edge, margins(), p), p, 0)
    } else {
      return
    }
    event.preventDefault()
    if (marginsEqual(next, margins())) return
    setMargins(next)
    report(next, true)
  }

  // ---- assemble ---------------------------------------------------------------------------

  const axes: RulerAxis[] = orientation === 'both' ? ['horizontal', 'vertical'] : [orientation]
  for (const axis of axes) {
    const view = createView(axis)
    views.push(view)
    root.appendChild(view.root)
  }
  host.appendChild(root)
  render()

  return {
    setLayout(next) {
      if (destroyed) return
      layout = normalizeLayout(next)
      render()
    },
    setZoom(next) {
      if (destroyed) return
      zoom = clampZoom(next, zoom)
      render()
    },
    setUnit(next) {
      if (destroyed) return
      unit = normalizeRulerUnit(next)
      render()
    },
    getMargins() {
      return { ...margins() }
    },
    destroy() {
      if (destroyed) return
      if (drag) {
        // Abort silently: the host is going away, nobody wants a callback now.
        const d = drag
        drag = null
        win.removeEventListener('pointermove', onPointerMove)
        win.removeEventListener('pointerup', onPointerUp)
        win.removeEventListener('pointercancel', onPointerCancel)
        doc.removeEventListener('keydown', onDocKeyDown, true)
        try {
          d.handle.releasePointerCapture(d.pointerId)
        } catch {
          // ignore
        }
      }
      destroyed = true
      root.remove()
      releaseStyles?.()
    },
    elements: {
      horizontal: views.find((v) => v.axis === 'horizontal')?.root ?? null,
      vertical: views.find((v) => v.axis === 'vertical')?.root ?? null,
    },
  }
}
