import {
  PAGE_MARGIN_MIN_MM,
  pageSizeMm,
  buildRulerTicks,
  clampZoom,
  INDENT_KEYBOARD_STEP_MM,
  KEYBOARD_BIG_STEP_MM,
  contentSizeMm,
  dragDeltaPxToMm,
  formatIndentValue,
  formatMarginValue,
  indentMarkerPositionsMm,
  marginDirectionForMove,
  marginHandlePositionPx,
  marginsEqual,
  maxMarginMm,
  mmToRulerPx,
  normalizeRulerUnit,
  nudgeMarginMm,
  normalizeLayout,
  normalizeParagraphIndent,
  paragraphIndentEqual,
  parseIndentValue,
  resolveIndentMove,
  resolveMarginDrag,
  setMarginMm,
  INDENT_MARKERS,
  MIN_INDENT_TEXT_MM,
  type IndentMarker,
  type MarginEdge,
  type PageDimensionsMm,
  type PageLayout,
  type PageMarginsMm,
  type ParagraphIndentMm,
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

const DEFAULT_INDENT_LABELS: Record<IndentMarker, string> = {
  firstLine: 'First line indent',
  left: 'Whole paragraph indent',
}

/** The unit written after the number in the value box. */
const UNIT_SUFFIX: Record<RulerUnit, string> = { cm: 'cm', mm: 'mm', in: 'in', pt: 'pt' }
/** A blur this soon after a press in the page belongs to that press. */
const PRESS_MS = 500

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
  /** The two indent markers (horizontal ruler with the `indent` option only). */
  indents: Map<IndentMarker, { el: HTMLElement; tip: HTMLElement }>
  /** The dashed line shown while an indent marker is dragged (`indent` option, unless `indentGuide` is false). */
  guide: HTMLElement | null
  /** The box to type an indent distance into (`indent` option, unless `indentValueInput` is false). */
  edit: { box: HTMLElement; input: HTMLInputElement; name: HTMLElement; unit: HTMLElement } | null
  /** What the tick nodes were built for, so they are only rebuilt when this changes. */
  ticksKey: string
}

