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
  /** On the LAST unit of a block that must stay on the same page as the block after it (headings). */
  keepWithNext?: boolean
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
  const widowControl = options.widowControl ?? true
  const { contentHeight, pitch } = geo
  const n = units.length
  if (n === 0 || contentHeight <= 0 || pitch <= 0) return { breaks: [], pageCount: 1 }

  const breaks: PageBreakResult[] = []
  const shiftAt: number[] = new Array<number>(n).fill(0)
  const forced = new Set<number>()
  let shift = 0
  let i = 0
  let guard = 0
  const maxIterations = n * 8 + 1000

  /** Index of the first unit of the block that unit `idx` belongs to. */
  const blockStart = (idx: number): number => {
    const u = units[idx] as LayoutUnit
    return Math.max(0, idx - u.lineIndex)
  }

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
    else needBreak = vtop >= pageEnd - EPS || (vbottom > pageEnd + EPS && !atPageTop)

    if (!needBreak) {
      i++
      continue
    }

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
    i++
  }

  const last = units[n - 1] as LayoutUnit
  const lastBottom = last.bottom + shift
  const pageCount = Math.max(breaks.length + 1, Math.floor(Math.max(0, lastBottom - EPS) / pitch) + 1)
  return { breaks, pageCount }
}
