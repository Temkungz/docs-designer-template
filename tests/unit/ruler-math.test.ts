import { describe, expect, it } from 'vitest'
import {
  KEYBOARD_BIG_STEP_MM,
  MIN_CONTENT_MM,
  PAGE_MARGIN_MAX_MM,
  PAGE_MARGIN_MIN_MM,
  PAGE_SIZES_MM,
  PX_PER_MM,
  buildHorizontalRulerTicks,
  buildRulerTicks,
  normalizeRulerUnit,
  MARGIN_STEP_MM,
  buildVerticalRulerTicks,
  clampZoom,
  contentSizeMm,
  dragDeltaPxToMm,
  formatMarginValue,
  horizontalMarginHandlesPx,
  inchesToMm,
  marginDirectionForMove,
  marginHandlePositionPx,
  marginsEqual,
  maxMarginMm,
  mmToInches,
  nudgeMarginMm,
  oppositeEdge,
  resolveMarginDrag,
  rulerTickSteps,
  setMarginMm,
  snapMm,
  verticalMarginHandlesPx,
  type PageMarginsMm,
} from '../../src/spec/index.js'

const A4 = PAGE_SIZES_MM.A4
const M20: PageMarginsMm = { top: 20, right: 20, bottom: 20, left: 20 }

describe('unit conversion', () => {
  it('mm <-> inch', () => {
    expect(mmToInches(25.4)).toBe(1)
    expect(inchesToMm(1)).toBe(25.4)
    expect(inchesToMm(mmToInches(37.123))).toBeCloseTo(37.123, 10)
    expect(mmToInches(0)).toBe(0)
  })

  it('clampZoom keeps zoom in range and falls back on garbage', () => {
    expect(clampZoom(1)).toBe(1)
    expect(clampZoom(100)).toBe(5)
    expect(clampZoom(0.001)).toBe(0.1)
    expect(clampZoom(0)).toBe(1)
    expect(clampZoom(-2)).toBe(1)
    expect(clampZoom(NaN, 2)).toBe(2)
    expect(clampZoom('1.5')).toBe(1.5)
  })
})

describe('snapMm', () => {
  it('snaps to 1 mm', () => {
    expect(snapMm(20.4, 1)).toBe(20)
    expect(snapMm(20.5, 1)).toBe(21)
    expect(snapMm(20.6, 1)).toBe(21)
  })
  it('snaps to 0.5 mm', () => {
    expect(snapMm(20.2, 0.5)).toBe(20)
    expect(snapMm(20.3, 0.5)).toBe(20.5)
    expect(snapMm(20.74, 0.5)).toBe(20.5)
    expect(snapMm(20.76, 0.5)).toBe(21)
  })
  it('does not leave float noise', () => {
    expect(snapMm(0.1 + 0.2, 0.1)).toBe(0.3)
  })
  it('leaves value alone for a zero step and passes NaN through', () => {
    expect(snapMm(20.37, 0)).toBe(20.37)
    expect(snapMm(NaN, 1)).toBeNaN()
  })
})

describe('maxMarginMm / setMarginMm clamping', () => {
  it('clamps to the global 5 .. 60 mm range', () => {
    expect(setMarginMm(M20, 'left', 0, A4).left).toBe(PAGE_MARGIN_MIN_MM)
    expect(setMarginMm(M20, 'left', 4.9, A4).left).toBe(5)
    expect(setMarginMm(M20, 'left', 5, A4).left).toBe(5)
    expect(setMarginMm(M20, 'left', 60, A4).left).toBe(60)
    expect(setMarginMm(M20, 'left', 60.4, A4).left).toBe(60)
    expect(setMarginMm(M20, 'left', 999, A4).left).toBe(PAGE_MARGIN_MAX_MM)
    expect(setMarginMm(M20, 'left', -50, A4).left).toBe(5)
  })

  it('only changes the requested edge and does not mutate the input', () => {
    const before = { ...M20 }
    const next = setMarginMm(M20, 'top', 33, A4)
    expect(next).toEqual({ top: 33, right: 20, bottom: 20, left: 20 })
    expect(M20).toEqual(before)
  })

  it('keeps the current value for NaN', () => {
    expect(setMarginMm(M20, 'right', NaN, A4).right).toBe(20)
  })

  it('treats Infinity like any non-finite value: keeps the current margin', () => {
    expect(setMarginMm(M20, 'right', Infinity, A4).right).toBe(20)
    expect(setMarginMm(M20, 'right', -Infinity, A4).right).toBe(20)
  })

  it('maxMarginMm is 60 on A4 with ordinary margins', () => {
    expect(maxMarginMm('left', M20, A4)).toBe(60)
    expect(maxMarginMm('top', M20, A4)).toBe(60)
  })

  it('maxMarginMm shrinks on a narrow page so content stays >= 20 mm', () => {
    const page = { width: 100, height: 100 }
    const m = { top: 30, right: 50, bottom: 30, left: 30 }
    expect(maxMarginMm('left', m, page)).toBe(30) // 100 - 50 - 20
    expect(maxMarginMm('right', m, page)).toBe(50) // 100 - 30 - 20
    expect(maxMarginMm('top', m, page)).toBe(50)
  })

  it('maxMarginMm never goes below the minimum, even on an absurdly small page', () => {
    expect(maxMarginMm('left', { ...M20, right: 60 }, { width: 50, height: 50 })).toBe(5)
  })
})