interface IndentDragState {
  marker: IndentMarker
  el: HTMLElement
  pointerId: number
  /** Pointer position relative to the ruler's start edge when the drag began. */
  startOffset: number
  startIndent: ParagraphIndentMm
  lastReported: ParagraphIndentMm
  moved: boolean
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

/** The name shown while the pointer rests on a handle or marker. Screen readers get the same text from `aria-label`. */
function addHint(doc: Document, parent: HTMLElement, text: string): void {
  const hint = el(doc, 'ddt-ruler__hint')
  hint.setAttribute('aria-hidden', 'true')
  hint.textContent = text
  parent.appendChild(hint)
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
  let indentDrag: IndentDragState | null = null
  /** The indent the markers show (null = no paragraph, markers hidden). */
  let indent: ParagraphIndentMm | null = null
  const indentLabels = { ...DEFAULT_INDENT_LABELS, ...options.indentLabels }
  const formatIndent = options.formatIndentValue ?? formatIndentValue
  /** The marker whose value box is open (null = closed) and where the keyboard focus was before it opened. */
  let editing: IndentMarker | null = null
  let editReturnFocus: HTMLElement | null = null
  /** What the value box held when it opened. */
  let editShown = ''
  /** The box was opened by a finger or a pen, so the keyboard may be one on the screen, without an Enter key. */
  let editByTouch = false
  // Presses in the page while the box is open. A blur during one, or just after it, is a press elsewhere and not that keyboard being put away.
  let pointerDown = false
  let pressedAt = 0
  const onPressWhileEditing = (event: Event): void => {
    pointerDown = event.type === 'pointerdown'
    pressedAt = win.performance.now()
  }
  const PRESS_EVENTS = ['pointerdown', 'pointerup', 'pointercancel', 'mousedown']

  const releaseStyles = options.injectStyles === false ? null : mountRulerStyles(doc)

  const root = el(doc, `ddt-ruler-root${orientation === 'both' ? ' ddt-ruler-root--both' : ''}`)
  const views: AxisView[] = []

  const page = (): PageDimensionsMm => pageSizeMm(layout)
  const margins = (): PageMarginsMm => layout.marginsMm
  /** Room a header and a footer take from the text (mm from the top and bottom edge); the grey end zones of the vertical ruler reach at least that far. */
  let bodyReserve = { topMm: 0, bottomMm: 0 }

  function createView(axis: RulerAxis): AxisView {
    const rootEl = el(doc, `ddt-ruler ddt-ruler--${axis}`)
    rootEl.dataset.axis = axis
    const ticks = el(doc, 'ddt-ruler__ticks')
    // The scale is a picture: the handles say their own values, so a screen reader must not read the numbers as text.
    ticks.setAttribute('aria-hidden', 'true')
    const zoneStart = el(doc, 'ddt-ruler__zone ddt-ruler__zone--start')
    const zoneEnd = el(doc, 'ddt-ruler__zone ddt-ruler__zone--end')
    rootEl.append(zoneStart, zoneEnd, ticks)
    const view: AxisView = { axis, root: rootEl, ticks, zoneStart, zoneEnd, handles: new Map(), indents: new Map(), guide: null, edit: null, ticksKey: '' }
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
      addHint(doc, handle, labels[edge])
      handle.addEventListener('pointerdown', onPointerDown)
      handle.addEventListener('keydown', onKeyDown)
      handle.addEventListener('lostpointercapture', onLostCapture)
      rootEl.appendChild(handle)
      view.handles.set(edge, { el: handle, tip })
    }
    if (axis === 'horizontal' && options.indent === true) {
      rootEl.dataset.indent = ''
      for (const marker of INDENT_MARKERS) {
        const node = el(doc, `ddt-ruler__indent ddt-ruler__indent--${marker}`)
        node.dataset.marker = marker
        node.hidden = true
        node.tabIndex = 0
        node.setAttribute('role', 'slider')
        node.setAttribute('aria-orientation', 'horizontal')
        node.setAttribute('aria-label', indentLabels[marker])
        node.setAttribute('aria-valuemin', '0')
        const tip = el(doc, 'ddt-ruler__tip')
        tip.setAttribute('aria-hidden', 'true')
        node.appendChild(tip)
        addHint(doc, node, indentLabels[marker])
        node.addEventListener('pointerdown', onIndentPointerDown)
        node.addEventListener('keydown', onIndentKeyDown)
        node.addEventListener('lostpointercapture', onIndentLostCapture)
        rootEl.appendChild(node)
        view.indents.set(marker, { el: node, tip })
      }
      if (options.indentGuide !== false) {
        const guide = el(doc, 'ddt-ruler__guide')
        guide.hidden = true
        guide.setAttribute('aria-hidden', 'true')
        rootEl.appendChild(guide)
        view.guide = guide
      }
      if (options.indentValueInput !== false) view.edit = createEditBox(rootEl)
    }
    return view
  }

