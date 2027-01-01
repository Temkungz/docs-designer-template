import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { DOMSerializer, type Node as PMNode } from '@tiptap/pm/model'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { computePageBreaks, type LayoutUnit, type PageBreakResult, type PageMetricsPx, type PaginationResult } from '../spec/index.js'
import { handleDeleteKey, handleHorizontalKey, handleLineBoundaryKey, handleVerticalKey } from './caret-nav.js'
import { blockAt, LayoutCache } from './layout-cache.js'
import { assemble, blocksOf, gapAbove, measureBlock, type Block, type BlockLayout, type SplitRow } from './measure.js'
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
  /** '' for the document; for a break inside a split table row the way to its cell (cells run over the pages side by side). */
  flow: string
  /** How far below the page top a break inside a cell ends: the cell's padding and border (of every cell around the break). */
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
  /** What the break was worked out from: the next layout keeps it as it is while this stays the same. */
  src: BreakSource
}

interface BreakSource {
  /** The measurements of the block the break belongs to; a block that changed is measured anew. */
  layout: BlockLayout
  /** The unit of the block it stands before, and for a break inside a cell the cell and the unit of the cell. */
  local: number
  cell?: number
  cellUnit?: number
  /** For a break inside a row of a table in that cell, the cells and units further in (see `PageBreakResult.deeper`). */
  deeper?: number[]
  /** The height of the spacer as worked out, before it was corrected on the page. */
  natural: number
  repeat: number
  /** Its position counted from the start of the block. */
  rel: number
}

/** The key of the flow a break belongs to: '' for the document, else its unit and the way to the cell (without the unit in it). */
const flowOf = (unit: number, path: readonly number[]): string => (path.length ? [unit, ...path.slice(0, -1)].join('.') : '')

/** What the spacers above are about to gain in the flow of `path`: in that flow, else in the one around it, up to the document. */
function carriedInto(cum: ReadonlyMap<string, number>, unit: number, path: readonly number[]): number {
  for (let length = path.length; length >= 2; length -= 2) {
    const own = cum.get(flowOf(unit, path.slice(0, length)))
    if (own !== undefined) return own
  }
  return cum.get('') ?? 0
}

/**
 * True when the break at `path` stands under a row of a table in a cell whose own height the break at `moved` is changing (`moved` is
 * deeper than one level): it comes later in a flow that row is part of. Cells side by side do not wait for each other.
 */
function standsUnder(path: readonly number[], moved: readonly number[]): boolean {
  for (let level = 0; level + 3 < moved.length && level + 1 < path.length; level += 2) {
    if (path[level] !== moved[level]) return false
    if (path[level + 1] !== moved[level + 1]) return (path[level + 1] as number) > (moved[level + 1] as number)
  }
  return false
}

/** Where a break is inside its unit: [] before the unit itself, else [cell, unit] for each level of split rows. */
const breakPath = (b: { cell?: number; cellUnit?: number; deeper?: number[] }): number[] =>
  b.cell === undefined ? [] : [b.cell, b.cellUnit as number, ...(b.deeper ?? [])]

/** The unit a path leads to (see `breakPath`), and the padding and border of all the cells around it. */
function followPath(unit: LayoutUnit | undefined, path: readonly number[]): { unit: LayoutUnit | undefined; inset: number } {
  let inset = 0
  for (let at = 0; unit && at < path.length; at += 2) {
    inset += unit.cellInset ?? 0
    unit = unit.cells?.[path[at] as number]?.[path[at + 1] as number]
  }
  return { unit, inset }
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
  /**
   * Read on every layout. On (`incrementalLayout`, the default): after an edit only the blocks that changed are measured, only the page
   * breaks that changed are drawn again, and the pages below the ones on screen follow in the background. Off: everything, every time.
   */
  incremental: () => boolean
}

/** Pages below the screen (and the caret) that are brought up to date with it at once, before the rest follows in the background. */
const PAGES_AHEAD = 2

/** The fewest pages one step in the background brings up to date. */
const STEP_MIN = 16

/**
 * In a document with more than LONG_DOC pages, the pages further down wait for a pause in the typing this long (ms), so that a key never
 * waits for them. In a shorter one a step costs little, and they follow at once.
 */
const TYPING_PAUSE = 500
const LONG_DOC = 48

/** How a block stood on the page when the last layout was done: its element, its height and its distance to the block above. */
interface Stood {
  el: HTMLElement
  height: number
  above: HTMLElement | null
  gap: number
}