describe('crossing prevention', () => {
  const page = { width: 100, height: 120 }
  const m: PageMarginsMm = { top: 20, right: 60, bottom: 60, left: 20 }

  it('left cannot push into the right margin + 20 mm of content', () => {
    // 100 - 60 - 20 = 20
    expect(setMarginMm(m, 'left', 55, page).left).toBe(20)
    const out = setMarginMm(m, 'left', 55, page)
    expect(contentSizeMm(out, page).width).toBeGreaterThanOrEqual(MIN_CONTENT_MM)
  })

  it('right cannot cross left either', () => {
    const start = { ...m, left: 55, right: 25 }
    const out = setMarginMm(start, 'right', 59, page)
    expect(contentSizeMm(out, page).width).toBeGreaterThanOrEqual(MIN_CONTENT_MM)
    expect(out.right).toBe(25) // 100 - 55 - 20
  })

  it('top / bottom cannot cross', () => {
    const start = { top: 50, right: 20, bottom: 50, left: 20 }
    const a = setMarginMm(start, 'top', 60, page)
    expect(a.top).toBe(50) // 120 - 50 - 20
    const b = setMarginMm(start, 'bottom', 60, page)
    expect(b.bottom).toBe(50)
    expect(contentSizeMm(b, page).height).toBeGreaterThanOrEqual(MIN_CONTENT_MM)
  })

  it('a huge drag on a narrow page can never produce content < 20 mm', () => {
    for (const edge of ['left', 'right', 'top', 'bottom'] as const) {
      for (const deltaPx of [-5000, -300, 300, 5000]) {
        const out = resolveMarginDrag({ edge, startMarginsMm: { top: 30, right: 30, bottom: 30, left: 30 }, deltaPx, page })
        const c = contentSizeMm(out, page)
        expect(c.width).toBeGreaterThanOrEqual(MIN_CONTENT_MM)
        expect(c.height).toBeGreaterThanOrEqual(MIN_CONTENT_MM)
      }
    }
  })

  it('oppositeEdge is an involution', () => {
    for (const e of ['left', 'right', 'top', 'bottom'] as const) expect(oppositeEdge(oppositeEdge(e))).toBe(e)
  })
})

describe('dragDeltaPxToMm', () => {
  it('converts at 100 % zoom (96 dpi)', () => {
    expect(dragDeltaPxToMm(PX_PER_MM)).toBeCloseTo(1, 10)
    expect(dragDeltaPxToMm(96)).toBeCloseTo(25.4, 10)
    expect(dragDeltaPxToMm(-96)).toBeCloseTo(-25.4, 10)
    expect(dragDeltaPxToMm(0)).toBe(0)
  })
  it('takes zoom into account', () => {
    expect(dragDeltaPxToMm(96, 2)).toBeCloseTo(12.7, 10)
    expect(dragDeltaPxToMm(96, 0.5)).toBeCloseTo(50.8, 10)
  })
  it('returns 0 for non-finite input', () => {
    expect(dragDeltaPxToMm(NaN)).toBe(0)
    expect(dragDeltaPxToMm(Infinity)).toBe(0)
  })
})