  function buildTicks(view: AxisView): void {
    const length = view.axis === 'horizontal' ? page().width : page().height
    // Zero stands at the start margin, so the ticks are drawn again when that margin moves.
    const origin = margins()[EDGES[view.axis][0]]
    const key = `${length}|${unit}|${origin}`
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
        // Where the text really starts and ends: the handle of a margin stays on the margin, the grey zone reaches the header or footer when that is further.
        const zoneStartPx = Math.max(startPx, mmToRulerPx(bodyReserve.topMm, zoom))
        const zoneEndPx = Math.min(endPx, lengthPx - mmToRulerPx(bodyReserve.bottomMm, zoom))
        view.zoneStart.style.height = `${zoneStartPx}px`
        view.zoneStart.style.top = '0px'
        view.zoneEnd.style.top = `${zoneEndPx}px`
        view.zoneEnd.style.height = `${Math.max(0, lengthPx - zoneEndPx)}px`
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
      renderIndent(view)
    }
  }

  /** Width of the text area, the room the indent markers move in. */
  const contentWidthMm = (): number => contentSizeMm(margins(), page()).width

  function renderIndent(view: AxisView): void {
    if (view.indents.size === 0) return
    const positions = indent ? indentMarkerPositionsMm(indent) : null
    const max = Math.max(0, contentWidthMm() - MIN_INDENT_TEXT_MM)
    for (const [marker, node] of view.indents) {
      node.el.hidden = positions === null
      if (positions === null) continue
      const at = positions[marker]
      node.el.style.left = `${mmToRulerPx(margins().left + at, zoom)}px`
      node.el.setAttribute('aria-valuenow', String(at))
      node.el.setAttribute('aria-valuemax', String(max))
      node.el.setAttribute('aria-valuetext', formatIndent(at, unit))
      node.tip.textContent = `${indentLabels[marker]} ${formatIndent(at, unit)}`
    }
    if (positions === null) {
      closeEdit(false)
      hideGuide()
    } else {
      if (indentDrag) placeGuide(positions[indentDrag.marker])
      if (editing) placeEdit(positions[editing])
    }
  }

  // ---- dashed guide line --------------------------------------------------------------------

  function placeGuide(atMm: number): void {
    const view = horizontalView()
    const guide = view?.guide
    if (!view || !guide) return
    const rulerBottom = view.root.getBoundingClientRect().bottom
    const windowBottom = win.innerHeight
    const areaBottom = options.guideArea ? options.guideArea.getBoundingClientRect().bottom : windowBottom
    guide.style.left = `${mmToRulerPx(margins().left + atMm, zoom)}px`
    guide.style.height = `${Math.max(0, Math.min(areaBottom, windowBottom) - rulerBottom)}px`
    guide.hidden = false
  }

  function hideGuide(): void {
    const guide = horizontalView()?.guide
    if (guide) guide.hidden = true
  }

  // ---- value box (type an exact distance) ---------------------------------------------------

  function createEditBox(parent: HTMLElement): NonNullable<AxisView['edit']> {
    const box = el(doc, 'ddt-ruler__edit')
    box.hidden = true
    const name = el(doc, 'ddt-ruler__edit-name', 'span')
    const input = doc.createElement('input')
    input.className = 'ddt-ruler__edit-input'
    input.type = 'text'
    input.inputMode = 'decimal'
    input.autocomplete = 'off'
    input.spellcheck = false
    const unitText = el(doc, 'ddt-ruler__edit-unit', 'span')
    box.append(name, input, unitText)
    parent.appendChild(box)
    // The box is not part of the page: keys typed in it must not reach the editor's shortcuts.
    input.addEventListener('keydown', (event) => {
      event.stopPropagation()
      if (event.key === 'Enter') {
        event.preventDefault()
        commitEdit()
      } else if (event.key === 'Escape') {
        event.preventDefault()
        closeEdit(true)
      }
    })
    input.addEventListener('input', () => input.removeAttribute('aria-invalid'))
    // A phone keyboard for numbers has no Enter: its ✓ only takes the focus away. So a box opened by a finger or a pen applies its value when
    // the focus just goes (no press, no other control). Every other way of leaving the box cancels.
    input.addEventListener('blur', (event) => {
      const marker = editing
      if (marker === null) return
      const pressing = pointerDown || win.performance.now() - pressedAt < PRESS_MS
      if (!editByTouch || pressing || event.relatedTarget !== null) return closeEdit(false)
      // Decided a moment later: by then it shows whether a frame or the page around this one took the focus, or the editor was taken away.
      win.setTimeout(() => {
        const at = doc.activeElement
        if (editing !== marker || (at === input && doc.hasFocus())) return
        const shown = input.isConnected && horizontalView()?.root.checkVisibility?.() !== false
        if (shown && doc.hasFocus() && at !== input && at?.tagName !== 'IFRAME') commitEdit(true)
        closeEdit(false)
      })
    })
    return { box, input, name, unit: unitText }
  }

  function placeEdit(atMm: number): void {
    const edit = horizontalView()?.edit
    if (!edit) return
    edit.box.style.left = `${mmToRulerPx(margins().left + atMm, zoom)}px`
  }

  /** Opens the value box of `marker`, filled with where it stands now. Does nothing without a paragraph or with the option off. */
  function openEdit(marker: IndentMarker, byTouch = false): void {
    const view = horizontalView()
    const edit = view?.edit
    if (!view || !edit || indent === null || destroyed || drag || indentDrag) return
    const at = indentMarkerPositionsMm(indent)[marker]
    const active = doc.activeElement as HTMLElement | null
    editReturnFocus = active && active !== edit.input ? active : editReturnFocus
    editing = marker
    view.root.dataset.editing = marker
    edit.name.textContent = indentLabels[marker]
    edit.unit.textContent = UNIT_SUFFIX[unit]
    edit.input.value = formatIndentValue(at, unit).replace(/\s*(cm|mm|in|pt|")$/, '')
    editShown = edit.input.value
    editByTouch = byTouch
    pointerDown = false
    pressedAt = -PRESS_MS
    for (const type of PRESS_EVENTS) doc.addEventListener(type, onPressWhileEditing, true)
    edit.input.setAttribute('aria-label', indentLabels[marker])
    edit.input.removeAttribute('aria-invalid')
    edit.box.hidden = false
    placeEdit(at)
    edit.input.focus({ preventScroll: true })
    edit.input.select()
  }

  /**
   * Closes the value box. `giveFocusBack` returns the keyboard focus to where it was (after Enter / Escape); a click elsewhere keeps
   * the focus where the person clicked.
   */
  function closeEdit(giveFocusBack: boolean): void {
    if (editing === null) return
    const view = horizontalView()
    const returnTo = editReturnFocus
    editing = null
    editReturnFocus = null
    for (const type of PRESS_EVENTS) doc.removeEventListener(type, onPressWhileEditing, true)
    if (view) {
      delete view.root.dataset.editing
      if (view.edit) view.edit.box.hidden = true
    }
    if (giveFocusBack && returnTo && returnTo.isConnected) returnTo.focus({ preventScroll: true })
  }

  /** `leaving`: the box has lost the focus already, so it cannot stay open for a correction and the focus is not moved. */
  function commitEdit(leaving = false): void {
    const view = horizontalView()
    const edit = view?.edit
    const marker = editing
    if (!edit || marker === null || indent === null) return
    // The value shown is rounded to the unit: writing it back untouched could move the paragraph.
    if (leaving && edit.input.value === editShown) return
    const wanted = parseIndentValue(edit.input.value, unit)
    if (wanted === null) {
      if (!leaving) edit.input.setAttribute('aria-invalid', 'true')
      return
    }
    const next = resolveIndentMove({
      marker,
      startMm: indent,
      deltaMm: wanted - indentMarkerPositionsMm(indent)[marker],
      contentWidthMm: contentWidthMm(),
      stepMm: 0,
    })
    closeEdit(!leaving)
    if (paragraphIndentEqual(next, indent)) return
    showIndent(next)
    reportIndent(next, true)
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
    if (destroyed || drag || indentDrag || event.button !== 0 || event.isPrimary === false) return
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
    if (destroyed || drag || indentDrag) return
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

  // ---- paragraph indent markers -----------------------------------------------------------

  const horizontalView = (): AxisView | undefined => views.find((v) => v.axis === 'horizontal')

  function markerOf(node: HTMLElement): IndentMarker | null {
    const marker = node.dataset.marker as IndentMarker | undefined
    return marker && INDENT_MARKERS.includes(marker) ? marker : null
  }

  function reportIndent(next: ParagraphIndentMm, final: boolean): void {
    options.onIndentChange?.({ ...next }, final)
  }

  function showIndent(next: ParagraphIndentMm): void {
    indent = next
    const view = horizontalView()
    if (view) renderIndent(view)
  }

  function onIndentPointerDown(event: PointerEvent): void {
    if (destroyed || drag || indentDrag || indent === null || event.button !== 0 || event.isPrimary === false) return
    const node = event.currentTarget as HTMLElement
    const marker = markerOf(node)
    const view = horizontalView()
    if (!marker || !view) return
    // No focus change: the text keeps the caret, so typing goes on right after the drag.
    event.preventDefault()
    closeEdit(false)
    try {
      node.setPointerCapture(event.pointerId)
    } catch {
      // Not supported / pointer already gone: the window listeners below still end the drag.
    }
    indentDrag = {
      marker,
      el: node,
      pointerId: event.pointerId,
      startOffset: coordOf(view, event),
      startIndent: { ...indent },
      lastReported: { ...indent },
      moved: false,
    }
    node.dataset.dragging = ''
    view.root.dataset.dragging = ''
    placeGuide(indentMarkerPositionsMm(indent)[marker])
    win.addEventListener('pointermove', onIndentPointerMove)
    win.addEventListener('pointerup', onIndentPointerUp)
    win.addEventListener('pointercancel', onIndentPointerCancel)
    doc.addEventListener('keydown', onIndentDocKeyDown, true)
  }

  function onIndentPointerMove(event: PointerEvent): void {
    const d = indentDrag
    const view = horizontalView()
    if (!d || !view || event.pointerId !== d.pointerId) return
    const next = resolveIndentMove({
      marker: d.marker,
      startMm: d.startIndent,
      deltaMm: dragDeltaPxToMm(coordOf(view, event) - d.startOffset, zoom),
      contentWidthMm: contentWidthMm(),
      stepMm: event.altKey ? 0.1 : 0.5,
    })
    if (indent && !paragraphIndentEqual(next, indent)) showIndent(next)
    if (!paragraphIndentEqual(next, d.lastReported)) {
      d.lastReported = next
      d.moved = true
      reportIndent(next, false)
    }
  }

  /** Ends the drag; `commit` reports the result, otherwise the start indent is restored. */
  function endIndentDrag(commit: boolean): void {
    const d = indentDrag
    if (!d) return
    indentDrag = null // first, so the lostpointercapture fired by the release below is ignored
    win.removeEventListener('pointermove', onIndentPointerMove)
    win.removeEventListener('pointerup', onIndentPointerUp)
    win.removeEventListener('pointercancel', onIndentPointerCancel)
    doc.removeEventListener('keydown', onIndentDocKeyDown, true)
    delete d.el.dataset.dragging
    hideGuide()
    const view = horizontalView()
    if (view) delete view.root.dataset.dragging
    try {
      if (d.el.hasPointerCapture(d.pointerId)) d.el.releasePointerCapture(d.pointerId)
    } catch {
      // ignore
    }
    if (commit) {
      if (d.moved && indent) reportIndent(indent, true)
    } else {
      showIndent({ ...d.startIndent })
      if (d.moved) reportIndent(d.startIndent, true)
    }
  }

  function onIndentPointerUp(event: PointerEvent): void {
    const d = indentDrag
    if (!d || event.pointerId !== d.pointerId) return
    endIndentDrag(true)
    // A click that moved nothing opens the box to type the distance.
    if (!d.moved && options.indentValueInput !== false) openEdit(d.marker, event.pointerType === 'touch' || event.pointerType === 'pen')
  }

  function onIndentPointerCancel(event: PointerEvent): void {
    if (indentDrag && event.pointerId === indentDrag.pointerId) endIndentDrag(false)
  }

  function onIndentLostCapture(event: PointerEvent): void {
    if (indentDrag && event.pointerId === indentDrag.pointerId) endIndentDrag(true)
  }

  function onIndentDocKeyDown(event: KeyboardEvent): void {
    if (indentDrag && event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      endIndentDrag(false)
    }
  }

  function onIndentKeyDown(event: KeyboardEvent): void {
    if (destroyed || drag || indentDrag || indent === null) return
    const marker = markerOf(event.currentTarget as HTMLElement)
    if (!marker) return
    if (event.key === 'Enter') {
      event.preventDefault()
      openEdit(marker)
      return
    }
    const move = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
    if (move === 0) return
    event.preventDefault()
    const next = resolveIndentMove({
      marker,
      startMm: indent,
      deltaMm: move * (event.shiftKey ? KEYBOARD_BIG_STEP_MM : INDENT_KEYBOARD_STEP_MM),
      contentWidthMm: contentWidthMm(),
      stepMm: 0,
    })
    if (paragraphIndentEqual(next, indent)) return
    showIndent(next)
    reportIndent(next, true)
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
    setBodyReserve(next) {
      if (destroyed) return
      const clean = { topMm: Math.max(0, Number(next.topMm) || 0), bottomMm: Math.max(0, Number(next.bottomMm) || 0) }
      if (clean.topMm === bodyReserve.topMm && clean.bottomMm === bodyReserve.bottomMm) return
      bodyReserve = clean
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
    setIndent(next) {
      if (destroyed || indentDrag) return
      closeEdit(false)
      indent = next ? normalizeParagraphIndent(next) : null
      const view = horizontalView()
      if (view) renderIndent(view)
    },
    getMargins() {
      return { ...margins() }
    },
    destroy() {
      if (destroyed) return
      closeEdit(false)
      if (indentDrag) {
        const d = indentDrag
        indentDrag = null
        win.removeEventListener('pointermove', onIndentPointerMove)
        win.removeEventListener('pointerup', onIndentPointerUp)
        win.removeEventListener('pointercancel', onIndentPointerCancel)
        doc.removeEventListener('keydown', onIndentDocKeyDown, true)
        try {
          d.el.releasePointerCapture(d.pointerId)
        } catch {
          // ignore
        }
      }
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
