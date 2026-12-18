import type { Node as PMNode } from '@tiptap/pm/model'
import type { EditorView } from '@tiptap/pm/view'
import type { LayoutUnit } from '../spec/pagination.js'

/** Where a break goes and what kind of spacer element it needs. */
export interface BreakTarget {
  pos: number
  /** 'row' spacers are table rows; everything else is a block box. */
  kind: 'block' | 'line' | 'row'
  /** For 'row': number of columns to span. */
  columns?: number
  /** For 'row' of a table that repeats its header row: the document positions of the header rows, to draw again at the top of the new page. */
  header?: number[]
}

/** A table row that is taller than a page and is split cell by cell. */
export interface SplitRow {
  /** Index of the row in `units`. */
  unitIndex: number
  tablePos: number
  /** The row, or the first row of a group of rows tied together by merged cells. */
  rowPos: number
  /** Every row of the unit (one entry unless the unit is a group of rows tied by merged cells). */
  rowPositions: number[]
}

export interface Measured {
  units: LayoutUnit[]
  splitRows: SplitRow[]
  /** The text blocks (document positions) with a line taller than the content area of a page: the glyphs of such a line are drawn beyond its box. */
  tallBlocks: number[]
  /** After this, rows that were not measured cell by cell yet stay as they are (the document has changed since it was measured). */
  seal(): void
  /** Resolve the document position (and spacer kind) for the break before unit `index`, or before `cellUnit` of its cell `cell`. */
  target(index: number, cell?: number, cellUnit?: number): BreakTarget | null
}

interface UnitInfo {
  blockPos: number
  node: PMNode
  el: HTMLElement | null
  kind: 'text' | 'atomic' | 'row'
  lineTops: number[]
  lineBottoms: number[]
  columns?: number
  /** For a row of a table that repeats its header row: where the header rows are. */
  header?: number[]
  /** A line of the block is taller than the content area: its glyph boxes stick out of the line box, so its lines are told apart by the middle of the caret. */
  tall?: boolean
}

const CONTAINERS = new Set(['bulletList', 'orderedList', 'listItem', 'blockquote'])
const KEEP_WITH_NEXT = new Set(['heading'])

function countColumns(row: PMNode): number {
  let n = 0
  row.forEach((cell) => {
    n += (cell.attrs.colspan as number | undefined) ?? 1
  })
  return Math.max(1, n)
}

/**
 * `cap` (client pixels; Infinity = no limit) is the tallest a line may be. A line whose glyph boxes are taller is one the browser
 * limits to `cap` (see the `line-height` rule for `data-ddt-tall-line`), with the glyphs centred in that box: its text rectangles
 * are taller than the line box, so its box is worked out from their middle instead.
 */
function textLines(el: HTMLElement, cap = Infinity): { tops: number[]; bottoms: number[]; tall: boolean } {
  const box = el.getBoundingClientRect()
  const range = el.ownerDocument.createRange()
  range.selectNodeContents(el)
  // The glyph box of a font taller than `cap` is taller than the line box the browser makes for it and covers the lines below it
  // (and the small text beside it). Such a rect stands for the line box instead: `cap` high around its middle.
  const rects = Array.from(range.getClientRects())
    .filter((r) => r.height > 0)
    .map((r) => {
      if (!(r.height > cap)) return { top: r.top, bottom: r.bottom, left: r.left, height: r.height, tall: false }
      const mid = (r.top + r.bottom) / 2
      return { top: mid - cap / 2, bottom: mid + cap / 2, left: r.left, height: cap, tall: true }
    })
    .sort((a, b) => a.top - b.top || a.left - b.left)
  if (rects.length === 0) return { tops: [box.top], bottoms: [box.bottom], tall: false }

  // Cluster rects into visual lines: a rect joins the current line when it overlaps it vertically by > 50%.
  const lines: { top: number; bottom: number; tall: boolean }[] = []
  for (const r of rects) {
    const cur = lines[lines.length - 1]
    if (cur) {
      const overlap = Math.min(cur.bottom, r.bottom) - Math.max(cur.top, r.top)
      if (overlap > Math.min(r.height, cur.bottom - cur.top) * 0.5) {
        cur.top = Math.min(cur.top, r.top)
        cur.bottom = Math.max(cur.bottom, r.bottom)
        cur.tall ||= r.tall
        continue
      }
    }
    lines.push({ top: r.top, bottom: r.bottom, tall: r.tall })
  }
  // A line box starts above its text rect by a constant offset (half-leading). The first line's offset is known exactly (paragraph
  // top vs first rect), so it is used for every line of the block, as long as no tall line comes before.
  const first = lines[0] as { top: number; bottom: number; tall: boolean }
  const offset = first.tall ? 0 : Math.max(0, first.top - box.top)
  const tall = lines.map((ln) => ln.tall)
  const tops: number[] = []
  let afterTall = false
  lines.forEach((ln, idx) => {
    const before = lines[idx - 1]
    const topBefore = tops[idx - 1]
    if (idx === 0 || before === undefined || topBefore === undefined) tops.push(box.top)
    // a tall line: its box is `cap` high and the glyphs stick out of it evenly
    else if (tall[idx]) tops.push(ln.top)
    // the line below a tall one starts where its box ends
    else if (tall[idx - 1]) tops.push(topBefore + cap)
    // further below a tall line: as far below the line above as its text is (both have the same half-leading)
    else if (afterTall) tops.push(topBefore + (ln.top - before.top))
    else tops.push(ln.top - offset)
    if (tall[idx]) afterTall = true
  })
  const bottoms: number[] = lines.map((ln, idx) => {
    const next = tops[idx + 1]
    if (next !== undefined) return next
    return tall[idx] ? (tops[idx] as number) + cap : Math.max(box.bottom, ln.bottom)
  })
  return { tops, bottoms, tall: tall.some(Boolean) }
}