describe('resolveMarginDrag', () => {
  const base = { startMarginsMm: M20, page: A4 }

  it('dragging the left handle right by 40 px grows the margin by ~10.6 mm -> snaps to 30.5', () => {
    const out = resolveMarginDrag({ ...base, edge: 'left', deltaPx: 40 })
    expect(out.left).toBe(30.5) // 20 + 10.583 = 30.58 -> 30.5 (half-millimetre grid)
    expect(out.right).toBe(20)
  })

  it('dragging left by 40 px shrinks it', () => {
    expect(resolveMarginDrag({ ...base, edge: 'left', deltaPx: -40 }).left).toBe(9.5) // 20 - 10.58 = 9.42 -> 9.5
  })

  it('right handle moves in the opposite sense', () => {
    expect(resolveMarginDrag({ ...base, edge: 'right', deltaPx: 40 }).right).toBe(9.5)
    expect(resolveMarginDrag({ ...base, edge: 'right', deltaPx: -40 }).right).toBe(30.5)
  })

  it('top / bottom behave like left / right', () => {
    expect(resolveMarginDrag({ ...base, edge: 'top', deltaPx: 40 }).top).toBe(30.5)
    expect(resolveMarginDrag({ ...base, edge: 'bottom', deltaPx: 40 }).bottom).toBe(9.5)
  })

  it('zero movement keeps a grid-aligned value and snaps an off-grid one', () => {
    expect(resolveMarginDrag({ ...base, edge: 'left', deltaPx: 0 }).left).toBe(20)
    const off = resolveMarginDrag({ edge: 'left', startMarginsMm: { ...M20, left: 25.4 }, deltaPx: 0, page: A4 })
    expect(off.left).toBe(25.5) // 25.4 snaps to the half-millimetre grid
  })

  it('fine mode snaps to 0.5 mm', () => {
    const out = resolveMarginDrag({ ...base, edge: 'left', deltaPx: 40, fine: true })
    expect(out.left).toBe(30.5)
  })

  it('zoom changes how far a pixel counts', () => {
    // at 200 % zoom 40 px = 5.29 mm -> 25.29 -> 25.5
    expect(resolveMarginDrag({ ...base, edge: 'left', deltaPx: 40, zoom: 2 }).left).toBe(25.5)
  })

  it('clamps at 5 and 60 mm', () => {
    expect(resolveMarginDrag({ ...base, edge: 'left', deltaPx: -10000 }).left).toBe(5)
    expect(resolveMarginDrag({ ...base, edge: 'left', deltaPx: 10000 }).left).toBe(60)
    expect(resolveMarginDrag({ ...base, edge: 'right', deltaPx: 10000 }).right).toBe(5)
    expect(resolveMarginDrag({ ...base, edge: 'right', deltaPx: -10000 }).right).toBe(60)
  })

  it('NaN delta behaves like no movement', () => {
    expect(resolveMarginDrag({ ...base, edge: 'left', deltaPx: NaN }).left).toBe(20)
  })

  it('is stateless: result depends only on the start margins + total delta', () => {
    const a = resolveMarginDrag({ ...base, edge: 'left', deltaPx: 100 })
    const b = resolveMarginDrag({ ...base, edge: 'left', deltaPx: 100 })
    expect(a).toEqual(b)
  })
})

describe('keyboard nudging', () => {
  it('moves by exactly 1 mm and 5 mm', () => {
    expect(nudgeMarginMm(M20, 'left', 1, A4).left).toBe(21)
    expect(nudgeMarginMm(M20, 'left', -1, A4).left).toBe(19)
    expect(nudgeMarginMm(M20, 'left', 1, A4, true).left).toBe(20 + KEYBOARD_BIG_STEP_MM)
    expect(nudgeMarginMm(M20, 'left', -1, A4, true).left).toBe(15)
  })
  it('keeps off-grid values exactly 1 mm apart', () => {
    expect(nudgeMarginMm({ ...M20, left: 25.4 }, 'left', 1, A4).left).toBe(26.4)
  })
  it('stops at the limits', () => {
    expect(nudgeMarginMm({ ...M20, left: 5 }, 'left', -1, A4).left).toBe(5)
    expect(nudgeMarginMm({ ...M20, left: 58 }, 'left', 1, A4, true).left).toBe(60)
    expect(nudgeMarginMm({ ...M20, left: 60 }, 'left', 1, A4).left).toBe(60)
  })
  it('cannot cross on a small page', () => {
    const page = { width: 100, height: 100 }
    const out = nudgeMarginMm({ top: 20, bottom: 20, left: 59, right: 21 }, 'left', 1, page)
    expect(out.left).toBe(59) // 100 - 21 - 20 = 59
  })
  it('marginDirectionForMove flips for right/bottom', () => {
    expect(marginDirectionForMove('left', 1)).toBe(1)
    expect(marginDirectionForMove('top', -1)).toBe(-1)
    expect(marginDirectionForMove('right', 1)).toBe(-1)
    expect(marginDirectionForMove('bottom', -1)).toBe(1)
  })
})

