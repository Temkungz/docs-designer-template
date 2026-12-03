import { describe, expect, it } from 'vitest'
import { PAGE_SIZES_MM, mmToPx, pxToMm } from '../../src/index.js'

describe('units', () => {
  it('converts A4 width to 793.7 px at 96 dpi', () => {
    expect(mmToPx(PAGE_SIZES_MM.A4.width)).toBeCloseTo(793.7, 1)
  })

  it('round-trips mm -> px -> mm', () => {
    expect(pxToMm(mmToPx(25.4))).toBeCloseTo(25.4, 10)
  })
})
