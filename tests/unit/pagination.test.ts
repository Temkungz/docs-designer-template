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
    expect(computePageBreaks([], geo)).toEqual({ breaks: [], pageCount: 1 })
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
