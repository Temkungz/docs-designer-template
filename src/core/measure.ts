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
}

export interface Measured {
  units: LayoutUnit[]
  /** Resolve the document position (and spacer kind) for the break before unit `index`. */
  target(index: number): BreakTarget | null
}

interface UnitInfo {
  blockPos: number
  node: PMNode
  el: HTMLElement | null
  kind: 'text' | 'atomic' | 'row'
  lineTops: number[]
  lineBottoms: number[]
  columns?: number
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

function textLines(el: HTMLElement): { tops: number[]; bottoms: number[] } {
  const box = el.getBoundingClientRect()
  const range = el.ownerDocument.createRange()
  range.selectNodeContents(el)
  const rects = Array.from(range.getClientRects())
    .filter((r) => r.height > 0)
    .sort((a, b) => a.top - b.top || a.left - b.left)
  if (rects.length === 0) return { tops: [box.top], bottoms: [box.bottom] }

  // Cluster rects into visual lines: a rect joins the current line when it overlaps it vertically by > 50%.
  const lines: { top: number; bottom: number }[] = []
  for (const r of rects) {
    const cur = lines[lines.length - 1]
    if (cur) {
      const overlap = Math.min(cur.bottom, r.bottom) - Math.max(cur.top, r.top)
      if (overlap > Math.min(r.height, cur.bottom - cur.top) * 0.5) {
        cur.top = Math.min(cur.top, r.top)
        cur.bottom = Math.max(cur.bottom, r.bottom)
        continue
      }
    }
    lines.push({ top: r.top, bottom: r.bottom })
  }
  // A line box starts above its text rect by a constant offset (half-leading). The first line's
  // offset is known exactly (paragraph top vs first rect), so use it for every line of the block.
  const first = lines[0] as { top: number; bottom: number }
  const offset = Math.max(0, first.top - box.top)
  const tops: number[] = lines.map((ln, idx) => (idx === 0 ? box.top : ln.top - offset))
  const bottoms: number[] = lines.map((ln, idx) => {
    const next = tops[idx + 1]
    return next !== undefined ? next : Math.max(box.bottom, ln.bottom)
  })
  return { tops, bottoms }
}

/**
 * Measures the laid-out document. Must be called while NO page spacers are in the DOM.
 * `originY` = client Y of the top of the first page's content area.
 * `scale` = how much the browser magnifies the editor (CSS `zoom` / `transform: scale`): client rects are in
 * magnified pixels, the page metrics are not, so every measured distance is divided by it.
 */
export function measureDocument(view: EditorView, originY: number, scale = 1): Measured {
  const infos: UnitInfo[] = []
  const unitInfo: { info: number; line: number }[] = []
  const units: LayoutUnit[] = []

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
  const addBlock = (info: UnitInfo, keepWithNext: boolean) => {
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
      units.push(u)
      unitInfo.push({ info: idx, line: l })
    }
    blockId++
  }

  const visit = (node: PMNode, pos: number, anc: Anc[]): void => {
    const name = node.type.name
    if (node.isTextblock) {
      const el = view.nodeDOM(pos) as HTMLElement | null
      if (!el || !(el instanceof HTMLElement)) return
      const { tops, bottoms } = textLines(el)
      addBlock(
        { blockPos: climb(pos, anc), node, el, kind: 'text', lineTops: tops, lineBottoms: bottoms },
        KEEP_WITH_NEXT.has(name),
      )
      return
    }
    if (CONTAINERS.has(name)) {
      node.forEach((child, offset) => {
        visit(child, pos + 1 + offset, [...anc, { node, pos }])
      })
      return
    }
    if (name === 'table') {
      // A cell with rowspan > 1 ties the rows it covers together: a page break between two of them would put the
      // spacer row inside the cell (the rows below shift one column left). Such rows form ONE unit, so the break
      // can only come before a row that no cell above reaches into.
      let pending: number[] = []
      const groups: { pos: number; node: PMNode; el: HTMLElement; top: number; bottom: number }[] = []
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
        if (covered && last) last.bottom = r.bottom
        else groups.push({ pos: rowPos, node: row, el, top: r.top, bottom: r.bottom })
      })
      for (const g of groups) {
        addBlock(
          { blockPos: g.pos, node: g.node, el: g.el, kind: 'row', lineTops: [g.top], lineBottoms: [g.bottom], columns: countColumns(g.node) },
          false,
        )
      }
      return
    }
    // Any other block (image, rule, opaque node, ...) is atomic.
    const el = view.nodeDOM(pos) as HTMLElement | null
    if (!el || !(el instanceof HTMLElement)) return
    const r = el.getBoundingClientRect()
    addBlock({ blockPos: climb(pos, anc), node, el, kind: 'atomic', lineTops: [r.top], lineBottoms: [r.bottom] }, false)
  }

  view.state.doc.forEach((node, offset) => visit(node, offset, []))

  const linePos = (info: UnitInfo, line: number): number | null => {
    if (line === 0) return info.blockPos
    // Find the first document position whose caret is at or below the line's top.
    const tops = info.lineTops
    const prevBottom = info.lineBottoms[line - 1] as number
    const threshold = (prevBottom + (tops[line] as number)) / 2 - 1
    return findLineStart(view, info, threshold)
  }

  return {
    units,
    target(index: number): BreakTarget | null {
      const ui = unitInfo[index]
      if (!ui) return null
      const info = infos[ui.info] as UnitInfo
      if (info.kind === 'row') return { pos: info.blockPos, kind: 'row', columns: info.columns ?? 1 }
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
      return view.coordsAtPos(p, 1).top >= threshold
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
