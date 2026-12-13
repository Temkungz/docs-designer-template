// Paper sizes: named sizes, custom, landscape, margins that do not fit, and what is stored in the document.
import { describe, expect, it } from 'vitest'
import {
  CUSTOM_PAGE_MAX_MM,
  CUSTOM_PAGE_MIN_MM,
  PAGE_SIZES_MM,
  mergeLayoutPatch,
  mmToPx,
  normalizeDocument,
  normalizeLayout,
  pageMetricsPx,
  pageSizeMm,
  validateDocument,
  type PageLayout,
} from '../../src/index.js'

const content = { type: 'doc', content: [{ type: 'paragraph' }] }
const doc = (layout: unknown): unknown => ({ version: 'doc@1', layout, content })
const base = normalizeLayout()
const margins = (all: number) => ({ top: all, right: all, bottom: all, left: all })
const heard = (input: Parameters<typeof normalizeLayout>[0]): { layout: PageLayout; codes: string[] } => {
  const codes: string[] = []
  const layout = normalizeLayout(input, (_message, issue) => codes.push(`${issue.code} ${issue.path}`))
  return { layout, codes }
}

describe('paper size of a layout', () => {
  it('has the five named sizes', () => {
    expect(PAGE_SIZES_MM).toEqual({
      A4: { width: 210, height: 297 },
      A5: { width: 148, height: 210 },
      A3: { width: 297, height: 420 },
      Letter: { width: 215.9, height: 279.4 },
      Legal: { width: 215.9, height: 355.6 },
    })
  })

  it('turns every size for landscape, custom included', () => {
    for (const size of Object.keys(PAGE_SIZES_MM) as (keyof typeof PAGE_SIZES_MM)[]) {
      expect(pageSizeMm({ size, orientation: 'landscape' })).toEqual({ width: PAGE_SIZES_MM[size].height, height: PAGE_SIZES_MM[size].width })
      expect(pageSizeMm({ size, orientation: 'portrait' })).toEqual(PAGE_SIZES_MM[size])
    }
    expect(pageSizeMm({ size: 'custom', widthMm: 120, heightMm: 300, orientation: 'landscape' })).toEqual({ width: 300, height: 120 })
  })

  it('gives the page in pixels', () => {
    const metrics = pageMetricsPx({ ...base, size: 'Letter', orientation: 'landscape' })
    expect(metrics.pageWidth).toBeCloseTo(mmToPx(279.4), 6)
    expect(metrics.pageHeight).toBeCloseTo(mmToPx(215.9), 6)
    expect(metrics.contentWidth).toBeCloseTo(mmToPx(239.4), 6)
  })
})

describe('what is stored', () => {
  it('a layout that never used the new settings is written as in 0.14.0', () => {
    const was = '{"size":"A4","marginsMm":{"top":20,"right":20,"bottom":20,"left":20},"lineHeight":1.3}'
    expect(JSON.stringify(normalizeLayout())).toBe(was)
    expect(JSON.stringify(normalizeDocument(doc(JSON.parse(was))).layout)).toBe(was)
  })

  it('keeps an orientation that was given, portrait included', () => {
    expect(normalizeLayout({ orientation: 'portrait' }).orientation).toBe('portrait')
    expect(normalizeLayout({ size: 'A5', orientation: 'landscape' }).orientation).toBe('landscape')
  })

  it('a custom paper carries both sides, and starts from the paper before it', () => {
    const letter = normalizeLayout({ size: 'Letter' })
    expect(normalizeLayout(mergeLayoutPatch(letter, { size: 'custom' }), undefined, letter)).toMatchObject({ size: 'custom', widthMm: 215.9, heightMm: 279.4 })
    expect(normalizeLayout({ size: 'custom', widthMm: 150 })).toMatchObject({ widthMm: 150, heightMm: 297 })
  })

  it('leaves the custom sides behind when a named size is chosen, without a report', () => {
    const custom = normalizeLayout({ size: 'custom', widthMm: 150, heightMm: 200 })
    const codes: string[] = []
    const a4 = normalizeLayout(mergeLayoutPatch(custom, { size: 'A4' }), (_message, issue) => codes.push(issue.code), custom)
    expect(a4).toEqual(base)
    expect(codes).toEqual([])
  })

  it('every layout it gives back passes validateDocument', () => {
    const layouts = [
      normalizeLayout({ size: 'Legal', orientation: 'landscape' }),
      normalizeLayout({ size: 'custom', widthMm: 100, heightMm: 100, marginsMm: margins(60) }),
      normalizeLayout({ size: 'custom', widthMm: 600, heightMm: 101.5, marginsMm: margins(45) }),
      normalizeLayout({ size: 'A5', marginsMm: margins(60) }),
    ]
    for (const layout of layouts) expect(validateDocument(doc(layout))).toEqual({ ok: true, errors: [] })
  })
})

describe('values that cannot be used', () => {
  it('limits a custom side to the allowed range and says so', () => {
    const { layout, codes } = heard({ size: 'custom', widthMm: 20, heightMm: 5000 })
    expect(layout).toMatchObject({ widthMm: CUSTOM_PAGE_MIN_MM, heightMm: CUSTOM_PAGE_MAX_MM })
    expect(codes).toEqual(['out-of-range layout.widthMm', 'out-of-range layout.heightMm'])
  })

  it('reports an unknown size, orientation, and sides without "custom"', () => {
    expect(heard({ size: 'B9' as never }).codes).toEqual(['unknown-size layout.size'])
    expect(heard({ orientation: 'sideways' as never }).codes).toEqual(['unknown-option-value layout.orientation'])
    expect(heard({ size: 'A4', widthMm: 200 }).codes).toEqual(['needs-custom-size layout.widthMm'])
    expect(heard({ size: 'A4', widthMm: 200 }).layout).toEqual(base)
  })

  it('keeps margins that fit and shrinks only the pair that does not', () => {
    expect(heard({ size: 'A5', marginsMm: margins(60) })).toMatchObject({ layout: { marginsMm: margins(60) }, codes: [] })
    const { layout, codes } = heard({ size: 'custom', widthMm: 100, heightMm: 300, marginsMm: margins(60) })
    expect(layout.marginsMm).toEqual({ top: 60, right: 40, bottom: 60, left: 40 })
    expect(codes).toEqual(['margin-too-large layout.marginsMm.left', 'margin-too-large layout.marginsMm.right'])
  })

  it('validateDocument names each problem', () => {
    const errors = (layout: object): string => validateDocument(doc({ ...base, ...layout })).errors.join('\n')
    expect(errors({ size: 'B9' })).toContain('layout.size')
    expect(errors({ orientation: 'sideways' })).toContain('layout.orientation')
    expect(errors({ size: 'custom' })).toContain('layout.widthMm')
    expect(errors({ size: 'custom', widthMm: 99, heightMm: 200 })).toContain('layout.widthMm')
    expect(errors({ widthMm: 200 })).toContain('layout.widthMm: only used with size "custom"')
    expect(errors({ size: 'custom', widthMm: 100, heightMm: 100, marginsMm: margins(60) })).toContain('less than 20 mm for text')
  })
})
