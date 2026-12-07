import { describe, expect, it } from 'vitest'
import {
  INDENT_MARKERS,
  MAX_INDENT_MM,
  formatIndentValue,
  parseIndentValue,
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
  it('puts the first-line marker at left + first line and the whole-paragraph marker at the left indent', () => {
    expect(indentMarkerPositionsMm({ leftMm: 20, firstLineMm: 10 })).toEqual({ firstLine: 30, left: 20 })
    expect(indentMarkerPositionsMm({ leftMm: 25, firstLineMm: -25 })).toEqual({ firstLine: 0, left: 25 })
  })

  it('has two markers only: a hanging indent is the first-line marker dragged left of the other one', () => {
    expect(INDENT_MARKERS).toEqual(['firstLine', 'left'])
    expect(move('firstLine', { leftMm: 25, firstLineMm: 0 }, -25)).toEqual({ leftMm: 25, firstLineMm: -25 })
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
    expect(move('left', start, 6.3)).toEqual(move('left', start, 6.3))
  })

  it('paragraphIndentEqual compares both numbers', () => {
    expect(paragraphIndentEqual({ leftMm: 1, firstLineMm: 2 }, { leftMm: 1, firstLineMm: 2 })).toBe(true)
    expect(paragraphIndentEqual({ leftMm: 1, firstLineMm: 2 }, { leftMm: 1, firstLineMm: 3 })).toBe(false)
  })
})

describe('formatIndentValue', () => {
  it('writes the distance in the unit of the ruler and drops trailing zeros', () => {
    expect(formatIndentValue(12.5, 'cm')).toBe('1.25 cm')
    expect(formatIndentValue(20, 'cm')).toBe('2 cm')
    expect(formatIndentValue(0, 'cm')).toBe('0 cm')
    expect(formatIndentValue(12.5, 'mm')).toBe('12.5 mm')
    expect(formatIndentValue(12.7, 'in')).toBe('0.5"')
    expect(formatIndentValue(25.4, 'pt')).toBe('72 pt')
  })

  it('never prints NaN', () => {
    expect(formatIndentValue(Number.NaN, 'cm')).toBe('0 cm')
  })
})

describe('parseIndentValue', () => {
  it('reads a plain number in the unit of the ruler', () => {
    expect(parseIndentValue('1.25', 'cm')).toBe(12.5)
    expect(parseIndentValue('12.5', 'mm')).toBe(12.5)
    expect(parseIndentValue('0.5', 'in')).toBe(12.7)
    expect(parseIndentValue('72', 'pt')).toBe(25.4)
  })

  it('accepts a decimal comma, spaces and a unit that differs from the ruler', () => {
    expect(parseIndentValue(' 1,25 ', 'cm')).toBe(12.5)
    expect(parseIndentValue('2 cm', 'mm')).toBe(20)
    expect(parseIndentValue('15mm', 'cm')).toBe(15)
    expect(parseIndentValue('0.5"', 'cm')).toBe(12.7)
    expect(parseIndentValue('1 IN', 'cm')).toBe(25.4)
    expect(parseIndentValue('.5', 'cm')).toBe(5)
  })

  it('gives null for anything that is not a distance', () => {
    for (const bad of ['', '  ', 'abc', '1.2.3', '1 km', 'cm', '--1', '1e3']) expect(parseIndentValue(bad, 'cm')).toBeNull()
  })

  it('reads back what formatIndentValue wrote', () => {
    for (const unit of ['cm', 'mm', 'in', 'pt'] as const) {
      const text = formatIndentValue(31.75, unit)
      expect(Math.abs((parseIndentValue(text, unit) ?? 0) - 31.75)).toBeLessThan(0.3)
    }
  })
})