/** One flow of units (the document, or one cell of a split row) and what each unit stands for. */
interface Flow {
  units: LayoutUnit[]
  refs: { info: number; line: number }[]
}

/** A cell with nothing to see in it never needs a break, and must not keep its row on a page that has no room for it. */
function isBlank(cell: PMNode): boolean {
  return cell.childCount === 1 && !!cell.firstChild?.isTextblock && cell.firstChild.content.size === 0
}

/** Padding plus border above a cell's content, in client pixels before scaling back. */
function cellInset(el: HTMLElement): number {
  const style = el.ownerDocument.defaultView?.getComputedStyle(el)
  return style ? (parseFloat(style.paddingTop) || 0) + (parseFloat(style.borderTopWidth) || 0) : 0
}

/**
 * Measures the laid-out document. Must be called while NO page spacers are in the DOM.
 * `originY` = client Y of the top of the first page's content area.
 * `scale` = how much the browser magnifies the editor (CSS `zoom` / `transform: scale`): client rects are in
 * magnified pixels, the page metrics are not, so every measured distance is divided by it.
 */
export function measureDocument(view: EditorView, originY: number, scale: number, contentHeight: number, capLines = false, repeatHeaders = true): Measured {
  const infos: UnitInfo[] = []
  const main: Flow = { units: [], refs: [] }
  const cellFlows = new Map<number, Flow[]>()
  const splitRows: SplitRow[] = []
  const tallBlocks: number[] = []
  // a line is never taller than the content area of a page (the `tallLineOverflow` option)
  const lineCap = capLines ? contentHeight * scale : Infinity
  let sealed = false

  interface Anc {
    node: PMNode
    pos: number
  }

  /** Move the break position before every container for which this block is the first child. */
  const climb = (pos: number, anc: Anc[]): number => {
    let p = pos
    for (let d = anc.length - 1; d >= 0; d--) {
      const a = anc[d] as Anc
      if (p !== a.pos + 1) break
      p = a.pos
    }
    return p
  }

  let blockId = 0
  const addBlock = (flow: Flow, info: UnitInfo, keepWithNext: boolean) => {
    const idx = infos.length
    infos.push(info)
    const count = info.lineTops.length
    for (let l = 0; l < count; l++) {
      const u: LayoutUnit = {
        top: ((info.lineTops[l] as number) - originY) / scale,
        bottom: ((info.lineBottoms[l] as number) - originY) / scale,
        blockId,
        lineIndex: l,
        lineCount: count,
      }
      if (keepWithNext && l === count - 1) u.keepWithNext = true
      flow.units.push(u)
      flow.refs.push({ info: idx, line: l })
    }
    blockId++
  }

  const visit = (flow: Flow, node: PMNode, pos: number, anc: Anc[]): void => {
    const name = node.type.name
    if (node.isTextblock) {
      const el = view.nodeDOM(pos) as HTMLElement | null
      if (!el || !(el instanceof HTMLElement)) return
      const { tops, bottoms, tall } = textLines(el, lineCap)
      if (tall) tallBlocks.push(pos)
      addBlock(
        flow,
        { blockPos: climb(pos, anc), node, el, kind: 'text', lineTops: tops, lineBottoms: bottoms, tall },
        KEEP_WITH_NEXT.has(name),
      )
      return
    }
    if (CONTAINERS.has(name)) {
      node.forEach((child, offset) => {
        visit(flow, child, pos + 1 + offset, [...anc, { node, pos }])
      })
      return
    }
    // The rows of a table are units of their own, in the document and (since 0.17.11) in a cell of a row that is split over pages:
    // a table inside a cell is cut between its rows, as Word does. A row of such a table is not split itself, and a table inside
    // that row stays one box with it (one level of nesting is cut; a nested row taller than a page still runs over the page end).
    if (name === 'table') {
      // A cell with rowspan > 1 ties the rows it covers together: a page break between two of them would put the
      // spacer row inside the cell (the rows below shift one column left). Such rows form ONE unit, so the break
      // can only come before a row that no cell above reaches into.
      let pending: number[] = []
      interface Member {
        pos: number
        node: PMNode
        top: number
        bottom: number
      }
      const groups: { pos: number; node: PMNode; el: HTMLElement; top: number; bottom: number; rows: number; members: Member[] }[] = []
      node.forEach((row, offset) => {
        const rowPos = pos + 1 + offset
        const el = view.nodeDOM(rowPos) as HTMLElement | null
        if (!el || !(el instanceof HTMLElement)) return
        const r = el.getBoundingClientRect()
        const covered = pending.some((n) => n > 0)
        const next = pending.map((n) => Math.max(0, n - 1))
        let col = 0
        row.forEach((cell) => {
          while ((pending[col] ?? 0) > 0) col++
          const span = (cell.attrs.colspan as number | undefined) ?? 1
          const rows = (cell.attrs.rowspan as number | undefined) ?? 1
          for (let k = 0; k < span; k++) next[col + k] = Math.max(next[col + k] ?? 0, rows - 1)
          col += span
        })
        pending = next
        const last = groups[groups.length - 1]
        const member = { pos: rowPos, node: row, top: r.top, bottom: r.bottom }
        if (covered && last) {
          last.bottom = r.bottom
          last.rows++
          last.members.push(member)
        } else groups.push({ pos: rowPos, node: row, el, top: r.top, bottom: r.bottom, rows: 1, members: [member] })
      })
      // The header rows at the top of a table stay with the first row under them (as long as the table has one).
      let headerRows = 0
      while (headerRows < groups.length && isHeaderRow((groups[headerRows] as (typeof groups)[number]).node)) headerRows++
      if (headerRows === groups.length) headerRows = 0
      // A table at the top level of the document that asks for it draws its header rows again at the top of every page it continues
      // on (Word does not do it for a table inside a cell, and neither does this). Header rows that take up half a page or more are
      // not repeated: the copy would leave too little room for anything else.
      const headerBlock = headerRows > 0 ? ((groups[headerRows - 1] as (typeof groups)[number]).bottom - (groups[0] as (typeof groups)[number]).top) / scale : 0
      const repeat = repeatHeaders && flow === main && node.attrs.repeatHeader === true && headerBlock > 0 && headerBlock <= contentHeight / 2 ? headerBlock : 0
      const headerPositions = repeat ? groups.slice(0, headerRows).flatMap((g) => g.members.map((m) => m.pos)) : undefined
      groups.forEach((g, index) => {
        const body = repeat > 0 && index >= headerRows
        // a row that cannot fit under the copy of the header on a page of its own is cut like a row taller than a page
        const tall = (g.bottom - g.top) / scale > contentHeight - (body ? repeat : 0)
        addBlock(
          flow,
          { blockPos: g.pos, node: g.node, el: g.el, kind: 'row', lineTops: [g.top], lineBottoms: [g.bottom], columns: countColumns(g.node), header: body ? headerPositions : undefined },
          index < headerRows && !tall,
        )
        if (body) (flow.units[flow.units.length - 1] as LayoutUnit).repeat = repeat
        // Every row, or group of rows tied by a merged cell, can be cut where a page ends: its cells run over the pages on their own.
        // (The pagination moves the whole row to the next page when no cell can get a line onto this one.) The cells are measured only
        // when the row reaches the end of a page, which is where it matters.
        if (flow !== main) return
        const unitIndex = flow.units.length - 1
        const unit = flow.units[unitIndex] as LayoutUnit
        // a row cut over pages shows the copy of the header rows above each part (not a group of rows tied by merged cells)
        const again = body && g.rows === 1 ? repeat : 0
        if (tall) splitRow(unitIndex, pos, g.members, again)
        else {
          unit.load = () => {
            if (sealed) return
            unit.load = undefined
            splitRow(unitIndex, pos, g.members, again)
          }
        }
      })
      return
    }
    // Any other block (image, rule, opaque node, ...) is atomic.
    const el = view.nodeDOM(pos) as HTMLElement | null
    if (!el || !(el instanceof HTMLElement)) return
    const r = el.getBoundingClientRect()
    addBlock(flow, { blockPos: climb(pos, anc), node, el, kind: 'atomic', lineTops: [r.top], lineBottoms: [r.bottom] }, false)
  }

  function isHeaderRow(row: PMNode): boolean {
    let header = row.childCount > 0
    row.forEach((cell) => {
      if (cell.type.name !== 'tableHeader') header = false
    })
    return header
  }

  function splitRow(unitIndex: number, tablePos: number, members: { pos: number; node: PMNode; top: number; bottom: number }[], repeat: number): void {
    const flows: Flow[] = []
    const spans: { from: number; to: number }[] = []
    let inset = 0
    members.forEach((member, rowIndex) => {
      member.node.forEach((cell, cellOffset) => {
        const cellPos = member.pos + 1 + cellOffset
        const flow: Flow = { units: [], refs: [] }
        flows.push(flow)
        // a merged cell covers the rows below it, as far as the group goes
        const covered = Math.max(1, Math.min(members.length - rowIndex, (cell.attrs.rowspan as number | undefined) ?? 1))
        spans.push({ from: rowIndex, to: rowIndex + covered - 1 })
        const el = view.nodeDOM(cellPos) as HTMLElement | null
        if (!el || !(el instanceof HTMLElement) || isBlank(cell)) return
        inset = Math.max(inset, cellInset(el))
        // No ancestors: a break position never climbs out of the cell.
        cell.forEach((child, offset) => visit(flow, child, cellPos + 1 + offset, []))
      })
    })
    // Each part of a cell on a later page starts below the copy of the header rows. Not in a row with a table in one of its cells: the
    // rows of that table can be cut by a page, and a copy cannot be drawn between them, so the part of the cell there would run under it.
    const nested = flows.some((f) => f.refs.some((ref) => (infos[ref.info] as UnitInfo).kind === 'row'))
    if (repeat > 0 && !nested) for (const f of flows) f.units.forEach((u) => { u.repeat = repeat })
    const unit = main.units[unitIndex] as LayoutUnit
    unit.cells = flows.map((f) => f.units)
    unit.cellInset = inset
    if (members.length > 1) {
      unit.rows = members.map((m) => ({ top: (m.top - originY) / scale, bottom: (m.bottom - originY) / scale }))
      unit.cellRows = spans
    }
    // how far the tallest cell of each row ends above the row's bottom: the padding and border as the browser really lays them out
    const tails: number[] = members.map((m, r) => {
      const rowBottom = (m.bottom - originY) / scale
      let tail = Infinity
      flows.forEach((f, cell) => {
        const last = f.units[f.units.length - 1]
        if (last && (spans[cell] as { to: number }).to === r) tail = Math.min(tail, rowBottom - last.bottom)
      })
      return Number.isFinite(tail) && tail >= 0 ? tail : inset
    })
    unit.cellTails = tails
    cellFlows.set(unitIndex, flows)
    splitRows.push({ unitIndex, tablePos, rowPos: (members[0] as { pos: number }).pos, rowPositions: members.map((m) => m.pos) })
  }

  view.state.doc.forEach((node, offset) => visit(main, node, offset, []))

  const linePos = (info: UnitInfo, line: number): number | null => {
    if (line === 0) return info.blockPos
    // Find the first document position whose caret is at or below the line's top.
    const tops = info.lineTops
    const prevBottom = info.lineBottoms[line - 1] as number
    const threshold = (prevBottom + (tops[line] as number)) / 2 - 1
    return findLineStart(view, info, threshold)
  }

  return {
    units: main.units,
    splitRows,
    tallBlocks,
    seal: () => {
      sealed = true
    },
    target(index: number, cell?: number, cellUnit?: number): BreakTarget | null {
      const ui = cell === undefined ? main.refs[index] : cellFlows.get(index)?.[cell]?.refs[cellUnit as number]
      if (!ui) return null
      const info = infos[ui.info] as UnitInfo
      if (info.kind === 'row') return { pos: info.blockPos, kind: 'row', columns: info.columns ?? 1, ...(info.header ? { header: info.header } : {}) }
      if (ui.line === 0 || info.kind !== 'text') return { pos: info.blockPos, kind: 'block' }
      const pos = linePos(info, ui.line)
      return pos == null ? null : { pos, kind: 'line' }
    },
  }
}

/** Binary search for the smallest position inside the textblock whose caret top >= threshold. */
function findLineStart(view: EditorView, info: UnitInfo, threshold: number): number | null {
  // Text positions inside the textblock node.
  const el = info.el
  if (!el) return null
  const pmPos = view.posAtDOM(el, 0)
  const startPos = pmPos
  const endPos = startPos + contentSize(info.node)
  let lo = startPos
  let hi = endPos
  const below = (p: number): boolean => {
    try {
      const caret = view.coordsAtPos(p, 1)
      return (info.tall ? (caret.top + caret.bottom) / 2 : caret.top) >= threshold
    } catch {
      return false
    }
  }
  if (!below(hi)) return null
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (below(mid)) hi = mid
    else lo = mid + 1
  }
  return lo > startPos ? lo : null
}

function contentSize(node: PMNode): number {
  return node.content.size
}
