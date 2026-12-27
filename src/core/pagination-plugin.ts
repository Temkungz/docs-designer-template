import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { DOMSerializer, type Node as PMNode } from '@tiptap/pm/model'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { computePageBreaks, type LayoutUnit, type PageMetricsPx } from '../spec/index.js'
import { handleDeleteKey, handleHorizontalKey, handleLineBoundaryKey, handleVerticalKey } from './caret-nav.js'
import { measureDocument, type SplitRow } from './measure.js'
import { quoteParts } from './quote-cut.js'
import { createTallCaret } from './tall-caret.js'

interface ResolvedBreak {
  pos: number
  kind: 'block' | 'line' | 'row'
  columns: number
  spacer: number
  page: number
  /** Index of the measured unit the break belongs to. */
  unit: number
  /** '' for the document; the cell, for a break inside a split table row (cells run over the pages side by side). */
  flow: string
  /** How far below the page top a break inside a cell ends: the cell's padding and border. */
  inset: number
  /** In a group of rows tied by merged cells: the row the cell starts in. Breaks of a lower row depend on the rows above it. */
  row?: number
  /** Height of the header rows of a table that repeats them, drawn below the spacer at the top of the new page (0: none). */
  repeat: number
  /** Document positions of those header rows. */
  header?: number[]
  /**
   * For a break inside a cell of a split row of such a table: the height of the strip left under the spacer, at the top of the page, for the
   * header rows (the part of the cell on that page starts below it). 0: none. The strip is empty, except in `host`.
   */
  gap: number
  /** The one break of a page in a split row that draws the copy of the header rows, over the strip (all of them have the strip). */
  host: boolean
}

/** Attributes for a table with a split row (hides its borders between the pages, marks it for printing) and for that row. */
interface SplitMark {
  from: number
  to: number
  attrs: Record<string, string>
}

/** A line that closes a split row at the bottom of a page, or opens it at the top of the next. Coordinates of the editable area. */
export interface RowCut {
  left: number
  top: number
  width: number
  border: string
}

interface PaginationState {
  breaks: ResolvedBreak[]
  /** The marks (clips, pins, split-row attributes) the decorations were built with, to build them again when only `upstream` changes. */
  marks: SplitMark[]
  deco: DecorationSet
  version: number
  /**
   * The position of an in-paragraph page break where the caret is drawn at the END of the line before it (after a click on that line),
   * instead of at the start of the next line. One position stands for both places and the browser keeps no record of which one was
   * meant once ProseMirror has written the selection back, so it is remembered here until the selection moves.
   */
  upstream: number | null
}

export const paginationKey = new PluginKey<PaginationState>('ddtPagination')

export interface PaginationOptions {
  getMetrics: () => PageMetricsPx
  onPages: (pageCount: number) => void
  /** Read on every layout, it is part of the page layout. */
  widowControl: () => boolean
  /** Where split table rows are cut by a page boundary, so the borders can be drawn there. */
  onRowCuts: (cuts: RowCut[]) => void
  /**
   * Read on every layout. On (`tallLineOverflow: 'clip'`, the default of the editor): a line is never taller than the content area of a
   * page, and what its glyphs draw beyond the sheet is cut off. Off: a line taller than a page runs over the page edge.
   */
  tallLines: () => boolean
  /** Read on every layout. Off: a table never draws its header rows again on the next page, whatever the table says (`repeatTableHeaders: false`). */
  repeatHeaders: () => boolean
}

/**
 * Spacer heights go in quarter pixels. An engine stores a height in steps of 1/64 px (1/60 in Firefox) and drops the rest, which adds up
 * over hundreds of pages; a quarter pixel is exact in both, so what is written is what is laid out.
 */
const quarterPx = (px: number): number => Math.max(0, Math.round(px * 4) / 4)

function widgetFor(b: ResolvedBreak, upstream: number | null, sideOverride?: number, rows: PMNode[] = []): Decoration {
  // The height is part of the key: ProseMirror keeps the old element for a key it has already drawn.
  // Side 1 puts the caret before the widget (end of the line above it), -1 after it (start of the line below).
  const side = sideOverride ?? (b.kind === 'line' && upstream === b.pos ? 1 : -1)
  const key = `ddt-${b.kind}-${b.page}-${b.flow}-${b.spacer * 4}-${side}${b.kind === 'line' && b.gap > 0 ? `-${gapKey(b, rows)}` : ''}`
  return Decoration.widget(
    b.pos,
    (view) => {
      const doc = view.dom.ownerDocument
      const mark = (el: HTMLElement): void => {
        el.setAttribute('data-ddt-page', String(b.page))
        if (b.inset) el.setAttribute('data-ddt-inset', String(b.inset))
      }
      if (b.kind === 'row') {
        const tr = doc.createElement('tr')
        tr.className = 'ddt-pagebreak'
        tr.setAttribute('contenteditable', 'false')
        mark(tr)
        const td = doc.createElement('td')
        td.colSpan = b.columns
        td.style.height = `${b.spacer}px`
        td.style.padding = '0'
        td.style.border = '0'
        tr.appendChild(td)
        tr.style.height = `${b.spacer}px`
        return tr
      }
      if (b.kind === 'line') {
        // Inline wrapper: keeps the paragraph ONE block so the line before the break is still justified.
        // The 100%-wide inline-block is an atomic inline, so the browser may break the line before it by itself; it then takes its own line.
        // No invisible character is needed (and none leaks into selections, copy or the PDF text layer).
        const wrap = doc.createElement('span')
        wrap.className = 'ddt-pb-line'
        wrap.setAttribute('contenteditable', 'false')
        // with a strip for the header rows under it: one box that holds both, so the strip is not made taller by the font of the paragraph
        if (b.gap > 0) wrap.setAttribute('data-ddt-gap', '')
        const fill = doc.createElement('span')
        fill.className = 'ddt-pagebreak ddt-pb-fill'
        mark(fill)
        fill.style.height = `${b.spacer}px`
        wrap.appendChild(fill)
        if (b.gap > 0) wrap.appendChild(gapElement(view, b, rows, true))
        return wrap
      }
      const el = doc.createElement('div')
      el.className = 'ddt-pagebreak'
      el.setAttribute('contenteditable', 'false')
      mark(el)
      el.style.height = `${b.spacer}px`
      return el
    },
    // No marks around the widget: inside a large font-size span, the span's own line height would make the spacer's line taller than
    // the spacer and push the rest of the paragraph down.
    { side, key, ignoreSelection: true, marks: [] },
  )
}

