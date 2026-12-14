/**
 * Pure page-break algorithm (no DOM). The DOM layer measures every "unit"
 * (a line of text, or a block that cannot be split) and this function decides
 * where each page ends.
 *
 * Coordinates are "natural": measured with NO page spacers present, relative to the
 * top of the first page's content area. Page `p` occupies the visual range
 * `[p * pitch, p * pitch + contentHeight)`; the rest of the pitch is the bottom margin,
 * the gap between pages and the next page's top margin.
 */
export interface LayoutUnit {
  top: number
  bottom: number
  /** Units of one paragraph share a blockId; atomic blocks have lineCount 1. */
  blockId: number
  lineIndex: number
  lineCount: number
  /** On the LAST unit of a block that must stay on the same page as the block after it (headings, table header rows). */
  keepWithNext?: boolean
  /**
   * The content of a unit that is split across pages although it is one box: a table row taller than a page. One entry per cell, with
   * that cell's lines and blocks in the same coordinates as this unit. Every cell is paginated on its own, next to the others.
   */
  cells?: LayoutUnit[][]
  /** With `cells`: distance from the row's edge to a cell's content (padding and border), kept free at both ends of every page. */
  cellInset?: number
}

export interface PageGeometry {
  contentHeight: number
  pitch: number
}

export interface PageBreakResult {
  /** Index in `units` of the first unit that starts the next page. */
  unitIndex: number
  /** Height of the spacer to insert before that unit. */
  spacer: number
  /** Index of the page that starts after this break (1 = second page). */
  page: number
  /** A break inside a cell of `units[unitIndex]`: which cell, and the first unit of that cell that starts the next page. */
  cell?: number
  cellUnit?: number
}

export interface PaginationOptions {
  /** Avoid a single line of a paragraph alone at the bottom/top of a page. Default true. */
  widowControl?: boolean
}

export interface PaginationResult {
  breaks: PageBreakResult[]
  pageCount: number
}

const EPS = 0.5

export function computePageBreaks(
  units: readonly LayoutUnit[],
  geo: PageGeometry,
  options: PaginationOptions = {},
): PaginationResult {
  const { contentHeight, pitch } = geo
  const n = units.length
  if (n === 0 || contentHeight <= 0 || pitch <= 0) return { breaks: [], pageCount: 1 }

  const { breaks, shift } = paginate(units, contentHeight, pitch, options.widowControl ?? true, 0)

  const last = units[n - 1] as LayoutUnit
  const lastBottom = last.bottom + shift
  let pageCount = Math.floor(Math.max(0, lastBottom - EPS) / pitch) + 1
  for (const b of breaks) pageCount = Math.max(pageCount, b.page + 1)
  return { breaks, pageCount }
}

/** One vertical flow: the document, or the content of one cell of a split row. `shift` is what the breaks above it have added. */
function paginate(
  units: readonly LayoutUnit[],
  contentHeight: number,
  pitch: number,
  widowControl: boolean,
  initialShift: number,
): { breaks: PageBreakResult[]; shift: number } {
  const n = units.length
  const breaks: PageBreakResult[] = []
  const shiftAt: number[] = new Array<number>(n).fill(0)
  const forced = new Set<number>()
  let shift = initialShift
  let i = 0
  let guard = 0
  const maxIterations = n * 8 + 1000

  /** Index of the first unit of the block that unit `idx` belongs to. */
  const blockStart = (idx: number): number => {
    const u = units[idx] as LayoutUnit
    return Math.max(0, idx - u.lineIndex)
  }

  /**
   * Lets every cell of a split row run over the pages on its own. The row then ends below the longest cell, and everything after it
   * moves down by what the row has grown.
   */
  const splitCells = (u: LayoutUnit, unitIndex: number): void => {
    const inset = Math.max(0, u.cellInset ?? 0)
    const room = contentHeight - 2 * inset
    if (room <= 0) return
    let bottom = u.bottom + shift
    ;(u.cells as LayoutUnit[][]).forEach((cellUnits, cell) => {
      if (cellUnits.length === 0) return
      // Seen from `inset` higher, a page with the inset kept free at both ends is just a shorter page.
      const moved = cellUnits.map((c) => ({ ...c, top: c.top - inset, bottom: c.bottom - inset }))
      const flow = paginate(moved, room, pitch, widowControl, shift)
      for (const b of flow.breaks) breaks.push({ unitIndex, cell, cellUnit: b.unitIndex, spacer: b.spacer, page: b.page })
      bottom = Math.max(bottom, (cellUnits[cellUnits.length - 1] as LayoutUnit).bottom + flow.shift + inset)
    })
    shift = bottom - u.bottom
  }

  /** A split row starts on this page only when at least one of its cells gets its first line onto it. */
  const startsHere = (u: LayoutUnit, pageEnd: number): boolean =>
    (u.cells ?? []).some((c) => c.length > 0 && (c[0] as LayoutUnit).bottom + shift + (u.cellInset ?? 0) <= pageEnd + EPS)

  while (i < n) {
    if (++guard > maxIterations) break
    shiftAt[i] = shift
    const u = units[i] as LayoutUnit
    const vtop = u.top + shift
    const vbottom = u.bottom + shift
    const p = Math.max(0, Math.floor((vtop + EPS) / pitch))
    const pageStart = p * pitch
    const pageEnd = pageStart + contentHeight
    const atPageTop = vtop <= pageStart + EPS

    let needBreak: boolean
    if (forced.has(i)) needBreak = !atPageTop
    else if (u.cells) needBreak = vtop >= pageEnd - EPS || (!atPageTop && !startsHere(u, pageEnd))
    else needBreak = vtop >= pageEnd - EPS || (vbottom > pageEnd + EPS && !atPageTop)

    if (needBreak) {
      // Try to move the break earlier (heading kept whole, widow/orphan control, keep-with-next).
      let k = i
      if (u.lineCount > 1 && !forced.has(i)) {
        const l = u.lineIndex
        const count = u.lineCount
        const start = i - l
        // A heading (its last line is marked keepWithNext) is never cut in two.
        if (units[start + count - 1]?.keepWithNext) k = start
        else if (widowControl) {
          if (l === 1) k = start
          else if (l === count - 1 && count >= 3) k = count - 2 < 2 ? start : i - 1
        }
      }
      for (;;) {
        if (k <= 0) break
        const prev = units[k - 1] as LayoutUnit
        if (!prev.keepWithNext) break
        const jb = blockStart(k - 1)
        if (jb <= 0) break
        k = jb
      }
      const lastBreak = breaks.length ? (breaks[breaks.length - 1] as PageBreakResult).unitIndex : -1
      if (k < i && k > lastBreak && !forced.has(k)) {
        while (breaks.length && (breaks[breaks.length - 1] as PageBreakResult).unitIndex >= k) breaks.pop()
        shift = shiftAt[k] as number
        forced.add(k)
        i = k
        continue
      }

      const spacer = (p + 1) * pitch - vtop
      if (spacer > EPS) {
        shift += spacer
        breaks.push({ unitIndex: i, spacer, page: p + 1 })
      }
    }

    if (u.cells) splitCells(u, i)
    i++
  }

  return { breaks, shift }
}
