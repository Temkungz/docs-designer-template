import { describe, expect, it } from 'vitest'
import { PRINT_SHEET_MARGIN_MM, printPageRules } from '../../src/core/styles.js'
import { normalizeLayout } from '../../src/spec/index.js'

// The print rules of 0.32.0: the small margins of `@page` while a header or footer is printed, no margin box then, and the printed width of the text area
// (the Safari 27.0.1 enlargement). The browser spec (header-footer-print.spec.mjs) checks the printed result.
const layoutOf = (extra: Record<string, unknown> = {}) => normalizeLayout({ marginsMm: { top: 25.4, right: 20, bottom: 30, left: 15 }, ...extra } as never)

describe('printPageRules', () => {
  it('keeps the margins of the layout in @page without a header or footer', () => {
    const rules = printPageRules(layoutOf(), false, 'e1')
    expect(rules.named).toContain('margin:25.4mm 20mm 30mm 15mm;')
    expect(rules.fallback).toContain('margin:25.4mm 20mm 30mm 15mm;')
  })

  it('makes the top and bottom margins small, and keeps the left and right ones, while a header or footer is printed', () => {
    const rules = printPageRules(layoutOf(), false, 'e1', undefined, false, 15, 0, { topMm: PRINT_SHEET_MARGIN_MM, bottomMm: PRINT_SHEET_MARGIN_MM })
    expect(rules.named).toContain('margin:5mm 20mm 5mm 15mm;')
    expect(rules.fallback).toContain('margin:5mm 20mm 5mm 15mm;')
  })

  it('draws no margin box number while a header or footer is printed (the editor draws it into the document)', () => {
    const sheet = { topMm: 5, bottomMm: 5 }
    const withBox = printPageRules(layoutOf(), true, 'e1')
    expect(withBox.fallback).toContain('@bottom-right{content:counter(page)')
    const sheeted = printPageRules(layoutOf(), true, 'e1', 3, true, 15, 0, sheet)
    expect(sheeted.fallback).not.toContain('@bottom-right')
    expect(sheeted.named).toContain('@bottom-right{content:none}')
  })

  it('gives the printed text the width of the text area, for every paper size, orientation and margin', () => {
    const a4 = printPageRules(layoutOf(), false, 'e1').named
    expect(a4).toContain('[data-ddt-id="e1"][data-ddt-print-only] .ddt-paper{width:175mm!important;min-width:175mm!important}')
    const land = printPageRules(layoutOf({ size: 'Letter', orientation: 'landscape' }), false, 'e2').named
    expect(land).toContain('[data-ddt-id="e2"][data-ddt-print-only] .ddt-paper{width:244.4mm!important;min-width:244.4mm!important}')
    // the same with a header or footer, and without page numbers
    expect(printPageRules(layoutOf(), true, 'e3', undefined, false, 15, 0, { topMm: 5, bottomMm: 5 }).named).toContain('min-width:175mm!important')
  })
})

describe('printPageRules for Firefox', () => {
  it('takes the page name and the break before the first editor out, and keeps a new sheet between editors (in an @supports only Firefox passes)', () => {
    const named = printPageRules(layoutOf(), false, 'e1').named
    const own = '[data-ddt-id="e1"][data-ddt-print-only]'
    const holdsOne = ':is(.ddt-root[data-ddt-print-only],:has(.ddt-root[data-ddt-print-only]))'
    expect(named).toContain(`@supports (-moz-orient:inline){${own}{page:auto;break-before:auto}${holdsOne}~${own},${holdsOne}~* ${own}{break-before:page}}`)
    // the other browsers keep the named page; the Firefox rules come after it, so that they win
    expect(named.indexOf(`${own}{page:e1;break-before:page}`)).toBeGreaterThan(0)
    expect(named.indexOf('@supports')).toBeGreaterThan(named.indexOf(`${own}{page:e1;break-before:page}`))
  })
})