/** The key part of a strip for header rows: its height and what the copy in it looks like (a change of the rows' text or format draws it again). */
function gapKey(b: ResolvedBreak, rows: PMNode[]): string {
  if (!b.host) return `g${b.gap * 4}`
  const sig = JSON.stringify(rows.map((r) => r.toJSON()))
  let hash = 5381
  for (let i = 0; i < sig.length; i++) hash = ((hash << 5) + hash + sig.charCodeAt(i)) | 0
  return `g${b.gap * 4}-${b.inset}-${hash}`
}

/**
 * The strip that a split row leaves under a page break for the header rows of its table, in one cell. Where `host` is set it holds the
 * copy of the header rows: a table of its own, as wide as the real one, that stands over the strip from the page top (the cells of the
 * row run under it side by side, and the copy does not depend on how the columns of the row and of the header match). `placeCopies`
 * gives it its place once it is in the page. It is not part of the document: nothing in it can be reached.
 */
function gapElement(view: EditorView, b: ResolvedBreak, rows: PMNode[], inline: boolean): HTMLElement {
  const doc = view.dom.ownerDocument
  const gap = doc.createElement(inline ? 'span' : 'div')
  gap.className = 'ddt-rh-gap'
  gap.setAttribute('contenteditable', 'false')
  gap.setAttribute('data-ddt-gap-page', String(b.page))
  gap.style.height = `${b.gap}px`
  if (!b.host || !rows.length) return gap
  const float = doc.createElement('div')
  float.className = 'ddt-rh-float'
  float.setAttribute('aria-hidden', 'true')
  // the strip starts below the cell's padding and border, the copy starts at the page top
  float.style.top = `${-b.inset}px`
  const table = doc.createElement('table')
  const body = doc.createElement('tbody')
  for (const row of rows) {
    let tr: HTMLElement
    try {
      tr = DOMSerializer.fromSchema(view.state.schema).serializeNode(row, { document: doc }) as HTMLElement
    } catch {
      tr = doc.createElement('tr')
    }
    tr.className = 'ddt-repeat-head'
    body.appendChild(tr)
  }
  table.appendChild(body)
  float.appendChild(table)
  gap.appendChild(float)
  return gap
}

/** Puts the copies of the header rows over the strips of split rows: as wide as the table, starting at its left edge, with its column widths. */
function placeCopies(view: EditorView, scale: number, onlyNew = false): void {
  for (const float of Array.from(view.dom.querySelectorAll<HTMLElement>(onlyNew ? '.ddt-rh-float:not([data-ddt-placed])' : '.ddt-rh-float'))) {
    float.setAttribute('data-ddt-placed', '')
    const gap = float.parentElement
    const real = gap?.closest('td,th')?.closest('table')
    const copy = float.querySelector('table')
    if (!gap || !real || !copy) continue
    const g = gap.getBoundingClientRect()
    const t = real.getBoundingClientRect()
    float.style.left = `${(t.left - g.left) / scale}px`
    float.style.width = `${t.width / scale}px`
    copy.querySelector(':scope > colgroup')?.remove()
    const cols = real.querySelector(':scope > colgroup')
    if (cols) copy.insertBefore(cols.cloneNode(true), copy.firstChild)
  }
}

/**
 * A copy of one header row of a table, drawn under the page break that continues the table on a new page. It is a row of the table
 * (so it has the width of the columns and prints on the new sheet), but it is not part of the document: nothing in it can be reached.
 * The key holds what the row looks like, so a change of its text or formatting draws it again.
 */
function headerCopyFor(b: ResolvedBreak, row: PMNode, index: number, count: number): Decoration {
  const sig = JSON.stringify(row.toJSON())
  let hash = 5381
  for (let i = 0; i < sig.length; i++) hash = ((hash << 5) + hash + sig.charCodeAt(i)) | 0
  const key = `ddt-head-${b.page}-${index}-${b.repeat * 4}-${hash}`
  return Decoration.widget(
    b.pos,
    (view) => {
      const doc = view.dom.ownerDocument
      let tr: HTMLElement
      try {
        tr = DOMSerializer.fromSchema(view.state.schema).serializeNode(row, { document: doc }) as HTMLElement
      } catch {
        tr = doc.createElement('tr')
      }
      tr.className = 'ddt-repeat-head'
      tr.setAttribute('contenteditable', 'false')
      tr.setAttribute('aria-hidden', 'true')
      tr.setAttribute('data-ddt-repeat-page', String(b.page))
      if (index === count - 1) tr.setAttribute('data-ddt-repeat-last', '')
      return tr
    },
    { side: index - count, key, ignoreSelection: true, marks: [], stopEvent: () => true },
  )
}

