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
   * On a row of a table that repeats its header row: the height of the header rows. A page break before this unit puts a copy of the
   * header rows at the top of the new page, so the unit starts that much lower (the break then adds this height to everything below).
   * The same on a unit inside the cells of a split row (`cells`): the part of the row on the next page starts that much lower.
   */
  repeat?: number
  /**
   * The content of a unit that is split across pages although it is one box: a table row that a page ends in. One entry per cell, with
   * that cell's lines and blocks in the same coordinates as this unit. Every cell is paginated on its own, next to the others.
   * A unit in such a cell can have `cells` itself: a row of a table in the cell that is too tall for any page (and so on, level by level).
   */
  cells?: LayoutUnit[][]
  /** With `cells`: distance from the row's edge to a cell's content (padding and border), kept free at both ends of every page. */
  cellInset?: number
  /** With `cells`: for each row, how far its tallest cell's last line ends above the row's bottom as measured (the inset when absent). */
  cellTails?: number[]
  /**
   * With `cells`, when the unit is several table rows tied together by merged cells (rowspan): the rows of the group, as measured
   * (top and bottom in the same coordinates as this unit), and for every cell the rows it covers (`from` is the row it starts in,
   * `to` the last row it covers, both indexes into `rows`). Cells that start in a lower row begin where the rows above them end,
   * and the group is as tall as its tallest column. Without it, `cells` are the cells of one row.
   */
  rows?: { top: number; bottom: number }[]
  cellRows?: { from: number; to: number }[]
  /**
   * For a table row (or group of rows) that is measured only when it is needed: fills in `cells`, `cellInset` and, for a group, `rows` and
   * `cellRows`. The pagination calls it when the unit runs past the end of a page, so a table with hundreds of rows is measured cell by
   * cell only where a page ends.
   */
  load?: () => void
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
  /** The height of the header rows that are drawn again at the top of the new page, below the spacer (see `LayoutUnit.repeat`). */
  repeat?: number
  /** A break inside a cell of `units[unitIndex]`: which cell, and the first unit of that cell that starts the next page. */
  cell?: number
  cellUnit?: number
  /** With `cell` of a group of rows tied by merged cells: the row the cell starts in. */
  row?: number
  /**
   * A break further in: `cellUnit` is then a row of a table in the cell that is split itself, and these are the cell and the unit in it,
   * level by level ([cell, unit] or [cell, unit, cell, unit, ...]).
   */
  deeper?: number[]
}

/** Where a break is inside its unit: [] before the unit itself, else [cell, unit] for each level of split rows. */
function breakPath(b: Pick<PageBreakResult, 'cell' | 'cellUnit' | 'deeper'>): number[] {
  return b.cell === undefined ? [] : [b.cell, b.cellUnit as number, ...(b.deeper ?? [])]
}

export interface PaginationOptions {
  /** Avoid a single line of a paragraph alone at the bottom/top of a page. Default true. */
  widowControl?: boolean
}

export interface PaginationResult {
  breaks: PageBreakResult[]
  pageCount: number
  /**
   * For a split group of rows tied by merged cells: the height every row has to keep once the breaks are in. The rows of such a group
   * must not share the growth of a cell among themselves the way a table does, or what is placed under a row would not be where the
   * breaks were computed for.
   */
  groups: {
    unitIndex: number
    heights: number[]
    /** For a group of rows of a table inside a split row: the way to it from `units[unitIndex]`, [cell, unit] for each level. */
    path?: number[]
  }[]
}

/*
 * A line may end half a pixel past the page and still fit. The extra hundredth is for the noise of the measured numbers: a line can
 * end exactly half a pixel past the edge, and the same line measured with the window elsewhere comes out some 0.00002 px apart.
 */
const EPS = 0.51