describe('handle positions', () => {
  it('left / top handles sit margin mm from the origin', () => {
    expect(marginHandlePositionPx('left', M20, A4)).toBeCloseTo(20 * PX_PER_MM, 8)
    expect(marginHandlePositionPx('top', M20, A4)).toBeCloseTo(20 * PX_PER_MM, 8)
  })
  it('right / bottom handles sit margin mm before the far edge', () => {
    expect(marginHandlePositionPx('right', M20, A4)).toBeCloseTo(190 * PX_PER_MM, 8)
    expect(marginHandlePositionPx('bottom', M20, A4)).toBeCloseTo(277 * PX_PER_MM, 8)
  })
  it('scales with zoom', () => {
    expect(marginHandlePositionPx('left', M20, A4, 2)).toBeCloseTo(40 * PX_PER_MM, 8)
    expect(horizontalMarginHandlesPx(M20, A4, 0.5).right).toBeCloseTo(95 * PX_PER_MM, 8)
    expect(verticalMarginHandlesPx(M20, A4, 1).bottom).toBeCloseTo(277 * PX_PER_MM, 8)
  })
  it('position -> drag -> position round trip is consistent', () => {
    const start = marginHandlePositionPx('left', M20, A4)
    const dragged = resolveMarginDrag({ edge: 'left', startMarginsMm: M20, deltaPx: 10 * PX_PER_MM, page: A4 })
    expect(marginHandlePositionPx('left', dragged, A4) - start).toBeCloseTo(10 * PX_PER_MM, 8)
  })
  it('px -> mm -> px round trip', () => {
    const px = 123.45
    expect(dragDeltaPxToMm(px) * PX_PER_MM).toBeCloseTo(px, 10)
    expect(dragDeltaPxToMm(px, 1.7) * PX_PER_MM * 1.7).toBeCloseTo(px, 10)
  })
})

describe('ticks', () => {
  it('cm ruler across A4 width: 211 ticks, labels 0..21', () => {
    const ticks = buildHorizontalRulerTicks(A4.width, 'cm')
    expect(ticks).toHaveLength(211)
    expect(ticks[0]).toEqual({ mm: 0, kind: 'label', label: '0' })
    expect(ticks[5]).toEqual({ mm: 5, kind: 'major', label: null })
    expect(ticks[1]).toEqual({ mm: 1, kind: 'minor', label: null })
    expect(ticks[10]).toEqual({ mm: 10, kind: 'label', label: '1' })
    expect(ticks.at(-1)).toEqual({ mm: 210, kind: 'label', label: '21' })
    const labels = ticks.filter((t) => t.kind === 'label').map((t) => t.label)
    expect(labels).toEqual(Array.from({ length: 22 }, (_, i) => String(i)))
  })

  it('vertical ticks along A4 height: last is 29 cm tick, 297 mm is minor', () => {
    const ticks = buildVerticalRulerTicks(A4.height, 'cm')
    expect(ticks).toHaveLength(298)
    expect(ticks.at(-1)).toEqual({ mm: 297, kind: 'minor', label: null })
    expect(ticks.filter((t) => t.kind === 'label').at(-1)).toEqual({ mm: 290, kind: 'label', label: '29' })
  })

  it('counts of each kind are consistent', () => {
    const ticks = buildRulerTicks(100, 'cm')
    expect(ticks.filter((t) => t.kind === 'label')).toHaveLength(11)
    expect(ticks.filter((t) => t.kind === 'major')).toHaveLength(10)
    expect(ticks.filter((t) => t.kind === 'minor')).toHaveLength(80)
  })

  it('ticks are strictly increasing and within the length', () => {
    for (const unit of ['cm', 'in'] as const) {
      const ticks = buildRulerTicks(A4.width, unit)
      for (let i = 1; i < ticks.length; i++) expect(ticks[i]!.mm).toBeGreaterThan(ticks[i - 1]!.mm)
      expect(ticks.at(-1)!.mm).toBeLessThanOrEqual(A4.width)
    }
  })

  it('inch ruler: 1/8 in minor, 1/2 in major, numbered inches', () => {
    expect(rulerTickSteps('in').minorStepMm).toBeCloseTo(3.175, 10)
    const ticks = buildRulerTicks(A4.width, 'in')
    const labels = ticks.filter((t) => t.kind === 'label')
    expect(labels.map((t) => t.label)).toEqual(['0', '1', '2', '3', '4', '5', '6', '7', '8'])
    expect(labels[1]!.mm).toBe(25.4)
    expect(ticks.find((t) => t.kind === 'major')!.mm).toBe(12.7)
    expect(ticks.filter((t) => t.kind === 'minor').length).toBeGreaterThan(0)
  })

  it('handles degenerate lengths', () => {
    expect(buildRulerTicks(0)).toEqual([{ mm: 0, kind: 'label', label: '0' }])
    expect(buildRulerTicks(-1)).toEqual([])
    expect(buildRulerTicks(NaN)).toEqual([])
  })
})