function buildDeco(
  doc: Parameters<typeof DecorationSet.create>[0],
  breaks: ResolvedBreak[],
  marks: SplitMark[] = [],
  upstream: number | null = null,
): DecorationSet {
  if (!breaks.length && !marks.length) return DecorationSet.empty
  const widgets: Decoration[] = []
  for (const b of breaks) {
    const rows = b.repeat > 0 || b.gap > 0 ? (b.header ?? []).flatMap((pos) => { const row = doc.nodeAt(pos); return row ? [row] : [] }) : []
    if (b.gap > 0) {
      // inside a cell of a split row: the strip for the header rows follows the spacer (a block break: a widget of its own)
      if (b.kind === 'block') {
        widgets.push(widgetFor(b, upstream, -2))
        widgets.push(Decoration.widget(b.pos, (view) => gapElement(view, b, rows, false), { side: -1, key: `ddt-gap-${b.page}-${b.flow}-${gapKey(b, rows)}`, ignoreSelection: true, marks: [], stopEvent: () => true }))
      } else widgets.push(widgetFor(b, upstream, undefined, rows))
      continue
    }
    // the spacer goes before its copies of the header rows (a widget with the lower `side` at one position comes first)
    widgets.push(widgetFor(b, upstream, rows.length ? -rows.length - 1 : undefined))
    rows.forEach((row, i) => widgets.push(headerCopyFor(b, row, i, rows.length)))
  }
  return DecorationSet.create(doc, [...widgets, ...marks.map((m) => Decoration.node(m.from, m.to, m.attrs))])
}

/**
 * A click on the line above an in-paragraph page break, at the position where that line ends and the next one starts, must leave the
 * caret at the end of the line that was clicked, not jump to the start of the next one (which can be a page further down). The browser
 * puts it there, but ProseMirror writes the selection back after the break's widget. Remember the side for as long as the selection
 * stays. It is worked out on mouse down, before the selection moves and the page scrolls to the new caret.
 */
function rememberClickSide(view: EditorView, event: MouseEvent): void {
  const st = paginationKey.getState(view.state)
  // not while a Thai/IME word is being composed (the widget must not be made again under it); not a context menu click (Ctrl+click on a Mac)
  if (!st || event.button !== 0 || event.ctrlKey || view.composing) return
  let upstream: number | null = null
  const at = view.posAtCoords({ left: event.clientX, top: event.clientY })
  if (at && !event.shiftKey) {
    for (const wrap of Array.from(view.dom.querySelectorAll<HTMLElement>('.ddt-pb-line'))) {
      const parent = wrap.parentNode
      if (!parent) continue
      try {
        if (view.posAtDOM(parent, Array.prototype.indexOf.call(parent.childNodes, wrap)) !== at.pos) continue
      } catch {
        continue
      }
      if (event.clientY < wrap.getBoundingClientRect().top) upstream = at.pos
      break
    }
  }
  if (upstream === st.upstream) return
  view.dispatch(view.state.tr.setMeta(paginationKey, { upstream }).setMeta('addToHistory', false))
}

/**
 * Which side of an in-paragraph page break the browser has put the caret on, before ProseMirror writes the selection back.
 * A key that takes the caret to the break (End on the last line of a page, an arrow key) leaves it at the end of the line above, and
 * the browser draws it there; ProseMirror then writes the same position after the break's widget, which is the start of the line below
 * (and a page further down). Read while the selection transaction is being made, the DOM selection is still the browser's own.
 * Returns the side, or null when it cannot be told (the DOM selection is not at the break, e.g. the selection was set by code).
 */
function nativeSide(view: EditorView, head: number): 'up' | 'down' | null {
  if (view.composing) return null
  const root = view.root as Document & { getSelection?: () => Selection | null }
  const sel = root.getSelection?.() ?? view.dom.ownerDocument.getSelection()
  if (!sel || !sel.isCollapsed || !sel.focusNode || !view.dom.contains(sel.focusNode)) return null
  try {
    if (view.posAtDOM(sel.focusNode, sel.focusOffset) !== head) return null
    for (const wrap of Array.from(view.dom.querySelectorAll<HTMLElement>('.ddt-pb-line'))) {
      const parent = wrap.parentNode
      if (!parent) continue
      const index = Array.prototype.indexOf.call(parent.childNodes, wrap)
      if (view.posAtDOM(parent, index) !== head) continue
      const here = view.dom.ownerDocument.createRange()
      here.setStart(parent, index)
      here.collapse(true)
      // -1: before the widget (end of the line above), 0: right at it, 1: after it
      return here.comparePoint(sel.focusNode, sel.focusOffset) > 0 ? 'down' : 'up'
    }
  } catch {
    return null
  }
  return null
}

/**
 * The rows of a split group of rows tied by merged cells keep the height the page breaks were computed for. Left to the browser, a tall
 * merged cell would hand its extra height to every row it covers, and a cell in a lower row would no longer be where its breaks are.
 */
function pinRows(
  doc: Parameters<typeof DecorationSet.create>[0],
  rows: readonly SplitRow[],
  groups: readonly { unitIndex: number; heights: number[] }[],
  cutUnits: ReadonlySet<number>,
): SplitMark[] {
  const marks: SplitMark[] = []
  for (const g of groups) {
    // a group that no page break runs through is laid out by the browser as it is
    if (!cutUnits.has(g.unitIndex)) continue
    const row = rows.find((r) => r.unitIndex === g.unitIndex)
    if (!row) continue
    row.rowPositions.forEach((pos, i) => {
      const node = doc.nodeAt(pos)
      const height = g.heights[i]
      if (node && height !== undefined) marks.push({ from: pos, to: pos + node.nodeSize, attrs: { 'data-ddt-pin': '', style: `height:${Math.ceil(height * 4) / 4}px` } })
    })
  }
  return marks
}

/**
 * The heights of a group are worked out from line rectangles, which count a little more than the last row needs (the half border of
 * the collapsed lines, rounding). Trims the pin of the last row of each group to what its cells need, so the table ends where its
 * last line does and what follows it is not pushed down. Returns true when a pin changed.
 */