/** A mark that changes how a table is laid out (the clips of tall lines and quotes only change what is painted). */
const changesLayout = (m: SplitMark): boolean => 'data-ddt-pin' in m.attrs || 'data-ddt-split' in m.attrs || 'data-ddt-split-row' in m.attrs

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
        // Only room for the page break: a screen reader must not count it as a row of the table.
        tr.setAttribute('aria-hidden', 'true')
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
  groups: PaginationResult['groups'],
  cutUnits: ReadonlySet<number>,
): SplitMark[] {
  const marks: SplitMark[] = []
  for (const g of groups) {
    // a group that no page break runs through is laid out by the browser as it is
    if (!cutUnits.has(g.unitIndex)) continue
    const row = rows.find((r) => r.unitIndex === g.unitIndex && String(r.path ?? '') === String(g.path ?? ''))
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
  for (const { tablePos, rowPos, rowPositions, path } of rows) {
    // a row of a table in a cell: the mask and the lines of the row around it are all there is to draw
    if (path) continue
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
  /** Re-measure and re-paginate synchronously, every page. */
  flush(): void
  /** The same, only when a re-pagination is waiting or some pages are not up to date yet. */
  settle(): void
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
      incremental: () => true,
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
              | { breaks?: ResolvedBreak[]; marks?: SplitMark[]; partial?: boolean; relayout?: boolean; upstream?: number | null }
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
              // (not a partial one: it takes breaks out for a moment, to look at the text without them)
              if (upstream !== null && !meta.partial && meta.breaks.length && !meta.breaks.some((b) => b.kind === 'line' && b.pos === upstream)) upstream = null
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
          let lastSelection = view.state.selection
          let deferredForPrint = false
          // What is kept from the last layout, so that the next one only does what an edit changed (`incrementalLayout`).
          const cache = new LayoutCache()
          /** The settings the cache was measured under. */
          let known = ''
          /** Something changed what the text looks like without changing it (a font or an image arrived, the width changed). */
          let forced = true
          /** After the last full layout: how far off its page top the worst break was, and whether the last block ended on the last page. */
          let fullWorst = 0
          let fullFits = true
          /** The page (0-based) through which the pages were brought up to date since the last edit. */
          let reached = 0
          /** Pages further down still show the breaks of before the last edit. */
          let pending = false
          let timer = 0
          /** How many more pages one step in the background brings up to date; it grows while the steps are quick. */
          let step = STEP_MIN
          /** When the document was last edited. */
          let editedAt = -Infinity
          /** The editor has had a width: when it has none later it is hidden, and nothing in it can be measured. */
          let sized = false
          /** Every block as the last layout left it, by its node (one node can stand in more than one place, hence the list). */
          let stood = new Map<PMNode, (Stood | null)[]>()

          /** Every block as it stands on the page now, in document order. */
          const standNow = (blocks: readonly Block[], originY: number, scale: number): (Stood | null)[] => {
            const seen = new Map<PMNode, number>()
            let above: HTMLElement | null = null
            let bottom = originY
            return blocks.map((block) => {
              const n = seen.get(block.node) ?? 0
              seen.set(block.node, n + 1)
              // the element it had, when it still shows this node: looking it up by position takes longer the further down it is
              let el: Node | null | undefined = stood.get(block.node)?.[n]?.el
              if (!el || !el.isConnected || (el as { pmViewDesc?: { node?: PMNode } }).pmViewDesc?.node !== block.node) el = view.nodeDOM(block.pos)
              if (!(el instanceof HTMLElement)) {
                above = null
                return null
              }
              const r = el.getBoundingClientRect()
              const now: Stood = { el, height: r.height / scale, above, gap: (r.top - bottom) / scale }
              above = el
              bottom = r.bottom
              return now
            })
          }

          const remember = (blocks: readonly Block[], originY: number, scale: number): void => {
            const next = new Map<PMNode, (Stood | null)[]>()
            standNow(blocks, originY, scale).forEach((now, i) => {
              const node = (blocks[i] as Block).node
              const list = next.get(node)
              if (list) list.push(now)
              else next.set(node, [now])
            })
            stood = next
          }

          /**
           * Something other than an edit can change what the text looks like: a style of the host page, added or changed while the
           * editor is open. True when a block that did not change is higher or lower, or nearer to or further from the block above, than
           * the last layout left it: then what was measured before is no longer true.
           */
          const standsOtherwise = (blocks: readonly Block[], need: ReadonlySet<number>, originY: number, scale: number): boolean => {
            const seen = new Map<PMNode, number>()
            const now = standNow(blocks, originY, scale)
            return blocks.some((block, i) => {
              const n = seen.get(block.node) ?? 0
              seen.set(block.node, n + 1)
              const was = stood.get(block.node)?.[n]
              const is = now[i]
              if (need.has(i) || !was || !is || was.el !== is.el) return false
              if (Math.abs(is.height - was.height) > 0.5) return true
              return was.above === is.above && !need.has(i - 1) && Math.abs(is.gap - was.gap) > 0.5
            })
          }

          const run = (through = 0): void => {
            const win = view.dom.ownerDocument.defaultView
            if (raf && win) win.cancelAnimationFrame(raf)
            raf = 0
            if (destroyed || !win || !view.dom.isConnected) return
            // Hidden (another tab of the host page, a closed dialog): keep the pages there are. A width again lays it out anew.
            if (view.dom.offsetWidth > 0) sized = true
            else if (sized) return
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
            if (timer) win.clearTimeout(timer)
            timer = 0
            const started = win.performance.now()
            const current = (): PaginationState => paginationKey.getState(view.state) as PaginationState
            const dispatch = (breaks: ResolvedBreak[], marks: SplitMark[], partial = false): void => {
              view.dispatch(view.state.tr.setMeta(paginationKey, { breaks, marks, partial }).setMeta('addToHistory', false))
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
            const repeatHeaders = options.repeatHeaders()
            const widowControl = options.widowControl()
            const settings = { scale, contentHeight: metrics.contentHeight, capLines, repeatHeaders }
            const originY = (): number => view.dom.getBoundingClientRect().top + padTop * scale

            // ---- what has to be measured
            const signature = JSON.stringify([metrics, style.width, style.fontFamily, style.fontSize, style.lineHeight, style.letterSpacing, scale, current().version, capLines, repeatHeaders, widowControl])
            if (signature !== known) {
              known = signature
              forced = true
            }
            const blocks = blocksOf(view.state.doc)
            const need = new Set<number>()
            let full = forced || !options.incremental()
            if (!full) {
              blocks.forEach((block, i) => {
                if (cache.layout(block) === undefined) need.add(i)
              })
              // most of the document is new (it was replaced, or a lot was pasted): measure it all at once
              if (need.size > Math.max(40, blocks.length / 4)) full = true
            }
            if (!full) full = standsOtherwise(blocks, need, originY(), scale)
            // The pages that are brought up to date now: through the one on screen or with the caret, and a little further.
            let needed = Infinity
            if (!full && through !== Infinity) {
              const top = originY()
              const pageAt = (y: number): number => Math.floor(Math.max(0, (y - top) / scale) / metrics.pitch)
              let caret = 0
              try {
                caret = pageAt(view.coordsAtPos(view.state.selection.head).top)
              } catch {
                // no caret to go by
              }
              needed = Math.max(through, pageAt(win.innerHeight), caret) + PAGES_AHEAD
            }
            // blocks whose distance to the block above is measured anew
            const gapNeed = new Set<number>()
            blocks.forEach((block, i) => {
              if (full || need.has(i) || need.has(i - 1) || cache.gap(blocks[i - 1] ?? null, block) === undefined) gapNeed.add(i)
            })

            // ---- take out what stands in the way of measuring
            // What is taken out only to measure, from blocks that did not change. The pages that wait their turn get it back as it was.
            const taken: { breaks: ResolvedBreak[]; marks: SplitMark[] } = { breaks: [], marks: [] }
            if (full) {
              cache.clear()
              if (current().breaks.length || current().marks.length) dispatch([], [])
            } else {
              // every break and mark of a block that is measured, and the breaks above a block whose distance is measured
              const st = current()
              const breaks = st.breaks.filter((b) => {
                const i = blockAt(blocks, b.pos)
                const block = blocks[i]
                if (!block || need.has(i)) return false
                if (!(gapNeed.has(i) && b.pos <= block.pos)) return true
                taken.breaks.push(b)
                return false
              })
              const marks = st.marks.filter((m) => !need.has(blockAt(blocks, m.from)))
              if (breaks.length !== st.breaks.length || marks.length !== st.marks.length) dispatch(breaks, marks, true)
            }

            // ---- measure
            const layouts: (BlockLayout | null)[] = []
            const gaps: number[] = []
            const measure = (i: number): void => {
              const layout = measureBlock(view, blocks[i] as Block, settings)
              cache.setLayout(blocks[i] as Block, layout)
              layouts[i] = layout
            }
            const top = originY()
            blocks.forEach((block, i) => {
              if (full || need.has(i)) measure(i)
              else layouts[i] = cache.layout(block) ?? null
              const above = blocks[i - 1] ?? null
              if (gapNeed.has(i)) cache.setGap(above, block, gapAbove(view, above, block, top, scale))
              gaps[i] = cache.gap(above, block) ?? 0
            })
            let measured = assemble(view, blocks, layouts, gaps, settings)
            const compute = (): PaginationResult => computePageBreaks(measured.units, { contentHeight: metrics.contentHeight, pitch: metrics.pitch }, { widowControl })
            // Where a line stands on its page, in quarter pixels: below the last block or line that starts a page.
            const standing = (result: PaginationResult, index: number, y: number): number => {
              let from = 0
              for (const b of result.breaks) {
                if (b.unitIndex > index) break
                if (b.cell === undefined) from = measured.units[b.unitIndex]?.top ?? from
              }
              return Math.round((y - from) * 4)
            }
            // A line that was marked as not fitting (see below) is looked at again once it stands elsewhere on its page.
            const unmarkMoved = (result: PaginationResult): boolean => {
              let dropped = false
              measured.units.forEach((unit, index) => {
                const layout = layouts[measured.unitBlock[index] as number]
                if (!layout?.tight.size) return
                const local = measured.unitLocal[index] as number
                const look = (key: string, y: number): void => {
                  const was = layout.tight.get(key)
                  if (was !== undefined && Math.abs(was - standing(result, index, y)) > 1) {
                    layout.tight.delete(key)
                    dropped = true
                  }
                }
                look(String(local), unit.top)
                const inside = (u: LayoutUnit, key: string): void =>
                  u.cells?.forEach((cellUnits, cell) =>
                    cellUnits.forEach((line, k) => {
                      look(`${key}:${cell}:${k}`, line.top)
                      inside(line, `${key}:${cell}:${k}`)
                    }),
                  )
                inside(unit, String(local))
              })
              return dropped
            }
            let result = compute()
            for (let attempt = 0; ; attempt++) {
              if (measured.unready.size) {
                // a table with breaks drawn in it has a row that now has to be measured cell by cell: take them out and measure it again
                if (attempt === 3) {
                  forced = true
                  run(Infinity)
                  return
                }
                const again = measured.unready
                const st = current()
                taken.breaks.push(...st.breaks.filter((b) => again.has(blockAt(blocks, b.pos))))
                taken.marks.push(...st.marks.filter((m) => again.has(blockAt(blocks, m.from))))
                dispatch(
                  st.breaks.filter((b) => !again.has(blockAt(blocks, b.pos))),
                  st.marks.filter((m) => !again.has(blockAt(blocks, m.from))),
                  true,
                )
                for (const i of again) measure(i)
              } else if (attempt >= 3 || !unmarkMoved(result)) break
              measured = assemble(view, blocks, layouts, gaps, settings)
              result = compute()
            }
            // rows are measured cell by cell while the pages are worked out: they have to be measured before any break is drawn
            measured.seal()

            // ---- draw
            /** The drawn (or planned) breaks of each block. */
            const byBlock = <T>(list: readonly T[], blockOf: (item: T) => number): Map<number, T[]> => {
              const map = new Map<number, T[]>()
              for (const item of list) {
                const i = blockOf(item)
                const own = map.get(i)
                if (own) own.push(item)
                else map.set(i, [item])
              }
              return map
            }
            // True when the breaks drawn in a block are the ones the plan asks for, so they can stay as they are.
            const stays = (i: number, drawn: readonly ResolvedBreak[], plan: readonly PageBreakResult[]): boolean => {
              if (drawn.length !== plan.length) return false
              const block = blocks[i] as Block
              return plan.every((b, k) => {
                const was = drawn[k] as ResolvedBreak
                const src = was.src
                if (src.layout !== layouts[i] || src.local !== measured.unitLocal[b.unitIndex] || src.cell !== b.cell || src.cellUnit !== b.cellUnit) return false
                if (String(src.deeper ?? '') !== String(b.deeper ?? '')) return false
                if (was.page !== b.page || Math.abs(src.natural - b.spacer) >= 0.05 || src.repeat !== (b.repeat ?? 0)) return false
                const at = measured.place(b.unitIndex, breakPath(b))
                return !!at && was.pos === (at.pos ?? block.pos + src.rel)
              })
            }
            const sameList = <T>(a: readonly T[], b: readonly T[]): boolean => a.length === b.length && a.every((item, i) => item === b[i])
            const sameMarks = (a: readonly SplitMark[], b: readonly SplitMark[]): boolean => JSON.stringify(a) === JSON.stringify(b)
            const isPin = (m: SplitMark): boolean => 'data-ddt-pin' in m.attrs
            const splitMarks = (): SplitMark[] => current().marks.filter((m) => changesLayout(m) && !isPin(m))

            let resolved: ResolvedBreak[] = []
            /** How many of them, from the start, are up to date; the ones after them belong to pages that wait their turn. */
            let fresh = 0
            /** Those of them that were left as they were. */
            let kept = new Set<ResolvedBreak>()
            let pins: SplitMark[] = []
            /** The pins made in this pass. Only these are trimmed: one that was kept was trimmed already, and trimming it again can take more off. */
            let newPins: SplitMark[] = []
            let boundary = blocks.length
            let pageCount = 1
            let drew = full
            /** A block with a table changed or was drawn again: what is drawn around its split rows is made again. */
            let tables = full
            // Opt-in notes on how the correction went (a page sets `data-ddt-trace-on` on the editor to get them in `data-ddt-trace`):
            // they are for the tests, which can then say why a break stayed off on a runner that cannot be reproduced anywhere else.
            const traceOn = view.dom.hasAttribute('data-ddt-trace-on')
            const trace: unknown[] = []
            // How far the spacers stand from where their pages start now, in the editor's own pixels: the largest value and where it is.
            // Where a break ends: the spacer, or the last copy of the header rows under it. The row that the page starts with follows that.
            const endsAt = (els: HTMLElement[]): HTMLElement[] => {
              if (!resolved.some((b) => b.repeat > 0)) return els
              const copies = new Map<string, HTMLElement>()
              for (const copy of Array.from(view.dom.querySelectorAll<HTMLElement>('[data-ddt-repeat-last]'))) {
                const page = copy.getAttribute('data-ddt-repeat-page') ?? ''
                if (!copies.has(page)) copies.set(page, copy)
              }
              return els.map((el, i) => (i < fresh && (resolved[i] as ResolvedBreak).repeat > 0 ? (copies.get(String((resolved[i] as ResolvedBreak).page)) ?? el) : el))
            }
            const worstOff = (): { worst: number; at: number } | null => {
              const originNow = originY()
              const els = Array.from(view.dom.querySelectorAll<HTMLElement>('.ddt-pagebreak'))
              if (els.length !== resolved.length) return null
              const ends = endsAt(els)
              let worst = 0
              let at = -1
              for (let i = 0; i < fresh; i++) {
                const b = resolved[i] as ResolvedBreak
                const off = Math.abs(b.page * metrics.pitch + b.inset + b.repeat - ((ends[i] as HTMLElement).getBoundingClientRect().bottom - originNow) / scale)
                if (off > worst) {
                  worst = off
                  at = i
                }
              }
              return { worst, at }
            }
            const redraw = (): void => {
              dispatch(resolved, full ? pins : [...splitMarks(), ...pins])
              drew = true
            }
            // Closed-loop correction: line positions are estimated from text rects, so measure where the
            // spacers really ended up and nudge each height so every page starts exactly on its page top.
            // A change inside a split row can change the row's height, so what follows such a row is measured again.
            // A cell break in a row below another one waits until the row above is in place, so every split row can take a pass of its own.
            // Every cut row can need two passes (the pass that moves it and the pass that finds it in place) and Firefox on Linux does:
            // with fewer passes the last rows of a long table were left a few pixels off.
            const correct = (note: string): void => {
              // (a row of a table in a cell that is cut counts for itself: what stands under it waits for it too)
              const split = resolved.slice(0, fresh).filter((b) => b.flow)
              const passes = 8 + 2 * Math.min(120, new Set(split.map((b) => b.flow.slice(0, b.flow.lastIndexOf('.')))).size)
              let exit = 'budget'
              const log: number[] = []
              for (let pass = 0; pass < passes && fresh; pass++) {
                if (trimPins(view, measured.splitRows, newPins, scale)) redraw()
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
                /** The ways to the breaks that changed inside a row of a table in a cell. */
                const movedDeep: number[][] = []
                let again = false
                let changed = false
                let worst = 0
                const corrected = resolved.map((b, i) => {
                  if (i >= fresh) return b
                  // the cells of a lower row start where the rows above end: they wait until that row is in place
                  const path = breakPath(b.src)
                  if (movedRow !== undefined && (b.unit !== movedRow || (b.row ?? 0) > movedFrom || movedDeep.some((moved) => standsUnder(path, moved)))) {
                    again = true
                    return b
                  }
                  const el = ends[i] as HTMLElement
                  // how far this page starts from its page top now (a table's header rows copied under the break come first: they end `repeat` below it)
                  // by its page number, not its place in the list: a block taller than a page leaves pages without a break
                  const off = b.page * metrics.pitch + b.inset + b.repeat - (el.getBoundingClientRect().bottom - originNow) / scale
                  worst = Math.max(worst, Math.abs(off))
                  const carried = carriedInto(cum, b.unit, path)
                  // a break that was left alone stays as it is while it is in place: nothing under it is laid out again for a fraction of a pixel
                  if (kept.has(b) && Math.abs(off - carried) <= 0.2) return b
                  const spacer = quarterPx(b.spacer + off - carried)
                  cum.set(b.flow, carried + spacer - b.spacer)
                  if (Math.abs(off) > 0.2) {
                    changed = true
                    if (b.flow && (movedRow === undefined || (b.row ?? 0) < movedFrom)) {
                      movedRow = b.unit
                      movedFrom = b.row ?? 0
                    }
                    if (path.length > 2) movedDeep.push(path)
                  }
                  return { ...b, spacer }
                })
                if (traceOn) log.push(Math.round(worst * 100) / 100)
                if (!changed) {
                  exit = 'settled'
                  break
                }
                resolved = corrected
                redraw()
                if (!again) {
                  exit = 'last pass applied'
                  break
                }
              }
              if (traceOn) trace.push({ note, passes, exit, worstPerPass: log.slice(-12), breaks: fresh })
            }

            for (let round = 0; ; round++) {
              const st = current()
              const drawn = byBlock(st.breaks, (b) => blockAt(blocks, b.pos))
              const plan = byBlock(result.breaks, (b) => measured.unitBlock[b.unitIndex] as number)
              // the pages brought up to date now end with the block where the first page after them starts
              const beyond = result.breaks.find((b) => b.page > needed)
              boundary = beyond ? (measured.unitBlock[beyond.unitIndex] as number) + 1 : blocks.length
              // below the boundary nothing is drawn now: what measuring took out there goes back, or those pages would show unbroken
              const back = round === 0 ? taken.marks.filter((m) => blockAt(blocks, m.from) >= boundary) : []
              if (round === 0) {
                for (const [i, list] of byBlock(taken.breaks, (b) => blockAt(blocks, b.pos))) {
                  if (i < boundary) continue
                  drawn.set(i, [...list, ...(drawn.get(i) ?? [])].sort((a, b) => a.pos - b.pos))
                  tables = true
                }
              }
              // the blocks whose breaks are taken out and drawn again
              const cutUnits = new Set(result.breaks.filter((b) => b.cell !== undefined).map((b) => b.unitIndex))
              // Rows tied by a merged cell that a page end runs through are drawn again every time: the height each row is held at is trimmed
              // to what the drawn page shows, so it has to start from the same place as in a full layout (in Firefox it ends a few pixels off).
              const held = new Set(measured.splitRows.filter((r) => r.rowPositions.length > 1 && cutUnits.has(r.unitIndex)).map((r) => measured.unitBlock[r.unitIndex] as number))
              const active = new Set<number>()
              for (const i of new Set([...drawn.keys(), ...plan.keys()])) {
                if (i < boundary && (full || held.has(i) || !stays(i, drawn.get(i) ?? [], plan.get(i) ?? []))) active.add(i)
              }
              const touched = (i: number): boolean => need.has(i) || active.has(i)
              tables ||= measured.splitRows.some((r) => touched(measured.unitBlock[r.unitIndex] as number))
              const rest = st.breaks.filter((b) => !active.has(blockAt(blocks, b.pos)))
              const restMarks = st.marks.filter((m) => !active.has(blockAt(blocks, m.from)))
              if (rest.length !== st.breaks.length || restMarks.length !== st.marks.length) {
                tables ||= restMarks.length !== st.marks.length
                dispatch(rest, restMarks, true)
                drew = true
              }

              const oldPins = [...current().marks, ...back].filter((m) => {
                const i = blockAt(blocks, m.from)
                return isPin(m) && (i >= boundary || plan.has(i))
              })
              newPins = pinRows(view.state.doc, measured.splitRows, result.groups, cutUnits).filter((m) => active.has(blockAt(blocks, m.from)))
              pins = [...oldPins, ...newPins].sort((a, b) => a.from - b.from)

              resolved = []
              kept = new Set()
              // the line just above each break that sits inside a paragraph
              const above: ({ unit: LayoutUnit; index: number; key: string } | undefined)[] = []
              const lineAbove = (b: PageBreakResult): (typeof above)[number] => {
                const local = measured.unitLocal[b.unitIndex] as number
                const path = breakPath(b)
                if (!path.length) {
                  const k = b.unitIndex - 1
                  const unit = measured.units[k]
                  return unit && { unit, index: k, key: String(measured.unitLocal[k]) }
                }
                const at = [...path.slice(0, -1), (path[path.length - 1] as number) - 1]
                const unit = followPath(measured.units[b.unitIndex], at).unit
                return unit && { unit, index: b.unitIndex, key: `${local}:${at.join(':')}` }
              }
              // what the pages asked for and what was written so far: the rounding rest of one spacer goes into the next one of its flow
              const carry = new Map<string, { wanted: number; written: number }>()
              // the pages of a split row whose copy of the header rows is already drawn by an earlier cell
              const hosted = new Set<string>()
              for (const i of Array.from(plan.keys()).sort((a, b) => a - b)) {
                if (i >= boundary) break
                const own = plan.get(i) as PageBreakResult[]
                if (!active.has(i)) {
                  const was = drawn.get(i) as ResolvedBreak[]
                  own.forEach((b, k) => {
                    const old = was[k] as ResolvedBreak
                    const flow = flowOf(b.unitIndex, breakPath(b))
                    // units are counted through the document: an edit above moves the number of this one
                    const next = old.unit === b.unitIndex && old.flow === flow && old.row === b.row ? old : { ...old, unit: b.unitIndex, flow, row: b.row }
                    resolved.push(next)
                    kept.add(next)
                    above.push(next.kind === 'line' ? lineAbove(b) : undefined)
                  })
                  carry.clear()
                  continue
                }
                for (const b of own) {
                  const path = breakPath(b)
                  const t = measured.target(b.unitIndex, path)
                  if (!t) continue
                  const flow = flowOf(b.unitIndex, path)
                  const c = carry.get(flow) ?? { wanted: 0, written: 0 }
                  c.wanted += b.spacer
                  const spacer = quarterPx(c.wanted - c.written)
                  c.written += spacer
                  carry.set(flow, c)
                  const inset = followPath(measured.units[b.unitIndex], path).inset
                  // inside a cell of a split row, the strip for the header rows (the header rows are those of the row's table)
                  const head = b.cell === undefined ? t.header : (b.repeat ?? 0) > 0 ? measured.target(b.unitIndex)?.header : undefined
                  const gap = b.cell !== undefined && head ? (b.repeat ?? 0) : 0
                  const hostKey = `${b.unitIndex}:${b.page}`
                  const host = gap > 0 && !hosted.has(hostKey)
                  if (host) hosted.add(hostKey)
                  const src: BreakSource = { layout: layouts[i] as BlockLayout, local: measured.unitLocal[b.unitIndex] as number, cell: b.cell, cellUnit: b.cellUnit, ...(b.deeper ? { deeper: b.deeper } : {}), natural: b.spacer, repeat: b.repeat ?? 0, rel: t.pos - (blocks[i] as Block).pos }
                  resolved.push({ pos: t.pos, kind: t.kind, columns: t.columns ?? 1, spacer, page: b.page, unit: b.unitIndex, flow, inset, row: b.row, repeat: b.cell === undefined && t.header ? (b.repeat ?? 0) : 0, header: head, gap, host, src })
                  above.push(t.kind === 'line' ? lineAbove(b) : undefined)
                }
              }
              fresh = resolved.length
              for (const i of Array.from(drawn.keys()).sort((a, b) => a - b)) if (i >= boundary && i < blocks.length) resolved.push(...(drawn.get(i) as ResolvedBreak[]))
              // what stays is in the page as it was; a change of numbers alone draws nothing again
              if (active.size || !sameList(current().breaks, resolved)) redraw()
              correct('round ' + round)
              pageCount = result.pageCount
              // Every try can show the next page that needs it. Three were not always enough (WebKit and Firefox needed five when the test
              // forces an extra line at every break); a layout without such a line stops after the first.
              if (round === 6) break
              const originEnd = originY()
              const els = view.dom.querySelectorAll<HTMLElement>('.ddt-pagebreak')
              if (els.length !== resolved.length) break
              const over = Array.from(els)
                .slice(0, fresh)
                .flatMap((el, i) => {
                  const line = above[i]
                  const b = resolved[i]
                  // a line taller than the page runs past it wherever it goes
                  if (!line || !b || line.unit.bottom - line.unit.top >= metrics.contentHeight) return []
                  // the spacer starts where the line above it ends
                  const end = (el.getBoundingClientRect().top - originEnd) / scale
                  return end > (b.page - 1) * metrics.pitch + metrics.contentHeight + 2 ? [line] : []
                })
              if (!over.length) break
              for (const line of over) {
                layouts[measured.unitBlock[line.index] as number]?.tight.set(line.key, standing(result, line.index, line.unit.top))
                line.unit.bottom += metrics.contentHeight
              }
              result = compute()
            }

            // ---- what is drawn around the breaks
            let marks = splitMarks()
            let cuts: RowCut[] | null = null
            let worst: number
            if (tables || drew) {
              // the split marks are worked out from the page as it is without them
              if (marks.length) dispatch(resolved, pins)
              ;({ marks, cuts } = cutSplitRows(view, measured.splitRows, metrics, originY(), scale))
            }
            // The last correction was applied without looking at it again, and the split marks come after it: look at the result once
            // more and correct again while a break is more than half a pixel off (a few tries, so a layout that never settles ends).
            for (let attempt = 0; ; attempt++) {
              const next = [...marks, ...pins]
              if (next.length && !sameMarks(current().marks.filter(changesLayout), next)) dispatch(resolved, next)
              const w = fresh ? worstOff() : { worst: 0, at: -1 }
              if (traceOn) trace.push({ verify: attempt, worst: w ? Math.round(w.worst * 100) / 100 : null, at: w?.at ?? null, marks: marks.length })
              worst = w ? w.worst : Infinity
              if (!w || w.worst <= 0.5 || attempt === 2) break
              correct('verify ' + attempt)
              ;({ marks, cuts } = cutSplitRows(view, measured.splitRows, metrics, originY(), scale))
            }
            // What the glyphs of a tall line draw outside the paper is cut off, and the line at the side of a quote where no text is beside it.
            // A clip does not move anything: it is made last (and only when something was measured or drawn anew).
            if (drew || need.size > 0) {
              const clips = [
                ...(capLines && measured.tallBlocks.length ? clipToPaper(view, measured.tallBlocks, metrics, originY(), scale) : []),
                ...(resolved.length ? cutQuotes(view, metrics, originY(), scale) : []),
              ]
              const all = [...marks, ...clips, ...pins]
              if (!sameMarks(current().marks, all) || !sameList(current().breaks, resolved)) dispatch(resolved, all)
            }
            lastScale = scale
            placeCopies(view, scale, !(drew || tables))
            if (cuts) options.onRowCuts(cuts)
            if (pageCount !== lastPages) {
              lastPages = pageCount
              options.onPages(pageCount)
            }
            if (options.incremental()) remember(blocks, originY(), scale)

            // ---- what is left for later
            const drawnNow = byBlock(current().breaks, (b) => blockAt(blocks, b.pos))
            const planNow = byBlock(result.breaks, (b) => measured.unitBlock[b.unitIndex] as number)
            // the first block below those brought up to date whose breaks are not the ones it should have now
            const waiting = Array.from(new Set([...drawnNow.keys(), ...planNow.keys()]))
              .sort((a, b) => a - b)
              .find((i) => i >= boundary && !stays(i, drawnNow.get(i) ?? [], planNow.get(i) ?? []))
            pending = waiting !== undefined
            // True while the text ends on the last page.
            const fits = (): boolean => {
              const last = blocks[blocks.length - 1]
              const el = last ? view.nodeDOM(last.pos) : null
              return !(el instanceof HTMLElement) || (el.getBoundingClientRect().bottom - originY()) / scale <= (pageCount - 1) * metrics.pitch + metrics.contentHeight + 1
            }
            if (full) {
              forced = false
              fullWorst = worst
              fullFits = fits()
            } else if (worst > Math.max(0.5, fullWorst + 0.25) || (!pending && fullFits && !fits())) {
              // Something the measurements kept do not know about moved the text (a style of the host page, say): measure everything again.
              forced = true
              run(Infinity)
              return
            }
            if (traceOn) view.dom.setAttribute('data-ddt-trace', JSON.stringify([{ full, need: need.size, boundary, blocks: blocks.length, pending }, ...trace]).slice(0, 4000))
            if (waiting !== undefined) {
              // for tests and curious hosts: pages further down are still to be brought up to date
              view.dom.setAttribute('data-ddt-pending', '')
              const spent = win.performance.now() - started
              // most of a step costs the same however many pages it covers, so small steps only make the whole take longer
              if (through > 0 && drew) step = spent > 180 ? Math.max(STEP_MIN, step >> 1) : spent < 90 ? Math.min(64, step * 2) : step
              // the pages between are right already (an edit starts over from the screen): go straight to the first that is not
              const from = planNow.get(waiting)?.[0]?.page ?? drawnNow.get(waiting)?.[0]?.page ?? 0
              reached = Math.max(reached, needed, from - 1)
              timer = win.setTimeout(
                () => {
                  timer = 0
                  run(reached + step)
                },
                pageCount > LONG_DOC && win.performance.now() - editedAt < TYPING_PAUSE ? TYPING_PAUSE : 30,
              )
            } else view.dom.removeAttribute('data-ddt-pending')
          }

          const schedule = (): void => {
            if (destroyed || raf) return
            const win = view.dom.ownerDocument.defaultView
            if (!win) return
            raf = win.requestAnimationFrame(() => run())
          }

          const controller: PaginationController = {
            flush() {
              const win = view.dom.ownerDocument.defaultView
              if (raf && win) win.cancelAnimationFrame(raf)
              raf = 0
              run(Infinity)
            },
            settle() {
              if (raf || pending) controller.flush()
            },
            schedule,
          }
          controllers.set(view, controller)

          // an image or a font arrived, or the width changed: what was measured before is not to be trusted
          const onLoad = (): void => {
            forced = true
            schedule()
          }
          // pages that wait their turn are done as soon as they are about to be seen
          const onScroll = (): void => {
            if (pending) schedule()
          }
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
                  if (width > 0) onLoad()
                }
              })
            : null
          resizeObserver?.observe(view.dom)
          const printQuery = win0?.matchMedia?.('print')
          const onPrintChange = (): void => {
            if (deferredForPrint && !printQuery?.matches) schedule()
          }
          printQuery?.addEventListener?.('change', onPrintChange)
          view.dom.ownerDocument.addEventListener('scroll', onScroll, { capture: true, passive: true })
          win0?.addEventListener('resize', onScroll)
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
                if (v.state.doc !== lastDoc) editedAt = v.dom.ownerDocument.defaultView?.performance.now() ?? -Infinity
                lastDoc = v.state.doc
                lastVersion = st?.version ?? 0
                reached = 0
                schedule()
              } else if (pending && !v.state.selection.eq(lastSelection)) schedule()
              lastSelection = v.state.selection
            },
            destroy() {
              tallCaret.destroy()
              liveView = null
              destroyed = true
              const win = view.dom.ownerDocument.defaultView
              if (raf && win) win.cancelAnimationFrame(raf)
              if (timer) win?.clearTimeout(timer)
              view.dom.ownerDocument.removeEventListener('scroll', onScroll, { capture: true })
              win?.removeEventListener('resize', onScroll)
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
