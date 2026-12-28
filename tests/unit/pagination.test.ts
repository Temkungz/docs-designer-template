import { describe, expect, it } from 'vitest'
import { computePageBreaks, type LayoutUnit } from '../../src/spec/pagination.js'

const geo = { contentHeight: 100, pitch: 130 }

/** n paragraphs of `lines` lines each, 10px per line, no gaps. */
function paragraphs(counts: number[], keepWithNext: number[] = []): LayoutUnit[] {
  const units: LayoutUnit[] = []
  let y = 0
  counts.forEach((count, blockId) => {
    for (let l = 0; l < count; l++) {
      const u: LayoutUnit = { top: y, bottom: y + 10, blockId, lineIndex: l, lineCount: count }
      if (l === count - 1 && keepWithNext.includes(blockId)) u.keepWithNext = true
      units.push(u)
      y += 10
    }
  })
  return units
}

describe('computePageBreaks', () => {
  it('returns one page for empty or short content', () => {
    expect(computePageBreaks([], geo)).toEqual({ breaks: [], groups: [], pageCount: 1 })
    expect(computePageBreaks(paragraphs([5]), geo).pageCount).toBe(1)
  })

  it('splits a long paragraph at the line that does not fit', () => {
    const r = computePageBreaks(paragraphs([25]), geo)
    expect(r.pageCount).toBe(3)
    expect(r.breaks.map((b) => b.unitIndex)).toEqual([10, 20])
    // first break: line 10 naturally at y=100 -> next page starts at 130
    expect(r.breaks[0]?.spacer).toBe(30)
  })

  it('without widow control moves only the line that does not fit: lines already on the page stay', () => {
    const off = { widowControl: false }
    expect(computePageBreaks(paragraphs([9, 2]), geo, off).breaks[0]?.unitIndex).toBe(10) // 2-line paragraph: line 1 only
    expect(computePageBreaks(paragraphs([11]), geo, off).breaks[0]?.unitIndex).toBe(10) // long paragraph: last line only
  })

  it('still breaks a heading that is taller than a page, and the text after it', () => {
    const r = computePageBreaks(paragraphs([12, 12], [0]), geo)
    expect(r.breaks.map((b) => b.unitIndex)).toEqual([10, 20])
  })

  it('never cuts a heading in two', () => {
    // 9 lines, then a 2-line heading whose second line does not fit
    expect(computePageBreaks(paragraphs([9, 2, 3], [1]), geo).breaks[0]?.unitIndex).toBe(9)
  })

  it('applies orphan control (never leaves 1 line at the bottom)', () => {
    // 9 lines of first block fill y 0-90; second block of 4 lines: line0 fits (90-100), line1 does not
    const r = computePageBreaks(paragraphs([9, 4]), geo)
    expect(r.breaks).toHaveLength(1)
    expect(r.breaks[0]?.unitIndex).toBe(9) // whole second paragraph moves
  })

  it('applies widow control (never puts only the last line on the next page)', () => {
    // block of 11 lines: natural break after 10 lines leaves 1 line -> move break one line earlier
    const r = computePageBreaks(paragraphs([11]), geo)
    expect(r.breaks[0]?.unitIndex).toBe(9)
  })

  it('keeps a heading with the next block', () => {
    // block0: 9 lines (0-90). block1: heading, 1 line, keepWithNext, fits (90-100). block2: first line does not fit
    const units = [...paragraphs([9, 1, 3], [1])]
    const r = computePageBreaks(units, geo)
    expect(r.breaks).toHaveLength(1)
    expect(r.breaks[0]?.unitIndex).toBe(9) // heading moves with the next paragraph
  })

  it('lets an oversized unit overflow instead of looping', () => {
    const units: LayoutUnit[] = [
      { top: 0, bottom: 40, blockId: 0, lineIndex: 0, lineCount: 1 },
      { top: 40, bottom: 400, blockId: 1, lineIndex: 0, lineCount: 1 },
      { top: 400, bottom: 410, blockId: 2, lineIndex: 0, lineCount: 1 },
    ]
    const r = computePageBreaks(units, geo)
    expect(r.breaks.length).toBeGreaterThanOrEqual(1)
    expect(r.pageCount).toBeGreaterThanOrEqual(3)
  })

  it('moves a unit that starts inside the bottom margin/gap zone to the next page', () => {
    const units: LayoutUnit[] = [
      { top: 0, bottom: 100, blockId: 0, lineIndex: 0, lineCount: 1 },
      { top: 105, bottom: 115, blockId: 1, lineIndex: 0, lineCount: 1 },
    ]
    const r = computePageBreaks(units, geo)
    expect(r.breaks).toEqual([{ unitIndex: 1, spacer: 25, page: 1 }])
    expect(r.pageCount).toBe(2)
  })

  it('is deterministic and terminates on large inputs', () => {
    const counts = Array.from({ length: 400 }, (_, i) => 1 + (i % 7))
    const a = computePageBreaks(paragraphs(counts, [3, 10, 50]), geo)
    const b = computePageBreaks(paragraphs(counts, [3, 10, 50]), geo)
    expect(a).toEqual(b)
    expect(a.pageCount).toBeGreaterThan(20)
    // invariant: every break's spacer lands the unit exactly on a page top
    let shift = 0
    const units = paragraphs(counts, [3, 10, 50])
    for (const br of a.breaks) {
      const u = units[br.unitIndex] as LayoutUnit
      shift += br.spacer
      expect((u.top + shift) % geo.pitch).toBeCloseTo(0, 6)
    }
  })
})