function trimPins(view: EditorView, rows: readonly SplitRow[], pins: SplitMark[], scale: number): boolean {
  let changed = false
  for (const group of rows) {
    const n = group.rowPositions.length
    const lastPos = group.rowPositions[n - 1]
    if (n < 2 || lastPos === undefined) continue
    const pin = pins.find((m) => m.from === lastPos)
    const lastRow = view.nodeDOM(lastPos)
    if (!pin || !(lastRow instanceof HTMLElement)) continue
    const pinned = parseFloat(String(pin.attrs?.style ?? '').replace('height:', ''))
    let needed = 0
    group.rowPositions.forEach((pos, i) => {
      const tr = view.nodeDOM(pos)
      if (!(tr instanceof HTMLElement)) return
      for (const cell of Array.from(tr.children) as HTMLElement[]) {
        // the cells that end in the last row: those of that row and the merged cells that reach it
        if (i + Math.max(1, (cell as HTMLTableCellElement).rowSpan || 1) - 1 < n - 1) continue
        const content = Array.from(cell.children).filter((c) => !c.classList.contains('ddt-pagebreak')).pop()
        if (!content) continue
        const style = getComputedStyle(cell)
        const bottom = content.getBoundingClientRect().bottom + (parseFloat(style.paddingBottom) + parseFloat(style.borderBottomWidth) / 2) * scale
        needed = Math.max(needed, (bottom - lastRow.getBoundingClientRect().top) / scale)
      }
    })
    if (needed > 0 && Number.isFinite(pinned) && pinned > needed + 0.3) {
      pin.attrs = { ...pin.attrs, style: `height:${Math.ceil(needed * 4) / 4}px` }
      changed = true
    }
  }
  return changed
}

/**
 * A row split over pages is one box, so its borders would run through the page margins and the gap between pages.
 * Returns the marks that hide that part of each table, and the lines that close and open the row on either side of it.
 */
function cutSplitRows(
  view: EditorView,
  rows: readonly SplitRow[],
  metrics: PageMetricsPx,
  originY: number,
  scale: number,
): { marks: SplitMark[]; cuts: RowCut[] } {
  const bands = new Map<number, [number, number][]>()
  const cuts: RowCut[] = []
  const marks: SplitMark[] = []
  if (!rows.length) return { marks, cuts }
  const domRect = view.dom.getBoundingClientRect()
  for (const { tablePos, rowPos, rowPositions } of rows) {
    const row = view.nodeDOM(rowPos) as HTMLElement | null
    // the last row of a group of rows tied by merged cells ends the box
    const lastRow = (view.nodeDOM(rowPositions[rowPositions.length - 1] ?? rowPos) as HTMLElement | null) ?? row
    const table = view.nodeDOM(tablePos) as HTMLElement | null
    if (!(row instanceof HTMLElement) || !(lastRow instanceof HTMLElement) || !(table instanceof HTMLElement)) continue
    const rowRect = row.getBoundingClientRect()
    const tableRect = table.getBoundingClientRect()
    const top = (rowRect.top - originY) / scale
    const bottom = (lastRow.getBoundingClientRect().bottom - originY) / scale
    const tableTop = (tableRect.top - originY) / scale
    const cell = row.querySelector('td,th')
    const style = cell ? view.dom.ownerDocument.defaultView?.getComputedStyle(cell) : null
    const border = style ? `${style.borderBottomWidth} ${style.borderBottomStyle} ${style.borderBottomColor}` : '1px solid #444'
    const left = (tableRect.left - domRect.left) / scale
    const width = tableRect.width / scale
    const zero = (originY - domRect.top) / scale
    let cutHere = false
    for (let page = Math.max(0, Math.floor(top / metrics.pitch)); (page + 1) * metrics.pitch < bottom; page++) {
      const end = page * metrics.pitch + metrics.contentHeight
      const next = (page + 1) * metrics.pitch
      if (end <= top) continue
      cutHere = true
      const list = bands.get(tablePos) ?? []
      list.push([end - tableTop, next - tableTop])
      bands.set(tablePos, list)
      cuts.push({ left, width, border, top: zero + end - 1 }, { left, width, border, top: zero + next })
    }
    if (!cutHere) continue
    const node = view.state.doc.nodeAt(rowPos)
    if (node) marks.push({ from: rowPos, to: rowPos + node.nodeSize, attrs: { 'data-ddt-split-row': '' } })
  }
  for (const [tablePos, list] of bands) {
    const node = view.state.doc.nodeAt(tablePos)
    if (!node) continue
    const stops = list
      .sort((a, b) => a[0] - b[0])
      .map(([a, b]) => `#000 ${a}px,transparent ${a}px,transparent ${b}px,#000 ${b}px`)
      .join(',')
    const image = `linear-gradient(to bottom,${stops})`
    const attrs = { 'data-ddt-split': '', style: `-webkit-mask-image:${image};mask-image:${image}` }
    marks.push({ from: tablePos, to: tablePos + node.nodeSize, attrs })
  }
  return { marks, cuts }
}

/**
 * A line that is taller than the content area of a page is drawn with its glyphs beyond its box (the box is limited to the content
 * area). What they draw outside the paper (the gap between two sheets, or the next sheet) is cut off: the text block gets a clip
 * path made of the sheets it is on. Coordinates are in the block's own pixels, from its top edge; the clip is wide enough on both
 * sides not to touch the sides of the text. The paper is the range from the top margin of a page to its bottom edge.
 */
function clipToPaper(view: EditorView, blocks: readonly number[], metrics: PageMetricsPx, originY: number, scale: number): SplitMark[] {
  const marks: SplitMark[] = []
  const wide = 10000
  for (const pos of blocks) {
    const el = view.nodeDOM(pos)
    const node = view.state.doc.nodeAt(pos)
    if (!(el instanceof HTMLElement) || !node) continue
    const rect = el.getBoundingClientRect()
    const top = (rect.top - originY) / scale
    const bottom = (rect.bottom - originY) / scale
    // only the sheets the block itself stands on: what the glyphs or the caret draw beyond them (the caret of a 400pt font is taller
    // than a small page) is cut at the paper edge, it never shows on the sheet before or after
    const sheetOf = (y: number): number => Math.max(0, Math.floor((y + metrics.marginTop) / metrics.pitch))
    const first = sheetOf(top + 0.5)
    const last = Math.max(first, sheetOf(bottom - 0.5))
    const bands: [number, number][] = []
    for (let page = first; page <= last; page++) {
      const sheetTop = page * metrics.pitch - metrics.marginTop
      bands.push([sheetTop - top, sheetTop + metrics.pageHeight - top])
    }
    const round = (n: number): number => Math.round(n * 100) / 100
    const points = bands.flatMap(([a, b]) => [
      `-${wide}px ${round(a)}px`,
      `calc(100% + ${wide}px) ${round(a)}px`,
      `calc(100% + ${wide}px) ${round(b)}px`,
      `-${wide}px ${round(b)}px`,
    ])
    marks.push({ from: pos, to: pos + node.nodeSize, attrs: { 'data-ddt-clip': '', style: `clip-path:polygon(${points.join(',')})` } })
  }
  return marks
}

