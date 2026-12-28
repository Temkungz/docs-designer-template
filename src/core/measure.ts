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

/** A table row that a page can end in and that is split cell by cell. */
export interface SplitRow {
  /** Index of the row in `units`; for a row of a table inside a split row, the index of the outermost row. */
  unitIndex: number
  tablePos: number
  /** The row, or the first row of a group of rows tied together by merged cells. */
  rowPos: number
  /** Every row of the unit (one entry unless the unit is a group of rows tied by merged cells). */
  rowPositions: number[]
  /**
   * For a row of a table inside a split row (split itself because it is too tall for any page): the way to it from `units[unitIndex]`,
   * [cell, unit] for each level. Its table needs no marks of its own: what the outermost table hides between the pages covers it.
   */
  path?: number[]
}

export interface Measured {
  units: LayoutUnit[]
  splitRows: SplitRow[]
  /** The text blocks (document positions) with a line taller than the content area of a page: the glyphs of such a line are drawn beyond its box. */
  tallBlocks: number[]
  /** For each entry of `units`: the block (index in the assembled list) it comes from, and its index within that block. */
  unitBlock: number[]
  unitLocal: number[]
  /** Blocks of a table whose rows had to be measured cell by cell while breaks were drawn in it: measure them again without, then assemble again. */
  unready: Set<number>
  /** After this, rows that were not measured cell by cell yet stay as they are (the document has changed since it was measured). */
  seal(): void
  /**
   * Resolve the document position (and spacer kind) for the break before unit `index`, or inside it at `path` ([cell, unit] for each
   * level of split rows, as in `PageBreakResult.deeper`). A break inside a paragraph is found on the page: there must be no break drawn in that paragraph then.
   */
  target(index: number, path?: readonly number[]): BreakTarget | null
  /** The same without looking at the page: null as the position of a break inside a paragraph. */
  place(index: number, path?: readonly number[]): { kind: BreakTarget['kind']; pos: number | null } | null
}

export interface MeasureSettings {
  /** How much the browser magnifies the editor (CSS `zoom` / `transform: scale`): client rects are in magnified pixels, the page metrics are not. */
  scale: number
  contentHeight: number
  /** A line is never taller than the content area of a page (the `tallLineOverflow` option). */
  capLines: boolean
  repeatHeaders: boolean
}

interface Ancestor {
  node: PMNode
  pos: number
}

/** What the document is measured by: every block that is not a container (lists and quotes are walked into). */
export interface Block {
  node: PMNode
  pos: number
  ancestors: Ancestor[]
}

/** A paragraph, an atomic block or a table row inside a measured block. Positions count from the start of the block. */
interface UnitInfo {
  rel: number
  /** Where a break in front of it goes: before every container inside the block that it is the first thing of. */
  before: number
  node: PMNode
  kind: 'text' | 'atomic' | 'row'
  /** From the top of the element of the node. */
  lineTops: number[]
  lineBottoms: number[]
  columns?: number
  /** For a row of a table that repeats its header row: where the header rows are. */
  header?: number[]
  /** A line of the block is taller than the content area: its glyph boxes stick out of the line box, so its lines are told apart by the middle of the caret. */
  tall?: boolean
  /** For a row of a table in a cell that is too tall for any page: its cells, to be split like those of a row of the document. */
  split?: RowCells
}

/** One flow of units (the block, or one cell of a split row) and what each unit stands for. */
interface Flow {
  units: LayoutUnit[]
  refs: { info: number; line: number }[]
}

/** The cells of a row (or a group of rows tied by merged cells) that was measured cell by cell. */
interface RowCells {
  flows: Flow[]
  inset: number
  tails: number[]
  rows?: { top: number; bottom: number }[]
  cellRows?: { from: number; to: number }[]
  rowRels: number[]
  tableRel: number
}

/**
 * Everything measured of one block, from its own top edge and its own start: it stays true while the block does not change, wherever
 * the edits around it move it.
 */