describe('computePageBreaks: a table row split cell by cell', () => {
  const inset = 2
  /** A row at `top` whose cells hold `counts[i]` lines of 10px, followed by one line. */
  function splitRow(top: number, counts: number[]): LayoutUnit[] {
    const height = Math.max(...counts) * 10 + 2 * inset
    const cells = counts.map((count, cell) =>
      Array.from({ length: count }, (_, l): LayoutUnit => ({ top: top + inset + l * 10, bottom: top + inset + (l + 1) * 10, blockId: cell, lineIndex: l, lineCount: count })),
    )
    return [
      { top: 0, bottom: top, blockId: 10, lineIndex: 0, lineCount: 1 },
      { top, bottom: top + height, blockId: 11, lineIndex: 0, lineCount: 1, cells, cellInset: inset },
      { top: top + height, bottom: top + height + 10, blockId: 12, lineIndex: 0, lineCount: 1 },
    ]
  }

  it('paginates every cell on its own and keeps the inset free at both ends of a page', () => {
    const r = computePageBreaks(splitRow(10, [20, 3]), geo, { widowControl: false })
    // the long cell only: its lines run to 96 (100 minus the inset) and go on at 132 on the next page
    expect(r.breaks.map((b) => [b.unitIndex, b.cell, b.cellUnit])).toEqual([
      [1, 0, 8],
      [1, 0, 17],
    ])
    expect(r.breaks[0]?.spacer).toBe(132 - (12 + 80))
    expect(r.pageCount).toBe(3)
  })

  it('moves what follows down by what the row has grown', () => {
    const units = splitRow(10, [12, 11])
    const r = computePageBreaks(units, geo, { widowControl: false })
    expect(r.breaks.map((b) => [b.cell, b.page])).toEqual([
      [0, 1],
      [1, 1],
    ])
    // the row ends below its longest cell on page 2; the line after it follows without a break of its own
    expect(r.pageCount).toBe(2)
  })

  it('cuts a row that would fit on one page where the page ends (as Word does), not only a row taller than a page', () => {
    const r = computePageBreaks(splitRow(70, [4, 1]), geo, { widowControl: false })
    expect(r.breaks.filter((b) => b.cell === 0)).toHaveLength(1)
    expect(r.breaks.every((b) => b.cell !== undefined)).toBe(true)
  })

  it('does not cut a row again at the top of the page it was moved to, when a line box starts a little above the cell', () => {
    // the text boxes of the lines start 0.6px above where the inset says (a glyph box is taller than its line)
    const units = splitRow(95, [3, 2]).map((u) => (u.cells ? { ...u, cells: u.cells.map((c) => c.map((l) => ({ ...l, top: l.top - 0.6 }))) } : u))
    const r = computePageBreaks(units, geo, { widowControl: false })
    expect(r.breaks).toHaveLength(1)
    expect(r.breaks[0]?.cell).toBeUndefined()
  })

  it('moves the whole row first when no cell gets a line onto the page', () => {
    const r = computePageBreaks(splitRow(95, [20, 3]), geo, { widowControl: false })
    expect(r.breaks[0]).toEqual({ unitIndex: 1, spacer: 35, page: 1 })
    expect(r.breaks[1]?.cell).toBe(0)
  })
})