/** Quotes that go over pages: everything of them outside the parts beside their text is cut off (see quote-cut.ts). */
function cutQuotes(view: EditorView, metrics: PageMetricsPx, originY: number, scale: number): SplitMark[] {
  const marks: SplitMark[] = []
  const wide = 10000
  const round = (n: number): number => Math.round(n * 100) / 100
  view.state.doc.descendants((node, pos) => {
    if (node.type.name !== 'blockquote') return !node.isTextblock
    const el = view.nodeDOM(pos)
    if (!(el instanceof HTMLElement)) return true
    const parts = quoteParts(el, originY, scale, metrics.pitch, metrics.contentHeight)
    if (!parts.length) return true
    const top = (el.getBoundingClientRect().top - originY) / scale
    const points = parts.flatMap((part, i) => {
      // open above the first part and below the last one: nothing of the quote is cut there
      const a = i === 0 ? -wide : round(part.from - top)
      const b = i === parts.length - 1 ? round(part.to - top) + wide : round(part.to - top)
      return [`-${wide}px ${a}px`, `calc(100% + ${wide}px) ${a}px`, `calc(100% + ${wide}px) ${b}px`, `-${wide}px ${b}px`]
    })
    marks.push({ from: pos, to: pos + node.nodeSize, attrs: { 'data-ddt-cut': '', style: `clip-path:polygon(${points.join(',')})` } })
    return true
  })
  return marks
}

export interface PaginationController {
  /** Re-measure and re-paginate synchronously. */
  flush(): void
  /** Schedule a re-pagination on the next animation frame. */
  schedule(): void
}

const controllers = new WeakMap<EditorView, PaginationController>()
export function getPaginationController(view: EditorView): PaginationController | undefined {
  return controllers.get(view)
}

/** Ask the plugin to re-paginate (e.g. after a layout change). */
export function requestRelayout(view: EditorView): void {
  view.dispatch(view.state.tr.setMeta(paginationKey, { relayout: true }).setMeta('addToHistory', false))
}

