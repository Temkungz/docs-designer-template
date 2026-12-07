import { describe, expect, it } from 'vitest'
import {
  MAX_INDENT_MM,
  indentMarkerPositionsMm,
  normalizeParagraphIndent,
  paragraphIndentEqual,
  resolveIndentMove,
  type IndentMarker,
  type ParagraphIndentMm,
} from '../../src/spec/index.js'

const WIDTH = 170 // A4 with 20 mm margins

const move = (marker: IndentMarker, startMm: ParagraphIndentMm, deltaMm: number, extra: { stepMm?: number; contentWidthMm?: number } = {}): ParagraphIndentMm =>
  resolveIndentMove({ marker, startMm, deltaMm, contentWidthMm: WIDTH, ...extra })

describe('normalizeParagraphIndent', () => {
  it('turns missing and bad numbers into 0 and clamps to the limits', () => {
    expect(normalizeParagraphIndent(null)).toEqual({ leftMm: 0, firstLineMm: 0 })
    expect(normalizeParagraphIndent({ leftMm: Number.NaN, firstLineMm: Infinity })).toEqual({ leftMm: 0, firstLineMm: 0 })
    expect(normalizeParagraphIndent({ leftMm: -5, firstLineMm: -999 })).toEqual({ leftMm: 0, firstLineMm: -MAX_INDENT_MM })
    expect(normalizeParagraphIndent({ leftMm: 999, firstLineMm: 999 })).toEqual({ leftMm: MAX_INDENT_MM, firstLineMm: MAX_INDENT_MM })
  })
})

describe('indentMarkerPositionsMm', () => {
  it('puts the first-line marker at left + first line, the other two at the left indent', () => {
    expect(indentMarkerPositionsMm({ leftMm: 20, firstLineMm: 10 })).toEqual({ firstLine: 30, hanging: 20, left: 20 })
    expect(indentMarkerPositionsMm({ leftMm: 25, firstLineMm: -25 })).toEqual({ firstLine: 0, hanging: 25, left: 25 })
  })
})

describe('resolveIndentMove: first-line marker', () => {
  it('moves only the first line', () => {
    expect(move('firstLine', { leftMm: 0, firstLineMm: 0 }, 12)).toEqual({ leftMm: 0, firstLineMm: 12 })
    expect(move('firstLine', { leftMm: 20, firstLineMm: 0 }, 12)).toEqual({ leftMm: 20, firstLineMm: 12 })
  })

  it('can go left of the left indent (hanging) but never left of the margin', () => {
    expect(move('firstLine', { leftMm: 20, firstLineMm: 0 }, -12)).toEqual({ leftMm: 20, firstLineMm: -12 })
    expect(move('firstLine', { leftMm: 20, firstLineMm: 0 }, -50)).toEqual({ leftMm: 20, firstLineMm: -20 })
  })

  it('stops short of the right end of the text area', () => {
    expect(move('firstLine', { leftMm: 0, firstLineMm: 0 }, 500)).toEqual({ leftMm: 0, firstLineMm: WIDTH - 10 })
  })
})

describe('resolveIndentMove: hanging marker', () => {
  it('moves the other lines and keeps the first line where it was', () => {
    // First line at 0, other lines at 0: drag the hanging marker 20 mm right -> hanging indent of 20 mm.
    expect(move('hanging', { leftMm: 0, firstLineMm: 0 }, 20)).toEqual({ leftMm: 20, firstLineMm: -20 })
    // The first line stood at 10 + 5 = 15 and stays there.
    const next = move('hanging', { leftMm: 10, firstLineMm: 5 }, 20)
    expect(next).toEqual({ leftMm: 30, firstLineMm: -15 })
    expect(next.leftMm + next.firstLineMm).toBe(15)
  })

  it('never goes left of the margin', () => {
    expect(move('hanging', { leftMm: 10, firstLineMm: 0 }, -40)).toEqual({ leftMm: 0, firstLineMm: 10 })
  })
})

describe('resolveIndentMove: left indent marker', () => {
  it('moves both and keeps the distance between the first line and the other lines', () => {
    expect(move('left', { leftMm: 10, firstLineMm: 5 }, 20)).toEqual({ leftMm: 30, firstLineMm: 5 })
    expect(move('left', { leftMm: 25, firstLineMm: -25 }, 10)).toEqual({ leftMm: 35, firstLineMm: -25 })
  })

  it('keeps the first line inside the margin when it hangs', () => {
    // The first line stands at 25 - 25 = 0: the whole paragraph cannot move any further left.
    expect(move('left', { leftMm: 25, firstLineMm: -25 }, -10)).toEqual({ leftMm: 25, firstLineMm: -25 })
    expect(move('left', { leftMm: 25, firstLineMm: -10 }, -40)).toEqual({ leftMm: 10, firstLineMm: -10 })
  })

  it('keeps the first line left of the right end of the text area', () => {
    const next = move('left', { leftMm: 0, firstLineMm: 20 }, 999)
    expect(next.leftMm + next.firstLineMm).toBeLessThanOrEqual(WIDTH - 10)
    expect(next.firstLineMm).toBe(20)
  })
})

describe('resolveIndentMove: snapping and bad input', () => {
  it('snaps to half a millimetre by default and not at all with stepMm 0', () => {
    expect(move('left', { leftMm: 0, firstLineMm: 0 }, 10.3)).toEqual({ leftMm: 10.5, firstLineMm: 0 })
    expect(move('left', { leftMm: 0, firstLineMm: 0 }, 10.3, { stepMm: 0 })).toEqual({ leftMm: 10.3, firstLineMm: 0 })
  })

  it('treats a non-finite move as no move', () => {
    expect(move('left', { leftMm: 7, firstLineMm: 3 }, Number.NaN)).toEqual({ leftMm: 7, firstLineMm: 3 })
  })

  it('does not drift: the same start and the same distance always give the same result', () => {
    const start = { leftMm: 12.7, firstLineMm: -12.7 }
    expect(move('hanging', start, 6.3)).toEqual(move('hanging', start, 6.3))
  })

  it('paragraphIndentEqual compares both numbers', () => {
    expect(paragraphIndentEqual({ leftMm: 1, firstLineMm: 2 }, { leftMm: 1, firstLineMm: 2 })).toBe(true)
    expect(paragraphIndentEqual({ leftMm: 1, firstLineMm: 2 }, { leftMm: 1, firstLineMm: 3 })).toBe(false)
  })
})