describe('computePageBreaks: a table inside a split row, its rows are units of the cell', () => {
  const inset = 2
  /** An outer row at `top` with one cell: a line of text, then a table of `rows` rows of 10px (the first `header` of them header rows), then a line. */
  function nestedTable(rows: number, header = 0, top = 10): LayoutUnit[] {
    const cell: LayoutUnit[] = [{ top: top + inset, bottom: top + inset + 10, blockId: 0, lineIndex: 0, lineCount: 1 }]
    for (let r = 0; r < rows; r++) {
      const u: LayoutUnit = { top: top + inset + 10 + r * 10, bottom: top + inset + 20 + r * 10, blockId: 1 + r, lineIndex: 0, lineCount: 1 }
      if (r < header) u.keepWithNext = true
      cell.push(u)
    }
    const end = top + inset + 10 + rows * 10
    cell.push({ top: end, bottom: end + 10, blockId: 100, lineIndex: 0, lineCount: 1 })
    const height = rows * 10 + 20 + 2 * inset
    return [
      { top: 0, bottom: top, blockId: 50, lineIndex: 0, lineCount: 1 },
      { top, bottom: top + height, blockId: 51, lineIndex: 0, lineCount: 1, cells: [cell], cellInset: inset },
    ]
  }

  it('cuts the table before a row, never inside one, with the inset kept free at both ends of a page', () => {
    const units = nestedTable(30)
    const r = computePageBreaks(units, geo, { widowControl: false })
    const cuts = r.breaks.filter((b) => b.cell === 0)
    // seen from the inset, the cell starts at 10 and a page ends at 96 (100 minus the inset at both ends): 8 lines of 10px fit, the ninth starts the next page
    expect(cuts.length).toBeGreaterThanOrEqual(3)
    for (const c of cuts) expect(c.cellUnit).toBeGreaterThanOrEqual(1)
    expect(cuts[0]?.cellUnit).toBe(8)
    expect(r.pageCount).toBeGreaterThanOrEqual(4)
  })

  it('keeps a header row with the row under it', () => {
    // the first nested row is a header row: it is never the last thing on a page
    for (let before = 0; before < 12; before++) {
      const units = nestedTable(20, 1, 10 + before * 10)
      const header = (units[1]?.cells?.[0] as LayoutUnit[])[1] as LayoutUnit
      const r = computePageBreaks(units, geo, { widowControl: false })
      const cut = r.breaks.find((b) => b.cell === 0)
      // no cut lands right after the header row (unit 2 would start a page while the header stays below)
      expect(cut?.cellUnit === 2).toBe(false)
      expect(header.keepWithNext).toBe(true)
    }
  })

  it('leaves a table that fits the page whole', () => {
    const r = computePageBreaks(nestedTable(5), geo, { widowControl: false })
    expect(r.breaks).toHaveLength(0)
    expect(r.pageCount).toBe(1)
  })
})