describe('helpers', () => {
  it('contentSizeMm', () => {
    expect(contentSizeMm(M20, A4)).toEqual({ width: 170, height: 257 })
    expect(contentSizeMm({ top: 200, bottom: 200, left: 200, right: 200 }, A4)).toEqual({ width: 0, height: 0 })
  })
  it('marginsEqual', () => {
    expect(marginsEqual(M20, { ...M20 })).toBe(true)
    expect(marginsEqual(M20, { ...M20, left: 21 })).toBe(false)
  })
  it('formatMarginValue', () => {
    expect(formatMarginValue(25.4, 'in')).toBe('25.4 mm (1.00")')
    expect(formatMarginValue(20, 'cm')).toBe('20 mm (2.00 cm)')
    expect(formatMarginValue(20.04, 'cm')).toBe('20 mm (2.00 cm)')
  })
})

describe('units and the zero at the margin', () => {
  it('mm: the cm ticks, numbered in mm every 10 mm', () => {
    const ticks = buildRulerTicks(210, 'mm')
    expect(ticks).toHaveLength(211)
    expect(ticks[10]).toEqual({ mm: 10, kind: 'label', label: '10' })
    expect(ticks[5]).toEqual({ mm: 5, kind: 'major', label: null })
    expect(ticks.at(-1)).toEqual({ mm: 210, kind: 'label', label: '210' })
  })

  it('pt: a tick every 6 pt, numbered every 36 pt', () => {
    const ticks = buildRulerTicks(100, 'pt')
    expect(ticks[0]).toEqual({ mm: 0, kind: 'label', label: '0' })
    expect(ticks[1]!.mm).toBeCloseTo(2.116667, 5)
    expect(ticks[3]).toMatchObject({ kind: 'major', label: null })
    expect(ticks[6]).toMatchObject({ kind: 'label', label: '36' })
    expect(ticks[6]!.mm).toBeCloseTo(12.7, 5)
  })

  it('counts from the origin in both directions (the margin zone shows 2 1 0 1 2 ...)', () => {
    const ticks = buildRulerTicks(210, 'cm', 25)
    const labels = ticks.filter((t) => t.kind === 'label')
    expect(labels[0]).toEqual({ mm: 5, kind: 'label', label: '2' }) // 20 mm before the margin
    expect(labels[2]).toEqual({ mm: 25, kind: 'label', label: '0' })
    expect(labels[3]).toEqual({ mm: 35, kind: 'label', label: '1' })
    expect(ticks[0]!.mm).toBe(0)
    expect(ticks.at(-1)!.mm).toBe(210) // 25 + 185 whole mm
    expect(ticks.some((t) => t.mm === 25 && t.label === '0')).toBe(true)
  })

  it('ticks stay inside the ruler and strictly increasing for any origin', () => {
    for (const unit of ['cm', 'mm', 'in', 'pt'] as const) {
      for (const origin of [0, 7.3, 25.4, 210]) {
        const ticks = buildRulerTicks(210, unit, origin)
        for (let i = 1; i < ticks.length; i++) expect(ticks[i]!.mm).toBeGreaterThan(ticks[i - 1]!.mm)
        expect(ticks[0]!.mm).toBeGreaterThanOrEqual(0)
        expect(ticks.at(-1)!.mm).toBeLessThanOrEqual(210)
      }
    }
  })

  it('formats a margin per unit and falls back to cm for an unknown unit', () => {
    expect(formatMarginValue(25.4, 'mm')).toBe('25.4 mm')
    expect(formatMarginValue(25.4, 'pt')).toBe('25.4 mm (72.0 pt)')
    expect(normalizeRulerUnit('pt')).toBe('pt')
    expect(normalizeRulerUnit('furlong')).toBe('cm')
  })

  it('drags in half millimetres', () => {
    expect(MARGIN_STEP_MM).toBe(0.5)
  })
})