export const Pagination = Extension.create<PaginationOptions>({
  name: 'ddtPagination',

  addOptions() {
    return {
      getMetrics: () => {
        throw new Error('Pagination: getMetrics not configured')
      },
      onPages: () => {},
      widowControl: () => true,
      onRowCuts: () => {},
      tallLines: () => true,
      repeatHeaders: () => true,
    }
  },

  addProseMirrorPlugins() {
    const options = this.options
    // The view of this editor, for the one thing a state update needs from the DOM: where the browser has put the caret (see nativeSide).
    let liveView: EditorView | null = null
    return [
      new Plugin<PaginationState>({
        key: paginationKey,
        state: {
          init: () => ({ breaks: [], marks: [], deco: DecorationSet.empty, version: 0, upstream: null }),
          apply(tr, value) {
            const meta = tr.getMeta(paginationKey) as
              | { breaks?: ResolvedBreak[]; marks?: SplitMark[]; relayout?: boolean; upstream?: number | null }
              | undefined
            const sel = tr.selection
            // the remembered side only holds while the caret stays exactly there
            const still = (up: number | null): number | null => (up !== null && sel.empty && sel.head === up ? up : null)
            // The mouse press remembers the side before the browser has moved the caret (that happens on release), so a
            // transaction that does not set the selection (a new layout, a scroll) must not forget it yet.
            const kept = (up: number | null): number | null => (up !== null && !tr.selectionSet && !tr.docChanged ? up : still(up))
            if (meta?.breaks) {
              const marks = meta.marks ?? []
              let upstream = kept(value.upstream)
              // a new layout that has no line break there any more (the margins changed, a line was added above) ends it too
              if (upstream !== null && meta.breaks.length && !meta.breaks.some((b) => b.kind === 'line' && b.pos === upstream)) upstream = null
              return { breaks: meta.breaks, marks, deco: buildDeco(tr.doc, meta.breaks, marks, upstream), version: value.version, upstream }
            }
            if (meta && meta.upstream !== undefined && !tr.docChanged) {
              const upstream = meta.upstream
              return { ...value, upstream, deco: buildDeco(tr.doc, value.breaks, value.marks, upstream) }
            }
            const version = meta?.relayout ? value.version + 1 : value.version
            if (tr.docChanged) {
              // The positions follow the edit until the next layout puts the breaks where they belong. They are kept as the widgets
              // keep theirs (a widget before its position stays before what is typed there; the one the caret stands at the end of, after it),
              // because a mouse press can rebuild the decorations from them before that layout has run.
              const mapped = {
                breaks: value.breaks.map((b) => ({ ...b, pos: tr.mapping.map(b.pos, b.kind === 'line' && value.upstream === b.pos ? 1 : -1), ...(b.header ? { header: b.header.map((p) => tr.mapping.map(p, 1)) } : {}) })),
                marks: value.marks.map((m) => ({ ...m, from: tr.mapping.map(m.from, 1), to: tr.mapping.map(m.to, -1) })),
                version,
              }
              if (value.upstream === null) return { ...value, ...mapped, deco: value.deco.map(tr.mapping, tr.doc) }
              return { ...value, ...mapped, deco: value.deco.map(tr.mapping, tr.doc), upstream: still(tr.mapping.map(value.upstream)) }
            }
            // The caret was moved by a key (or the pointer) to a page break: it stays on the side the browser put it on.
            if (tr.selectionSet && sel.empty && liveView && value.breaks.some((b) => b.kind === 'line' && b.pos === sel.head)) {
              const side = nativeSide(liveView, sel.head)
              if (side) {
                const upstream = side === 'up' ? sel.head : null
                if (upstream === value.upstream) return version === value.version ? value : { ...value, version }
                return { ...value, version, upstream, deco: buildDeco(tr.doc, value.breaks, value.marks, upstream) }
              }
            }
            if (value.upstream !== null && kept(value.upstream) === null) {
              return { ...value, version, upstream: null, deco: buildDeco(tr.doc, value.breaks, value.marks, null) }
            }
            return version === value.version ? value : { ...value, version }
          },
        },
        props: {
          decorations: (state) => paginationKey.getState(state)?.deco ?? DecorationSet.empty,
          handleDOMEvents: {
            mousedown: (view, event) => {
              rememberClickSide(view, event)
              return false
            },
          },
          handleKeyDown: (view, event) =>
            handleDeleteKey(view, event) ||
            handleHorizontalKey(view, event) ||
            handleLineBoundaryKey(view, event, paginationKey.getState(view.state)?.upstream ?? null) ||
            handleVerticalKey(view, event, (tr, upstream) => tr.setMeta(paginationKey, { upstream }).setMeta('addToHistory', false)),
        },
        view(view) {
          liveView = view
          let raf = 0
          let destroyed = false
          let lastPages = -1
          let lastScale = 1
          let lastVersion = -1
          let lastDoc = view.state.doc
          let deferredForPrint = false

          const run = (): void => {
            raf = 0
            if (destroyed) return
            const win = view.dom.ownerDocument.defaultView
            if (!win || !view.dom.isConnected) return
            if (view.composing) {
              // Never rewrite the DOM in the middle of IME composition (Thai input); retry right after.
              view.dom.addEventListener('compositionend', () => schedule(), { once: true })
              return
            }
            // While the page is in print media (print preview, or a script that switched the media), the layout belongs to
            // the printer: the paper is as wide as the viewport, not as the page, and the page-break spacers are collapsed.
            // Measuring then would move the breaks to the wrong places, so keep the layout made on screen and measure
            // again when the media changes back. The very first layout is still made, so a document created in print media
            // (server side PDF) gets its breaks.
            if (lastPages !== -1 && win.matchMedia?.('print').matches) {
              deferredForPrint = true
              return
            }
            deferredForPrint = false
            const st = paginationKey.getState(view.state)
            if (st && st.breaks.length) {
              view.dispatch(view.state.tr.setMeta(paginationKey, { breaks: [] }).setMeta('addToHistory', false))
            }
            const metrics = options.getMetrics()
            const rect = view.dom.getBoundingClientRect()
            const style = win.getComputedStyle(view.dom)
            const padTop = parseFloat(style.paddingTop) || 0
            // CSS zoom / transform: scale on an ancestor magnifies every client rect but not the page metrics.
            const offsetWidth = view.dom.offsetWidth
            const roughScale = offsetWidth > 0 && rect.width > 0 ? rect.width / offsetWidth : 1
            // offsetWidth is rounded to whole pixels (793.69 becomes 794), which made the scale 0.04 % too small and moved every
            // page break 0.4 px further up. The computed width keeps the fraction; it is used when it agrees with the rough value
            // (an engine that reports it already zoomed would not agree, and then the rough value stays).
            const cssWidth = parseFloat(style.width)
            const exactScale = cssWidth > 0 && rect.width > 0 ? rect.width / cssWidth : 0
            const rawScale = exactScale > 0 && Math.abs(exactScale / roughScale - 1) < 0.005 ? exactScale : roughScale
            // values within 0.3 % of 1 are rounding noise, not a zoom
            const scale = Math.abs(rawScale - 1) < 0.003 ? 1 : rawScale
            const capLines = options.tallLines()
            const measured = measureDocument(view, rect.top + padTop * scale, scale, metrics.contentHeight, capLines, options.repeatHeaders())
            // A spacer can take the end of the line above it onto a line of its own (Firefox on Windows does with a Thai word), and
            // that line then runs past the page. Such a line is marked as one that does not fit, and the breaks are computed again.
            const originY = (): number => view.dom.getBoundingClientRect().top + padTop * scale
            let resolved: ResolvedBreak[] = []
            let pins: SplitMark[]
            let pageCount: number
            // Opt-in notes on how the correction went (a page sets `data-ddt-trace-on` on the editor to get them in `data-ddt-trace`):
            // they are for the tests, which can then say why a break stayed off on a runner that cannot be reproduced anywhere else.
            const traceOn = view.dom.hasAttribute('data-ddt-trace-on')
            const trace: unknown[] = []
            // How far the spacers stand from where their pages start now, in the editor's own pixels: the largest value and where it is.
            // Where a break ends: the spacer, or the last copy of the header rows under it. The row that the page starts with follows that.
            const endsAt = (els: HTMLElement[]): HTMLElement[] => {
              if (!resolved.some((b) => b.repeat > 0)) return els
              const copies = new Map<string, HTMLElement>()
              for (const copy of Array.from(view.dom.querySelectorAll<HTMLElement>('[data-ddt-repeat-last]'))) copies.set(copy.getAttribute('data-ddt-repeat-page') ?? '', copy)
              return els.map((el, i) => ((resolved[i] as ResolvedBreak).repeat > 0 ? (copies.get(String((resolved[i] as ResolvedBreak).page)) ?? el) : el))
            }
            const worstOff = (): { worst: number; at: number } | null => {
              const originNow = originY()
              const els = Array.from(view.dom.querySelectorAll<HTMLElement>('.ddt-pagebreak'))
              if (els.length !== resolved.length) return null
              const ends = endsAt(els)
              let worst = 0
              let at = -1
              ends.forEach((el, i) => {
                const b = resolved[i] as ResolvedBreak
                const off = Math.abs(b.page * metrics.pitch + b.inset + b.repeat - (el.getBoundingClientRect().bottom - originNow) / scale)
                if (off > worst) {
                  worst = off
                  at = i
                }
              })
              return { worst, at }
            }
            // Closed-loop correction: line positions are estimated from text rects, so measure where the
            // spacers really ended up and nudge each height so every page starts exactly on its page top.
            // A change inside a split row can change the row's height, so what follows such a row is measured again.
            // A cell break in a row below another one waits until the row above is in place, so every split row can take a pass of its own.
            // Every cut row can need two passes (the pass that moves it and the pass that finds it in place) and Firefox on Linux does:
            // with fewer passes the last rows of a long table were left a few pixels off.
            const correct = (note: string): void => {
              const passes = 8 + 2 * Math.min(120, new Set(resolved.filter((b) => b.flow).map((b) => b.unit)).size)
              let exit = 'budget'
              const log: number[] = []
              for (let pass = 0; pass < passes && resolved.length; pass++) {
                if (trimPins(view, measured.splitRows, pins, scale)) {
                  view.dispatch(view.state.tr.setMeta(paginationKey, { breaks: resolved, marks: pins }).setMeta('addToHistory', false))
                }
                const originNow = originY()
                const els = Array.from(view.dom.querySelectorAll<HTMLElement>('.ddt-pagebreak'))
                if (els.length !== resolved.length) {
                  exit = 'count ' + els.length + '/' + resolved.length
                  break
                }
                const ends = endsAt(els)
                // `carry` of a flow: what its spacers above are about to gain; a cell starts with what the document gains above its row
                const cum = new Map<string, number>()
                let movedRow: number | undefined
                let movedFrom = 0
                let again = false
                let changed = false
                let worst = 0
                const corrected = resolved.map((b, i) => {
                  // the cells of a lower row start where the rows above end: they wait until that row is in place
                  if (movedRow !== undefined && (b.unit !== movedRow || (b.row ?? 0) > movedFrom)) {
                    again = true
                    return b
                  }
                  const el = ends[i] as HTMLElement
                  // how far this page starts from its page top now (a table's header rows copied under the break come first: they end `repeat` below it)
                  // by its page number, not its place in the list: a block taller than a page leaves pages without a break
                  const off = b.page * metrics.pitch + b.inset + b.repeat - (el.getBoundingClientRect().bottom - originNow) / scale
                  worst = Math.max(worst, Math.abs(off))
                  const carried = cum.get(b.flow) ?? cum.get('') ?? 0
                  const spacer = quarterPx(b.spacer + off - carried)
                  cum.set(b.flow, carried + spacer - b.spacer)
                  if (Math.abs(off) > 0.2) {
                    changed = true
                    if (b.flow && (movedRow === undefined || (b.row ?? 0) < movedFrom)) {
                      movedRow = b.unit
                      movedFrom = b.row ?? 0
                    }
                  }
                  return { ...b, spacer }
                })
                if (traceOn) log.push(Math.round(worst * 100) / 100)
                if (!changed) {
                  exit = 'settled'
                  break
                }
                resolved = corrected
                view.dispatch(view.state.tr.setMeta(paginationKey, { breaks: resolved, marks: pins }).setMeta('addToHistory', false))
                if (!again) {
                  exit = 'last pass applied'
                  break
                }
              }
              if (traceOn) trace.push({ note, passes, exit, worstPerPass: log.slice(-12), breaks: resolved.length })
            }
            for (let round = 0; ; round++) {
              const result = computePageBreaks(
                measured.units,
                { contentHeight: metrics.contentHeight, pitch: metrics.pitch },
                { widowControl: options.widowControl() },
              )
              // rows are measured cell by cell while the pages are worked out: they have to be measured before any break is drawn
              measured.seal()
              resolved = []
              pins = pinRows(view.state.doc, measured.splitRows, result.groups, new Set(result.breaks.filter((b) => b.cell !== undefined).map((b) => b.unitIndex)))
              // the line just above each break that sits inside a paragraph
              const above: (LayoutUnit | undefined)[] = []
              // what the pages asked for and what was written so far: the rounding rest of one spacer goes into the next one of its flow
              const carry = new Map<string, { wanted: number; written: number }>()
              // the pages of a split row whose copy of the header rows is already drawn by an earlier cell
              const hosted = new Set<string>()
              for (const b of result.breaks) {
                const t = measured.target(b.unitIndex, b.cell, b.cellUnit)
                if (!t) continue
                const flow = b.cell === undefined ? '' : `${b.unitIndex}.${b.cell}`
                const c = carry.get(flow) ?? { wanted: 0, written: 0 }
                c.wanted += b.spacer
                const spacer = quarterPx(c.wanted - c.written)
                c.written += spacer
                carry.set(flow, c)
                const inset = b.cell === undefined ? 0 : (measured.units[b.unitIndex]?.cellInset ?? 0)
                // inside a cell of a split row, the strip for the header rows (the header rows are those of the row's table)
                const head = b.cell === undefined ? t.header : (b.repeat ?? 0) > 0 ? measured.target(b.unitIndex)?.header : undefined
                const gap = b.cell !== undefined && head ? (b.repeat ?? 0) : 0
                const hostKey = `${b.unitIndex}:${b.page}`
                const host = gap > 0 && !hosted.has(hostKey)
                if (host) hosted.add(hostKey)
                resolved.push({ pos: t.pos, kind: t.kind, columns: t.columns ?? 1, spacer, page: b.page, unit: b.unitIndex, flow, inset, row: b.row, repeat: b.cell === undefined && t.header ? (b.repeat ?? 0) : 0, header: head, gap, host })
                const units = b.cell === undefined ? measured.units : measured.units[b.unitIndex]?.cells?.[b.cell]
                above.push(t.kind === 'line' ? units?.[(b.cellUnit ?? b.unitIndex) - 1] : undefined)
              }
              if (resolved.length || round > 0 || (st && st.breaks.length)) {
                view.dispatch(view.state.tr.setMeta(paginationKey, { breaks: resolved, marks: pins }).setMeta('addToHistory', false))
              }
              correct('round ' + round)
              pageCount = result.pageCount
              // Every try can show the next page that needs it. Three were not always enough (WebKit and Firefox needed five when the test
              // forces an extra line at every break); a layout without such a line stops after the first.
              if (round === 6) break
              const originEnd = originY()
              const drawn = view.dom.querySelectorAll<HTMLElement>('.ddt-pagebreak')
              if (drawn.length !== resolved.length) break
              const over = Array.from(drawn).flatMap((el, i) => {
                const unit = above[i]
                const b = resolved[i]
                // a line taller than the page runs past it wherever it goes
                if (!unit || !b || unit.bottom - unit.top >= metrics.contentHeight) return []
                // the spacer starts where the line above it ends
                const end = (el.getBoundingClientRect().top - originEnd) / scale
                return end > (b.page - 1) * metrics.pitch + metrics.contentHeight + 2 ? [unit] : []
              })
              if (!over.length) break
              for (const unit of over) unit.bottom += metrics.contentHeight
              view.dispatch(view.state.tr.setMeta(paginationKey, { breaks: [] }).setMeta('addToHistory', false))
            }
            let { marks, cuts } = cutSplitRows(view, measured.splitRows, metrics, originY(), scale)
            // The last correction was applied without looking at it again, and the split marks come after it: look at the result once
            // more and correct again while a break is more than half a pixel off (a few tries, so a layout that never settles ends).
            for (let attempt = 0; ; attempt++) {
              if (marks.length) {
                view.dispatch(view.state.tr.setMeta(paginationKey, { breaks: resolved, marks: [...marks, ...pins] }).setMeta('addToHistory', false))
              }
              const w = resolved.length ? worstOff() : { worst: 0, at: -1 }
              if (traceOn) trace.push({ verify: attempt, worst: w ? Math.round(w.worst * 100) / 100 : null, at: w?.at ?? null, marks: marks.length })
              if (!w || w.worst <= 0.5 || attempt === 2) break
              correct('verify ' + attempt)
              ;({ marks, cuts } = cutSplitRows(view, measured.splitRows, metrics, originY(), scale))
            }
            // What the glyphs of a tall line draw outside the paper is cut off, and the line at the side of a quote where no text is beside it.
            // A clip does not move anything: it is made last.
            const clips = [
              ...(capLines && measured.tallBlocks.length ? clipToPaper(view, measured.tallBlocks, metrics, originY(), scale) : []),
              ...(resolved.length ? cutQuotes(view, metrics, originY(), scale) : []),
            ]
            if (clips.length) {
              view.dispatch(view.state.tr.setMeta(paginationKey, { breaks: resolved, marks: [...marks, ...clips, ...pins] }).setMeta('addToHistory', false))
            }
            if (traceOn) view.dom.setAttribute('data-ddt-trace', JSON.stringify(trace).slice(0, 4000))
            lastScale = scale
            placeCopies(view, scale)
            options.onRowCuts(cuts)
            if (pageCount !== lastPages) {
              lastPages = pageCount
              options.onPages(pageCount)
            }
          }

          const schedule = (): void => {
            if (destroyed || raf) return
            const win = view.dom.ownerDocument.defaultView
            if (!win) return
            raf = win.requestAnimationFrame(run)
          }

          const controller: PaginationController = {
            flush() {
              const win = view.dom.ownerDocument.defaultView
              if (raf && win) win.cancelAnimationFrame(raf)
              raf = 0
              run()
            },
            schedule,
          }
          controllers.set(view, controller)

          const onLoad = (): void => schedule()
          view.dom.addEventListener('load', onLoad, true)
          const fonts = (view.dom.ownerDocument as Document & { fonts?: FontFaceSet }).fonts
          fonts?.addEventListener?.('loadingdone', onLoad)
          void fonts?.ready?.then(onLoad)
          // An editor created while hidden (display:none tab, closed modal) or detached cannot be measured. Watch the
          // width: it goes from 0 to the real value when the editor becomes visible, and then we paginate.
          let lastWidth = -1
          const win0 = view.dom.ownerDocument.defaultView as (Window & { ResizeObserver?: typeof ResizeObserver }) | null
          const resizeObserver = win0?.ResizeObserver
            ? new win0.ResizeObserver((entries) => {
                const width = entries[entries.length - 1]?.contentRect.width ?? 0
                if (Math.abs(width - lastWidth) > 0.5) {
                  lastWidth = width
                  if (width > 0) schedule()
                }
              })
            : null
          resizeObserver?.observe(view.dom)
          const printQuery = win0?.matchMedia?.('print')
          const onPrintChange = (): void => {
            if (deferredForPrint && !printQuery?.matches) schedule()
          }
          printQuery?.addEventListener?.('change', onPrintChange)
          schedule()

          const tallCaret = createTallCaret(view, {
            getMetrics: options.getMetrics,
            enabled: options.tallLines,
            upstream: () => paginationKey.getState(view.state)?.upstream ?? null,
          })
          return {
            update(v) {
              tallCaret.update()
              // a strip for the header rows that was drawn anew (the layout did not, e.g. the caret moved to a page break) needs its place again
              placeCopies(v, lastScale, true)
              const st = paginationKey.getState(v.state)
              if (v.state.doc !== lastDoc || (st && st.version !== lastVersion)) {
                lastDoc = v.state.doc
                lastVersion = st?.version ?? 0
                schedule()
              }
            },
            destroy() {
              tallCaret.destroy()
              liveView = null
              destroyed = true
              const win = view.dom.ownerDocument.defaultView
              if (raf && win) win.cancelAnimationFrame(raf)
              view.dom.removeEventListener('load', onLoad, true)
              fonts?.removeEventListener?.('loadingdone', onLoad)
              resizeObserver?.disconnect()
              printQuery?.removeEventListener?.('change', onPrintChange)
              controllers.delete(view)
            },
          }
        },
      }),
    ]
  },
})