describe('computePageBreaks: rows tied by a merged cell, split cell by cell', () => {
  const inset = 2
  const top = 10
  function lines(from: number, n: number, blockId: number): LayoutUnit[] {
    return Array.from({ length: n }, (_, l): LayoutUnit => ({ top: from + inset + l * 10, bottom: from + inset + (l + 1) * 10, blockId, lineIndex: l, lineCount: n }))
  }
  /** Two rows of 14px at `top`: a merged cell of `merged` lines across both, one line in each row of the second column. */
  function group(at: number, merged: number, second: number[] = [1, 1]): LayoutUnit[] {
    const rows = [{ top: at, bottom: at + 14 }, { top: at + 14, bottom: at + 28 }]
    const cells = [lines(at, merged, 0), lines(at, second[0] ?? 1, 1), lines(at + 14, second[1] ?? 1, 2)]
    const unit: LayoutUnit = {
      top: at, bottom: at + 28, blockId: 11, lineIndex: 0, lineCount: 1, cells, cellInset: inset, rows,
      cellRows: [{ from: 0, to: 1 }, { from: 0, to: 0 }, { from: 1, to: 1 }],
    }
    return [{ top: 0, bottom: at, blockId: 10, lineIndex: 0, lineCount: 1 }, unit, { top: at + 28, bottom: at + 38, blockId: 12, lineIndex: 0, lineCount: 1 }]
  }

  it('cuts the merged cell at the bottom of every page and keeps the inset free', () => {
    const r = computePageBreaks(group(top, 20), geo, { widowControl: false })
    expect(r.breaks.map((b) => [b.unitIndex, b.cell, b.cellUnit, b.row, b.page])).toEqual([
      [1, 0, 8, 0, 1],
      [1, 0, 17, 0, 2],
    ])
    // the lines go on at the top of the next page, below the inset
    expect(r.breaks[0]?.spacer).toBe(130 + inset - (top + inset + 80))
    expect(r.pageCount).toBe(3)
  })

  it('stretches the last row the merged cell covers, and no other row', () => {
    const r = computePageBreaks(group(top, 20), geo, { widowControl: false })
    expect(r.groups).toHaveLength(1)
    const heights = r.groups[0]?.heights ?? []
    expect(heights[0]).toBe(14)
    // 20 lines (200) + 2 spacers (80) + both insets, from the top of the second row
    expect(heights[1]).toBe(top + inset + 200 + 80 + inset - (top + 14))
  })

  it('does not split a group that fits on a page: it stays whole', () => {
    const r = computePageBreaks(group(top, 2), geo, { widowControl: false })
    expect(r.breaks).toEqual([])
    expect(r.groups[0]?.heights).toEqual([14, 14])
  })

  it('starts the cells of a lower row below the rows above it, after the rows have grown', () => {
    // second column: the first row needs 15 lines (tall), the second row 1 line; the merged cell is short
    const r = computePageBreaks(group(top, 2, [15, 1]), geo, { widowControl: false })
    const cuts = r.breaks.map((b) => [b.cell, b.row])
    expect(cuts).toContainEqual([1, 0])
    const heights = r.groups[0]?.heights ?? []
    expect(heights[0]).toBeGreaterThan(14)
    // the row below follows the grown row and is not shorter than its own content
    expect(heights[1]).toBeGreaterThanOrEqual(14)
  })

  it('moves what follows down by what the group has grown', () => {
    const base = computePageBreaks(group(top, 20), geo, { widowControl: false })
    const total = (base.groups[0]?.heights ?? []).reduce((a, b) => a + b, 0)
    expect(total).toBeGreaterThan(28)
    expect(base.pageCount).toBe(3)
  })

  it('cuts a group that is shorter than a page where the page ends, and keeps the first lines on that page', () => {
    // 28px of rows at 85: the first line of the merged cell (87 to 97) fits above 100 minus the inset, the second does not
    const r = computePageBreaks(group(85, 2), geo, { widowControl: false })
    expect(r.breaks.some((b) => b.cell === 0 && b.row === 0 && b.cellUnit === 1)).toBe(true)
    expect(r.breaks.every((b) => b.cell !== undefined)).toBe(true)
  })

  it('moves a group to the next page when no line of a cell fits, then splits it there', () => {
    const r = computePageBreaks(group(95, 30), geo, { widowControl: false })
    expect(r.breaks[0]).toEqual({ unitIndex: 1, spacer: 35, page: 1 })
    expect(r.breaks.some((b) => b.cell === 0)).toBe(true)
  })
})

