import { describe, expect, it } from 'vitest'
import { caretOnPaper } from '../../src/core/tall-caret'
import type { PageMetricsPx } from '../../src/spec'

// A 110 mm high sheet with a 20 mm top margin, and 38 px between two sheets.
const metrics = { pageHeight: 416, marginTop: 76, pitch: 454 } as PageMetricsPx
const at = (top: number, bottom: number, scale = 1, originY = 100) => caretOnPaper({ top, bottom, originY, scale }, metrics)

describe('caretOnPaper: the part of a caret that is on the paper of its own sheet', () => {
  // first sheet: from originY - marginTop = 24 to 440; second sheet: from 478 to 894
  it('leaves a caret that fits alone', () => {
    expect(at(120, 140)).toEqual({ top: 120, bottom: 140, overflows: false })
  })

  it('cuts a caret that runs over the bottom of its sheet', () => {
    // the middle (300) is on the first sheet; the caret goes on to 640, over the gap and into the second sheet
    expect(at(-40, 640)).toEqual({ top: 24, bottom: 440, overflows: true })
  })

  it('cuts both ends of a caret taller than the sheet, on the sheet that holds its middle', () => {
    expect(at(400, 1000)).toEqual({ top: 478, bottom: 894, overflows: true }) // middle 700 is on the second sheet
  })

  it('does not move a caret that only touches the paper edge by rounding', () => {
    expect(at(24.3, 439.8).overflows).toBe(false)
  })

  it('follows a zoomed page: client pixels are the page pixels times the scale', () => {
    // scale 2: the first sheet is from 100 - 76 * 2 = -52 to -52 + 416 * 2 = 780
    expect(at(-200, 900, 2)).toEqual({ top: -52, bottom: 780, overflows: true })
  })

  it('takes a caret above the first sheet as belonging to it', () => {
    expect(at(-30, 60).top).toBe(24)
  })
})