export interface BlockLayout {
  height: number
  units: LayoutUnit[]
  refs: { info: number; line: number }[]
  infos: UnitInfo[]
  /** How many paragraphs and boxes the units belong to (`blockId` counts from 0 within the block). */
  blocks: number
  /** The cells of rows that were measured cell by cell, by the index of their unit. */
  rows: Map<number, RowCells>
  /**
   * Rows whose cells are only looked at when the row reaches the end of a page, by the index of their unit: the function measures them into
   * `rows` (false when the table has breaks drawn in it). The entry stays after that, so that a row that was measured once is still taken
   * cell by cell only where it reaches the end of a page.
   */
  lazy: Map<number, (pos: number) => boolean>
  tall: number[]
  /**
   * Lines that the browser was seen to push past the end of their page once a break was drawn under them, by unit ("12", or
   * "12:0:3" for a line in a cell): where on its page each stood then. The mark holds only while it stands there.
   */
  tight: Map<string, number>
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

/** A cell with nothing to see in it never needs a break, and must not keep its row on a page that has no room for it. */
function isBlank(cell: PMNode): boolean {
  return cell.childCount === 1 && !!cell.firstChild?.isTextblock && cell.firstChild.content.size === 0
}

/** Padding plus border above a cell's content, in client pixels before scaling back. */
function cellInset(el: HTMLElement): number {
  const style = el.ownerDocument.defaultView?.getComputedStyle(el)
  return style ? (parseFloat(style.paddingTop) || 0) + (parseFloat(style.borderTopWidth) || 0) : 0
}

function isHeaderRow(row: PMNode): boolean {
  let header = row.childCount > 0
  row.forEach((cell) => {
    if (cell.type.name !== 'tableHeader') header = false
  })
  return header
}

/** Move a break position before every container for which the block at `pos` is the first child. */
function climb(pos: number, ancestors: readonly Ancestor[]): number {
  let p = pos
  for (let d = ancestors.length - 1; d >= 0; d--) {
    const a = ancestors[d] as Ancestor
    if (p !== a.pos + 1) break
    p = a.pos
  }
  return p
}

/** The blocks of the document in order (see `Block`). */
export function blocksOf(doc: PMNode): Block[] {
  const out: Block[] = []
  const walk = (node: PMNode, pos: number, ancestors: Ancestor[]): void => {
    if (!node.isTextblock && CONTAINERS.has(node.type.name)) {
      const inside = [...ancestors, { node, pos }]
      node.forEach((child, offset) => walk(child, pos + 1 + offset, inside))
    } else out.push({ node, pos, ancestors })
  }
  doc.forEach((node, offset) => walk(node, offset, []))
  return out
}

/**
 * Measures one block. Must be called while NO page spacers are in it (spacers elsewhere do not matter).
 * Null when the block has no element on the page.
 */
export function measureBlock(view: EditorView, block: Block, settings: MeasureSettings): BlockLayout | null {
  const { scale, contentHeight, repeatHeaders } = settings
  const root = view.nodeDOM(block.pos)
  if (!(root instanceof HTMLElement)) return null
  const rootRect = root.getBoundingClientRect()
  const layout: BlockLayout = {
    height: rootRect.height / scale,
    units: [],
    refs: [],
    infos: [],
    blocks: 0,
    rows: new Map(),
    lazy: new Map(),
    tall: [],
    tight: new Map(),
  }
  const main: Flow = { units: layout.units, refs: layout.refs }
  const lineCap = settings.capLines ? contentHeight * scale : Infinity
  let blockId = 0

  /** Where lengths count from: a client y, and what that y is from the top of the block. */
  interface Origin {
    y: number
    add: number
  }

  const addBlock = (flow: Flow, info: UnitInfo, offset: number, keepWithNext: boolean) => {
    const idx = layout.infos.length
    layout.infos.push(info)
    const count = info.lineTops.length
    for (let l = 0; l < count; l++) {
      const u: LayoutUnit = {
        top: offset + (info.lineTops[l] as number),
        bottom: offset + (info.lineBottoms[l] as number),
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

  /**
   * `start` is the position of the block now, `rel` the position of `node` from it. In a cell of a split row, `room` is what a page
   * leaves for the content of the cell.
   */
  const visit = (flow: Flow, node: PMNode, start: number, rel: number, anc: Ancestor[], origin: Origin, room: number): void => {
    const name = node.type.name
    if (node.isTextblock) {
      const el = view.nodeDOM(start + rel)
      if (!(el instanceof HTMLElement)) return
      const { tops, bottoms, tall } = textLines(el, lineCap)
      const top = el.getBoundingClientRect().top
      if (tall) layout.tall.push(rel)
      addBlock(
        flow,
        { rel, before: climb(rel, anc), node, kind: 'text', lineTops: tops.map((t) => (t - top) / scale), lineBottoms: bottoms.map((b) => (b - top) / scale), tall },
        (top - origin.y) / scale + origin.add,
        KEEP_WITH_NEXT.has(name),
      )
      return
    }
    if (CONTAINERS.has(name)) {
      const inside = [...anc, { node, pos: rel }]
      node.forEach((child, offset) => visit(flow, child, start, rel + 1 + offset, inside, origin, room))
      return
    }
    // The rows of a table are units of their own, in the document and (since 0.17.11) in a cell of a row that is split over pages:
    // a table inside a cell is cut between its rows, as Word does. A row of such a table stays whole when a page can hold it; one
    // that is too tall for any page is split like a row of the document (since 0.33.2), and so is a table inside that row.
    if (name === 'table') {
      table(flow, node, start, rel, origin, room)
      return
    }
    // Any other block (image, rule, opaque node, ...) is atomic.
    const el = view.nodeDOM(start + rel)
    if (!(el instanceof HTMLElement)) return
    const r = el.getBoundingClientRect()
    addBlock(flow, { rel, before: climb(rel, anc), node, kind: 'atomic', lineTops: [0], lineBottoms: [r.height / scale] }, (r.top - origin.y) / scale + origin.add, false)
  }

  interface Member {
    rel: number
    node: PMNode
    /** From the top of the block. */
    top: number
    bottom: number
  }

  const table = (flow: Flow, node: PMNode, start: number, rel: number, origin: Origin, room: number): void => {
    // A cell with rowspan > 1 ties the rows it covers together: a page break between two of them would put the
    // spacer row inside the cell (the rows below shift one column left). Such rows form ONE unit, so the break
    // can only come before a row that no cell above reaches into.
    let pending: number[] = []
    const groups: { rel: number; node: PMNode; top: number; bottom: number; rows: number; members: Member[] }[] = []
    node.forEach((row, offset) => {
      const rowRel = rel + 1 + offset
      const el = view.nodeDOM(start + rowRel)
      if (!(el instanceof HTMLElement)) return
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
      const top = (r.top - origin.y) / scale + origin.add
      const bottom = (r.bottom - origin.y) / scale + origin.add
      const last = groups[groups.length - 1]
      const member = { rel: rowRel, node: row, top, bottom }
      if (covered && last) {
        last.bottom = bottom
        last.rows++
        last.members.push(member)
      } else groups.push({ rel: rowRel, node: row, top, bottom, rows: 1, members: [member] })
    })
    // The header rows at the top of a table stay with the first row under them (as long as the table has one).
    let headerRows = 0
    while (headerRows < groups.length && isHeaderRow((groups[headerRows] as (typeof groups)[number]).node)) headerRows++
    if (headerRows === groups.length) headerRows = 0
    // A table at the top level of the document that asks for it draws its header rows again at the top of every page it continues
    // on (Word does not do it for a table inside a cell, and neither does this). Header rows that take up half a page or more are
    // not repeated: the copy would leave too little room for anything else.
    const headerBlock = headerRows > 0 ? (groups[headerRows - 1] as (typeof groups)[number]).bottom - (groups[0] as (typeof groups)[number]).top : 0
    const repeat = repeatHeaders && flow === main && node.attrs.repeatHeader === true && headerBlock > 0 && headerBlock <= contentHeight / 2 ? headerBlock : 0
    const headerRels = repeat ? groups.slice(0, headerRows).flatMap((g) => g.members.map((m) => m.rel)) : undefined
    groups.forEach((g, index) => {
      const body = repeat > 0 && index >= headerRows
      // a row that cannot fit under the copy of the header on a page of its own is cut like a row taller than a page
      const tall = g.bottom - g.top > contentHeight - (body ? repeat : 0)
      addBlock(
        flow,
        { rel: g.rel, before: g.rel, node: g.node, kind: 'row', lineTops: [0], lineBottoms: [g.bottom - g.top], columns: countColumns(g.node), header: body ? headerRels : undefined },
        g.top,
        index < headerRows && !tall,
      )
      if (body) (flow.units[flow.units.length - 1] as LayoutUnit).repeat = repeat
      // In a cell, a row is only split when no page can hold it: the pagination moves a row that fits a page there as a whole.
      if (flow !== main) {
        if (g.bottom - g.top > room + 0.5) (layout.infos[layout.infos.length - 1] as UnitInfo).split = measureCells(start, rel, g.members, 0)
        return
      }
      // Every row, or group of rows tied by a merged cell, can be cut where a page ends: its cells run over the pages on their own.
      // (The pagination moves the whole row to the next page when no cell can get a line onto this one.) The cells are measured only
      // when the row reaches the end of a page, which is where it matters.
      const unitIndex = flow.units.length - 1
      // a row cut over pages shows the copy of the header rows above each part (not a group of rows tied by merged cells)
      const again = body && g.rows === 1 ? repeat : 0
      if (tall) layout.rows.set(unitIndex, measureCells(start, rel, g.members, again))
      else {
        layout.lazy.set(unitIndex, (now) => {
          const el = view.nodeDOM(now + rel)
          // the cells are measured as they are without breaks: a table that has some drawn in it looks different (its borders, for one)
          if (!(el instanceof HTMLElement) || el.hasAttribute('data-ddt-split') || el.querySelector('.ddt-pagebreak,.ddt-rh-gap,[data-ddt-pin]')) return false
          layout.rows.set(unitIndex, measureCells(now, rel, g.members, again))
          return true
        })
      }
    })
  }

  const measureCells = (start: number, tableRel: number, members: Member[], repeat: number): RowCells => {
    const flows: Flow[] = []
    const spans: { from: number; to: number }[] = []
    let inset = 0
    // The padding and border of the cells first: the rows of a table in one of them need to know how much room a page leaves.
    for (const member of members) {
      member.node.forEach((cell, cellOffset) => {
        const el = view.nodeDOM(start + member.rel + 1 + cellOffset)
        if (el instanceof HTMLElement && !isBlank(cell)) inset = Math.max(inset, cellInset(el))
      })
    }
    members.forEach((member, rowIndex) => {
      const row = view.nodeDOM(start + member.rel)
      const origin = { y: row instanceof HTMLElement ? row.getBoundingClientRect().top : 0, add: member.top }
      member.node.forEach((cell, cellOffset) => {
        const cellRel = member.rel + 1 + cellOffset
        const flow: Flow = { units: [], refs: [] }
        flows.push(flow)
        // a merged cell covers the rows below it, as far as the group goes
        const covered = Math.max(1, Math.min(members.length - rowIndex, (cell.attrs.rowspan as number | undefined) ?? 1))
        spans.push({ from: rowIndex, to: rowIndex + covered - 1 })
        const el = view.nodeDOM(start + cellRel)
        if (!(el instanceof HTMLElement) || isBlank(cell)) return
        // No ancestors: a break position never climbs out of the cell.
        cell.forEach((child, offset) => visit(flow, child, start, cellRel + 1 + offset, [], origin, contentHeight - 2 * inset))
      })
    })
    // Each part of a cell on a later page starts below the copy of the header rows. Not in a row with a table in one of its cells: the
    // rows of that table can be cut by a page, and a copy cannot be drawn between them, so the part of the cell there would run under it.
    const nested = flows.some((f) => f.refs.some((ref) => (layout.infos[ref.info] as UnitInfo).kind === 'row'))
    if (repeat > 0 && !nested) for (const f of flows) f.units.forEach((u) => { u.repeat = repeat })
    // how far the tallest cell of each row ends above the row's bottom: the padding and border as the browser really lays them out
    const tails: number[] = members.map((m, r) => {
      let tail = Infinity
      flows.forEach((f, cell) => {
        const last = f.units[f.units.length - 1]
        if (last && (spans[cell] as { to: number }).to === r) tail = Math.min(tail, m.bottom - last.bottom)
      })
      return Number.isFinite(tail) && tail >= 0 ? tail : inset
    })
    const cells: RowCells = { flows, inset, tails, rowRels: members.map((m) => m.rel), tableRel }
    if (members.length > 1) {
      cells.rows = members.map((m) => ({ top: m.top, bottom: m.bottom }))
      cells.cellRows = spans
    }
    return cells
  }

  visit(main, block.node, block.pos, 0, [], { y: rootRect.top, add: 0 }, contentHeight)
  layout.blocks = blockId
  return layout
}

/** The distance from the block above (from `originY` for the first one) to this block, as laid out with no page spacer between them. */
export function gapAbove(view: EditorView, above: Block | null, block: Block, originY: number, scale: number): number {
  const el = view.nodeDOM(block.pos)
  if (!(el instanceof HTMLElement)) return 0
  const prev = above ? view.nodeDOM(above.pos) : null
  return (el.getBoundingClientRect().top - (prev instanceof HTMLElement ? prev.getBoundingClientRect().bottom : originY)) / scale
}

/**
 * Puts the measured blocks under each other: the units of the whole document, from the top of the first page's content area.
 * `gaps[i]` is the distance above block `i` (see `gapAbove`). The full layout and the one after an edit both come from here, so they
 * cannot differ unless a block that was not measured again did change.
 */
export function assemble(view: EditorView, blocks: readonly Block[], layouts: readonly (BlockLayout | null)[], gaps: readonly number[], settings: MeasureSettings): Measured {
  const units: LayoutUnit[] = []
  const unitBlock: number[] = []
  const unitLocal: number[] = []
  const splitRows: SplitRow[] = []
  const tallBlocks: number[] = []
  const unready = new Set<number>()
  let sealed = false

  /** Gives a row unit its cells, and the rows of tables in them theirs; `path` is the way to the row from the unit `index`. */
  const attach = (unit: LayoutUnit, index: number, pos: number, cells: RowCells, top: number, layout: BlockLayout, local: number, path: number[]): void => {
    const move = <T extends { top: number; bottom: number }>(u: T): T => ({ ...u, top: u.top + top, bottom: u.bottom + top })
    splitRows.push({
      unitIndex: index,
      tablePos: pos + cells.tableRel,
      rowPos: pos + (cells.rowRels[0] as number),
      rowPositions: cells.rowRels.map((r) => pos + r),
      ...(path.length ? { path } : {}),
    })
    unit.cells = cells.flows.map((f, cell) =>
      f.units.map((u, k) => {
        const moved = move(u)
        const at = [...path, cell, k]
        if (layout.tight.size && layout.tight.has(`${local}:${at.join(':')}`)) moved.bottom += settings.contentHeight
        const inner = (layout.infos[(f.refs[k] as { info: number }).info] as UnitInfo).split
        if (inner) attach(moved, index, pos, inner, top, layout, local, at)
        return moved
      }),
    )
    unit.cellInset = cells.inset
    unit.cellTails = cells.tails
    if (cells.rows) {
      unit.rows = cells.rows.map(move)
      unit.cellRows = cells.cellRows
    }
  }

  let y = 0
  let blockBase = 0
  blocks.forEach((block, i) => {
    const layout = layouts[i]
    if (!layout) return
    y += gaps[i] ?? 0
    const top = y
    layout.units.forEach((u, local) => {
      const unit: LayoutUnit = { ...u, top: u.top + top, bottom: u.bottom + top, blockId: u.blockId + blockBase }
      if (layout.tight.size && layout.tight.has(String(local))) unit.bottom += settings.contentHeight
      const index = units.length
      units.push(unit)
      unitBlock.push(i)
      unitLocal.push(local)
      const lazy = layout.lazy.get(local)
      if (lazy) {
        unit.load = () => {
          if (sealed) return
          unit.load = undefined
          if (!layout.rows.has(local) && !lazy(block.pos)) {
            unready.add(i)
            return
          }
          attach(unit, index, block.pos, layout.rows.get(local) as RowCells, top, layout, local, [])
        }
      } else {
        const cells = layout.rows.get(local)
        if (cells) attach(unit, index, block.pos, cells, top, layout, local, [])
      }
    })
    blockBase += layout.blocks
    for (const rel of layout.tall) tallBlocks.push(block.pos + rel)
    y += layout.height
  })

  const find = (index: number, path: readonly number[]) => {
    const i = unitBlock[index]
    if (i === undefined) return null
    const block = blocks[i] as Block
    const layout = layouts[i] as BlockLayout
    const local = unitLocal[index] as number
    let ref = layout.refs[local]
    let cells = layout.rows.get(local)
    for (let at = 0; ref && at < path.length; at += 2) {
      ref = cells?.flows[path[at] as number]?.refs[path[at + 1] as number]
      cells = ref ? (layout.infos[ref.info] as UnitInfo).split : undefined
    }
    if (!ref) return null
    const info = layout.infos[ref.info] as UnitInfo
    const before = !path.length && info.rel === 0 && info.kind !== 'row' ? climb(block.pos, block.ancestors) : block.pos + info.before
    return { block, info, line: ref.line, before }
  }

  const place: Measured['place'] = (index, path = []) => {
    const found = find(index, path)
    if (!found) return null
    const { info, line, before } = found
    if (info.kind === 'row') return { kind: 'row', pos: before }
    if (line === 0 || info.kind !== 'text') return { kind: 'block', pos: before }
    return { kind: 'line', pos: null }
  }

  return {
    units,
    splitRows,
    tallBlocks,
    unitBlock,
    unitLocal,
    unready,
    seal: () => {
      sealed = true
    },
    place,
    target(index, path = []): BreakTarget | null {
      const found = find(index, path)
      if (!found) return null
      const { block, info, line, before } = found
      if (info.kind === 'row') return { pos: before, kind: 'row', columns: info.columns ?? 1, ...(info.header ? { header: info.header.map((r) => block.pos + r) } : {}) }
      if (line === 0 || info.kind !== 'text') return { pos: before, kind: 'block' }
      const el = view.nodeDOM(block.pos + info.rel)
      if (!(el instanceof HTMLElement)) return null
      // Find the first document position whose caret is at or below the line's top.
      const middle = ((info.lineBottoms[line - 1] as number) + (info.lineTops[line] as number)) / 2
      const pos = findLineStart(view, el, info, el.getBoundingClientRect().top + middle * settings.scale - 1)
      return pos == null ? null : { pos, kind: 'line' }
    },
  }
}

/** Binary search for the smallest position inside the textblock whose caret top >= threshold. */
function findLineStart(view: EditorView, el: HTMLElement, info: UnitInfo, threshold: number): number | null {
  // Text positions inside the textblock node.
  const pmPos = view.posAtDOM(el, 0)
  const startPos = pmPos
  const endPos = startPos + info.node.content.size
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
