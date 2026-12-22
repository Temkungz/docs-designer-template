// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocumentEditor } from '../../src/core/index.js'
import { lengthToMm, PAGE_NUMBER_BOTTOM_MM, printPageRules, PRINT_NUMBER_MIN_BOTTOM_MM } from '../../src/core/styles.js'
import { pageMetricsPx } from '../../src/spec/index.js'
import { stubRangeRects } from './jsdom-layout-stub.js'

stubRangeRects()

// Printed page numbers of a browser without page margin boxes (Firefox, Safari): the browser has no `CSSMarginRule`, so the library
// marks the pages just before printing. jsdom has no layout, so only what is marked and when is checked here (the browser spec checks the PDF).
describe('page numbers in print without margin boxes', () => {
  const win = window as unknown as { CSSMarginRule?: unknown }
  const original = win.CSSMarginRule
  // this jsdom has the class; Firefox and Safari do not
  beforeEach(() => {
    delete win.CSSMarginRule
  })
  afterEach(() => {
    win.CSSMarginRule = original
    document.body.textContent = ''
  })
  const create = (options: Record<string, unknown> = {}) => {
    const element = document.createElement('div')
    document.body.append(element)
    return createDocumentEditor({ element, showPageNumbers: true, ...options })
  }
  const marked = () => Array.from(document.querySelectorAll<HTMLElement>('[data-ddt-pn]'))

  it('marks the last page with its number before printing, and takes the mark away after', () => {
    const editor = create()
    expect(marked()).toHaveLength(0)
    window.dispatchEvent(new Event('beforeprint'))
    expect(marked().map((el) => el.getAttribute('data-ddt-pn'))).toEqual(['1 / 1'])
    expect(marked()[0]!.classList.contains('ProseMirror')).toBe(true)
    window.dispatchEvent(new Event('afterprint'))
    expect(marked()).toHaveLength(0)
    expect(document.querySelector<HTMLElement>('.ProseMirror')!.style.getPropertyValue('--ddt-pn-top')).toBe('')
    editor.destroy()
  })

  it('places the number as high above the bottom edge of the sheet as the screen does (15 mm), from the top of the text area', () => {
    const editor = create({ layout: { size: 'A4', marginsMm: { top: 30, right: 20, bottom: 15, left: 20 }, lineHeight: 1.3 } })
    window.dispatchEvent(new Event('beforeprint'))
    const px = 96 / 25.4
    const top = parseFloat(document.querySelector<HTMLElement>('.ProseMirror')!.style.getPropertyValue('--ddt-pn-top'))
    // the box (16px tall) ends 15 mm above the bottom edge of the sheet, whatever the bottom margin is (here it ends below the text area)
    expect(PAGE_NUMBER_BOTTOM_MM).toBe(15)
    expect(30 * px + top + 16).toBeGreaterThan(297 * px - 15 * px - 1)
    expect(30 * px + top + 16).toBeLessThanOrEqual(297 * px - 15 * px)
    // the screen number is drawn at the same height
    const screenTop = parseFloat(document.querySelector<HTMLElement>('.ddt-pagenum')!.style.top)
    expect(screenTop + 16).toBeCloseTo(297 * px - 15 * px, 0)
    editor.destroy()
  })

  it('reads the distance from --ddt-page-number-bottom: screen, @page margin box and the number drawn for print agree', () => {
    const element = document.createElement('div')
    element.style.setProperty('--ddt-page-number-bottom', '20mm')
    document.body.append(element)
    const editor = createDocumentEditor({ element, showPageNumbers: true, layout: { size: 'A4', marginsMm: { top: 30, right: 20, bottom: 30, left: 20 }, lineHeight: 1.3 } })
    const px = 96 / 25.4
    expect(parseFloat(document.querySelector<HTMLElement>('.ddt-pagenum')!.style.top) + 16).toBeCloseTo(297 * px - 20 * px, 0)
    window.dispatchEvent(new Event('beforeprint'))
    const top = parseFloat(document.querySelector<HTMLElement>('.ProseMirror')!.style.getPropertyValue('--ddt-pn-top'))
    expect(30 * px + top + 16).toBeGreaterThan(297 * px - 20 * px - 1) // floored to a whole pixel
    expect(30 * px + top + 16).toBeLessThanOrEqual(297 * px - 20 * px)
    // a browser with margin boxes gets the same distance as the padding of the box
    expect(printPageRules(editor.getLayout(), true, 'x', undefined, false, 20).fallback).toContain('padding-bottom:20mm')
    // changed later: the sheet follows at the next print
    element.style.setProperty('--ddt-page-number-bottom', '1in')
    window.dispatchEvent(new Event('beforeprint'))
    expect(document.querySelector('style[data-ddt-print-fallback]')!.textContent).toContain('margin:30mm 20mm 5mm 20mm')
    expect(parseFloat(document.querySelector<HTMLElement>('.ddt-pagenum')!.style.top) + 16).toBeCloseTo(297 * px - 25.4 * px, 0)
    // not a plain length: the default
    element.style.setProperty('--ddt-page-number-bottom', 'calc(1mm + 2mm)')
    window.dispatchEvent(new Event('beforeprint'))
    expect(parseFloat(document.querySelector<HTMLElement>('.ddt-pagenum')!.style.top) + 16).toBeCloseTo(297 * px - PAGE_NUMBER_BOTTOM_MM * px, 0)
    editor.destroy()
  })

  it('raises a number lower than the foot Safari keeps to 14 mm in print (this browser path only), tells the developer once, and keeps the screen as asked', () => {
    const warn = vi.spyOn(window.console, 'warn').mockImplementation(() => {})
    const element = document.createElement('div')
    element.style.setProperty('--ddt-page-number-bottom', '8mm')
    document.body.append(element)
    const editor = createDocumentEditor({ element, showPageNumbers: true, layout: { size: 'A4', marginsMm: { top: 30, right: 20, bottom: 30, left: 20 }, lineHeight: 1.3 } })
    const px = 96 / 25.4
    expect(parseFloat(document.querySelector<HTMLElement>('.ddt-pagenum')!.style.top) + 16).toBeCloseTo(297 * px - 8 * px, 0)
    window.dispatchEvent(new Event('beforeprint'))
    window.dispatchEvent(new Event('afterprint'))
    window.dispatchEvent(new Event('beforeprint'))
    const top = parseFloat(document.querySelector<HTMLElement>('.ProseMirror')!.style.getPropertyValue('--ddt-pn-top'))
    expect(30 * px + top + 16).toBeLessThanOrEqual(297 * px - PRINT_NUMBER_MIN_BOTTOM_MM * px)
    expect(30 * px + top + 16).toBeGreaterThan(297 * px - PRINT_NUMBER_MIN_BOTTOM_MM * px - 1)
    expect(document.querySelector('style[data-ddt-print-fallback]')!.textContent).toContain('margin:30mm 20mm 5mm 20mm')
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0]![0])).toContain('--ddt-page-number-bottom')
    editor.destroy()
    warn.mockRestore()
  })

  it('a browser with margin boxes keeps the number where it is asked (8 mm) and the bottom margin at least as high as the room for it', () => {
    const layout = { size: 'A4', marginsMm: { top: 20, right: 20, bottom: 10, left: 20 }, lineHeight: 1.3 } as const
    const css = printPageRules(layout, true, 'x', undefined, false, 8, 18).fallback
    expect(css).toContain('padding-bottom:8mm')
    expect(css).toContain('margin:20mm 20mm 18mm 20mm')
    expect(printPageRules(layout, true, 'x', undefined, false, 8, 0).fallback).toContain('margin:20mm 20mm 10mm 20mm')
    expect(printPageRules({ ...layout, marginsMm: { ...layout.marginsMm, bottom: 25 } }, true, 'x', undefined, false, 8, 18).fallback).toContain('margin:20mm 20mm 25mm 20mm')
    expect(printPageRules(layout, false, 'x', undefined, false, 8, 18).fallback).toContain('margin:20mm 20mm 10mm 20mm')
  })

  it('pageMetricsPx: the room for the number lowers the text area only where the margin is not enough, and never touches the margins', () => {
    const layout = { size: 'A4', marginsMm: { top: 20, right: 20, bottom: 10, left: 20 }, lineHeight: 1.3 } as const
    const plain = pageMetricsPx(layout)
    const reserved = pageMetricsPx(layout, 15 + 16 / (96 / 25.4))
    expect(reserved.contentHeight).toBeLessThan(plain.contentHeight)
    expect(plain.contentHeight - reserved.contentHeight).toBeCloseTo((15 + 16 / (96 / 25.4) - 13) * (96 / 25.4), 1)
    expect(reserved.marginBottom).toBe(plain.marginBottom)
    const wide = { ...layout, marginsMm: { ...layout.marginsMm, bottom: 20 } }
    expect(pageMetricsPx(wide, 19.3).contentHeight).toBe(pageMetricsPx(wide).contentHeight)
  })

  it('lengthToMm reads plain lengths only', () => {
    expect(lengthToMm('15mm')).toBe(15)
    expect(lengthToMm(' 1.5cm ')).toBeCloseTo(15)
    expect(lengthToMm('1in')).toBeCloseTo(25.4)
    expect(lengthToMm('72pt')).toBeCloseTo(25.4)
    expect(lengthToMm('96px')).toBeCloseTo(25.4)
    expect(lengthToMm('0')).toBe(0)
    for (const bad of ['', '15', '-5mm', 'auto', 'calc(1mm + 2mm)', '10em', '5%']) expect(lengthToMm(bad), bad).toBeUndefined()
  })

  it('lowers the bottom margin of @page for a browser without margin boxes (a box below the text area goes to the next sheet in Safari), and only then', () => {
    const editor = create()
    const css = document.querySelector('style[data-ddt-print-fallback]')!.textContent!
    expect(css).toContain('margin:20mm 20mm 5mm 20mm')
    editor.setShowPageNumbers(false)
    expect(document.querySelector('style[data-ddt-print-fallback]')!.textContent).toContain('margin:20mm 20mm 20mm 20mm')
    editor.destroy()
    const layout = { size: 'A4', marginsMm: { top: 20, right: 20, bottom: 3, left: 20 }, lineHeight: 1.3 } as const
    // never raised: a bottom margin under 5 mm stays; with margin boxes (numberInDocument false) it is the layout's
    expect(printPageRules(layout, true, 'x', undefined, true).fallback).toContain('margin:20mm 20mm 3mm 20mm')
    expect(printPageRules({ ...layout, marginsMm: { ...layout.marginsMm, bottom: 30 } }, true, 'x').fallback).toContain('margin:20mm 20mm 30mm 20mm')
    expect(printPageRules({ ...layout, marginsMm: { ...layout.marginsMm, bottom: 30 } }, true, 'x', undefined, true).named).toContain('margin:20mm 20mm 5mm 20mm')
    // and never above the distance of the number (a box below the text area would go to the next sheet)
    expect(printPageRules({ ...layout, marginsMm: { ...layout.marginsMm, bottom: 30 } }, true, 'x', undefined, true, 4).named).toContain('margin:20mm 20mm 4mm 20mm')
  })

  it('uses pageNumberFormat', () => {
    const editor = create({ pageNumberFormat: (page: number, total: number) => `Page ${page} of ${total}` })
    window.dispatchEvent(new Event('beforeprint'))
    expect(marked().map((el) => el.getAttribute('data-ddt-pn'))).toEqual(['Page 1 of 1'])
    editor.destroy()
  })

  it('marks nothing when the page numbers are off, and follows the switch', () => {
    const editor = create({ showPageNumbers: false })
    window.dispatchEvent(new Event('beforeprint'))
    expect(marked()).toHaveLength(0)
    editor.setShowPageNumbers(true)
    window.dispatchEvent(new Event('beforeprint'))
    expect(marked()).toHaveLength(1)
    editor.setShowPageNumbers(false)
    window.dispatchEvent(new Event('beforeprint'))
    expect(marked()).toHaveLength(0)
    editor.destroy()
  })

  it('does nothing in a browser with margin boxes: it prints the number into the margin', () => {
    win.CSSMarginRule = class {}
    const editor = create()
    window.dispatchEvent(new Event('beforeprint'))
    expect(marked()).toHaveLength(0)
    editor.destroy()
  })

  it('stops listening when the editor is destroyed', () => {
    const editor = create()
    editor.destroy()
    window.dispatchEvent(new Event('beforeprint'))
    expect(marked()).toHaveLength(0)
  })
})