describe('computePageBreaks: a row of a table in a cell that is too tall for any page', () => {
  const inset = 2
  const lines = (from: number, count: number, blockId: number): LayoutUnit[] =>
    Array.from({ length: count }, (_, l): LayoutUnit => ({ top: from + l * 10, bottom: from + (l + 1) * 10, blockId, lineIndex: l, lineCount: count }))
  /** A line, then an outer row at `top` whose only cell holds one inner row (itself with cells) of `count` lines of 10px, then a line. */
  function tallInner(count: number, top = 10): LayoutUnit[] {
    const height = count * 10 + 2 * inset
    const innerRow: LayoutUnit = { top: top + inset, bottom: top + inset + height, blockId: 20, lineIndex: 0, lineCount: 1, cells: [lines(top + 2 * inset, count, 30)], cellInset: inset }
    const end = top + height + 2 * inset
    return [
      { top: 0, bottom: top, blockId: 10, lineIndex: 0, lineCount: 1 },
      { top, bottom: end, blockId: 11, lineIndex: 0, lineCount: 1, cells: [[innerRow]], cellInset: inset },
      { top: end, bottom: end + 10, blockId: 12, lineIndex: 0, lineCount: 1 },
    ]
  }

  it('cuts its lines at the page ends, with the padding of both rows kept free', () => {
    const r = computePageBreaks(tallInner(20), geo, { widowControl: false })
    // 8 lines fit from 14 to 96 (100 minus both insets); page 2 takes 9 lines from 134
    expect(r.breaks.map((b) => [b.unitIndex, b.cell, b.cellUnit, b.deeper, b.page])).toEqual([
      [1, 0, 0, [0, 8], 1],
      [1, 0, 0, [0, 17], 2],
    ])
    expect(r.breaks[0]?.spacer).toBe(134 - (14 + 80))
    expect(r.pageCount).toBe(3)
  })

  it('moves the outer row first when no line of the inner row gets onto the page', () => {
    const r = computePageBreaks(tallInner(12, 90), geo, { widowControl: false })
    expect(r.breaks[0]?.cell).toBeUndefined()
    expect(r.breaks[0]?.unitIndex).toBe(1)
    expect(r.breaks[1]?.deeper).toEqual([0, 9])
  })

  it('gives the heights of a tall inner group of merged cells, with the way to it', () => {
    const group: LayoutUnit = {
      top: 12,
      bottom: 134,
      blockId: 20,
      lineIndex: 0,
      lineCount: 1,
      rows: [
        { top: 12, bottom: 104 },
        { top: 104, bottom: 134 },
      ],
      cells: [lines(14, 12, 30), lines(106, 2, 31)],
      cellRows: [
        { from: 0, to: 1 },
        { from: 1, to: 1 },
      ],
      cellInset: inset,
    }
    const units: LayoutUnit[] = [{ top: 10, bottom: 136, blockId: 11, lineIndex: 0, lineCount: 1, cells: [[group]], cellInset: inset }]
    const r = computePageBreaks(units, geo, { widowControl: false })
    expect(r.groups).toHaveLength(1)
    expect(r.groups[0]?.unitIndex).toBe(0)
    expect(r.groups[0]?.path).toEqual([0, 0])
    expect(r.groups[0]?.heights).toHaveLength(2)
    expect(r.breaks.filter((b) => b.deeper?.[0] === 0).map((b) => b.row)).toEqual([undefined])
  })
})