export function computePageBreaks(
  units: readonly LayoutUnit[],
  geo: PageGeometry,
  options: PaginationOptions = {},
): PaginationResult {
  const { contentHeight, pitch } = geo
  const n = units.length
  if (n === 0 || contentHeight <= 0 || pitch <= 0) return { breaks: [], pageCount: 1, groups: [] }

  const { breaks, shift, groups } = paginate(units, contentHeight, pitch, options.widowControl ?? true, 0)

  const last = units[n - 1] as LayoutUnit
  const lastBottom = last.bottom + shift
  let pageCount = Math.floor(Math.max(0, lastBottom - EPS) / pitch) + 1
  for (const b of breaks) pageCount = Math.max(pageCount, b.page + 1)
  return { breaks, pageCount, groups }
}

/** One vertical flow: the document, or the content of one cell of a split row. `shift` is what the breaks above it have added. */
function paginate(
  units: readonly LayoutUnit[],
  contentHeight: number,
  pitch: number,
  widowControl: boolean,
  initialShift: number,
): { breaks: PageBreakResult[]; shift: number; groups: PaginationResult['groups'] } {
  const n = units.length
  const breaks: PageBreakResult[] = []
  const groups: PaginationResult['groups'] = []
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
   * Paginates one cell of a split row and hands its breaks (and those of rows split inside it) on as breaks of unit `unitIndex` here.
   * Seen from `inset` higher, a page with the inset kept free at both ends is just a shorter page.
   */
  const runCell = (u: LayoutUnit, unitIndex: number, cell: number, cellUnits: readonly LayoutUnit[], rowTop: number, inset: number, room: number, from: number, row?: number): number => {
    // a line's text box can start a fraction above the cell's content box: it never starts above the row, or a row moved to a page top would begin 0.5 px before it
    const moved = cellUnits.map((c) => ({ ...raise(c, inset), top: Math.max(c.top - inset, rowTop) }))
    const flow = paginate(moved, room, pitch, widowControl, from)
    for (const b of flow.breaks) {
      const deeper = breakPath(b)
      breaks.push({
        unitIndex,
        cell,
        cellUnit: b.unitIndex,
        spacer: b.spacer,
        page: b.page,
        ...(b.repeat ? { repeat: b.repeat } : {}),
        ...(row !== undefined ? { row } : {}),
        ...(deeper.length ? { deeper } : {}),
      })
    }
    for (const g of flow.groups) groups.push({ unitIndex, heights: g.heights, path: [cell, g.unitIndex, ...(g.path ?? [])] })
    return flow.shift
  }

  /**
   * Lets every cell of a split row run over the pages on its own. The row then ends below the longest cell, and everything after it
   * moves down by what the row has grown.
   */
  const splitCells = (u: LayoutUnit, unitIndex: number): void => {
    const inset = Math.max(0, u.cellInset ?? 0)
    const room = contentHeight - 2 * inset
    if (room <= 0) return
    if (u.rows && u.cellRows) {
      splitGroup(u, unitIndex, inset, room)
      return
    }
    let bottom = u.bottom + shift
    ;(u.cells as LayoutUnit[][]).forEach((cellUnits, cell) => {
      if (cellUnits.length === 0) return
      const after = runCell(u, unitIndex, cell, cellUnits, u.top, inset, room, shift)
      bottom = Math.max(bottom, (cellUnits[cellUnits.length - 1] as LayoutUnit).bottom + after + (u.cellTails?.[0] ?? inset))
    })
    shift = bottom - u.bottom
  }

  /**
   * Several rows tied by merged cells. A cell runs over the pages on its own, as in a single split row, but a cell that starts in a lower
   * row begins where the rows above it end: its place is the one measured plus what the rows above have grown. A row is as tall as its
   * own cells and as the cells that end in it need, so a tall merged cell stretches the LAST row it covers (the rows above keep their
   * height), and the heights are handed back to be kept as they are.
   */
  const splitGroup = (u: LayoutUnit, unitIndex: number, inset: number, room: number): void => {
    const rows = u.rows as { top: number; bottom: number }[]
    const spans = u.cellRows as { from: number; to: number }[]
    const cells = u.cells as LayoutUnit[][]
    const base = shift
    const finalBottom = new Array<number>(cells.length).fill(-Infinity)
    const heights: number[] = []
    let growth = 0
    rows.forEach((row, r) => {
      const rowTop = row.top + base + growth
      cells.forEach((cellUnits, cell) => {
        if ((spans[cell] as { from: number }).from !== r || cellUnits.length === 0) return
        const after = runCell(u, unitIndex, cell, cellUnits, row.top, inset, room, base + growth, r)
        finalBottom[cell] = (cellUnits[cellUnits.length - 1] as LayoutUnit).bottom + after + (u.cellTails?.[(spans[cell] as { to: number }).to] ?? inset)
      })
      let height = row.bottom - row.top
      cells.forEach((_, cell) => {
        if ((spans[cell] as { to: number }).to === r && (finalBottom[cell] as number) > -Infinity) height = Math.max(height, (finalBottom[cell] as number) - rowTop)
      })
      heights.push(height)
      growth += height - (row.bottom - row.top)
    })
    groups.push({ unitIndex, heights })
    const last = rows[rows.length - 1] as { bottom: number }
    shift = last.bottom + base + growth - u.bottom
  }

  /**
   * How many of its first lines a block must keep together on a page (the same rule as the break search below): a heading stays whole,
   * and with widow/orphan control a block of two or three lines stays whole and a longer one needs two lines on each side of a cut.
   */
  const firstChunk = (c: readonly LayoutUnit[]): number => {
    const first = c[0] as LayoutUnit
    const count = first.lineCount
    if (count <= 1) return 1
    if ((c[count - 1] as LayoutUnit | undefined)?.keepWithNext) return count
    if (widowControl) return count <= 3 ? count : 2
    return 1
  }

  /**
   * A split row starts on this page only when at least one of its cells gets the first part of its first block onto it: a cell whose
   * first paragraph would move to the next page whole leaves the row with an empty strip at the foot of this page.
   */
  const startsHere = (u: LayoutUnit, pageEnd: number): boolean =>
    (u.cells ?? []).some((c, cell) => {
      // in a group of rows only the cells of the first row can begin here: the others start lower, after them
      if (u.cellRows && (u.cellRows[cell] as { from: number }).from !== 0) return false
      if (c.length === 0) return false
      const first = c[0] as LayoutUnit
      // the cell starts with a row of a table that is split itself: it is that row that has to be able to start here
      if (first.cells) return startsHere(first, pageEnd - (u.cellInset ?? 0))
      const last = c[Math.min(firstChunk(c), c.length) - 1] as LayoutUnit
      return last.bottom + shift + (u.cellInset ?? 0) <= pageEnd + EPS
    })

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
    if (u.load && !u.cells && vbottom > pageEnd + EPS) u.load()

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
        // the copy of the header rows is drawn below the spacer, on the new page, and pushes this row and everything under it down
        const repeat = u.repeat !== undefined && u.repeat > 0 ? u.repeat : 0
        shift += spacer + repeat
        breaks.push(repeat ? { unitIndex: i, spacer, page: p + 1, repeat } : { unitIndex: i, spacer, page: p + 1 })
      }
    }

    if (u.cells) splitCells(u, i)
    i++
  }

  return { breaks, shift, groups }
}

/** A unit seen from `by` higher, with the lines and rows inside it (a split row of a table in a cell has its own). */
function raise(u: LayoutUnit, by: number): LayoutUnit {
  const moved: LayoutUnit = { ...u, top: u.top - by, bottom: u.bottom - by }
  if (u.cells) moved.cells = u.cells.map((cell) => cell.map((line) => raise(line, by)))
  if (u.rows) moved.rows = u.rows.map((row) => ({ top: row.top - by, bottom: row.bottom - by }))
  return moved
}
