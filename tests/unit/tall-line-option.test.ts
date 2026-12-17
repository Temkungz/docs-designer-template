// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { createDocumentEditor } from '../../src/core/index.js'
import type { InvalidDataReport } from '../../src/spec/index.js'
import { stubRangeRects } from './jsdom-layout-stub.js'

stubRangeRects()

describe('tallLineOverflow option', () => {
  const create = (options: Record<string, unknown> = {}, onInvalidData?: (report: InvalidDataReport) => void) => {
    const element = document.createElement('div')
    document.body.append(element)
    const editor = createDocumentEditor({ element, onInvalidData, ...options })
    return { element, editor }
  }

  it("is 'clip' by default: the editor is marked, and the line limit is set for the CSS", () => {
    const { element, editor } = create()
    expect(element.querySelector('.ddt-root')!.getAttribute('data-ddt-tall-line')).toBe('clip')
    const pm = element.querySelector<HTMLElement>('.ProseMirror')!
    expect(pm.style.getPropertyValue('--ddt-lh')).toBe('1.3')
    // A4 with 20 mm margins and the safe zone at the foot: the same number the pagination uses as the height of a page
    expect(parseFloat(pm.style.getPropertyValue('--ddt-line-max'))).toBeGreaterThan(900)
    editor.destroy()
  })

  it("'visible' is passed to the root", () => {
    const { element, editor } = create({ tallLineOverflow: 'visible' })
    expect(element.querySelector('.ddt-root')!.getAttribute('data-ddt-tall-line')).toBe('visible')
    editor.destroy()
  })

  it('an unknown value is reported once, with its path, and falls back to clip', () => {
    const reports: InvalidDataReport[] = []
    const { element, editor } = create({ tallLineOverflow: 'sideways' }, (report) => reports.push(report))
    expect(element.querySelector('.ddt-root')!.getAttribute('data-ddt-tall-line')).toBe('clip')
    expect(reports.flatMap((r) => r.issues.map((i) => i.path))).toEqual(['options.tallLineOverflow'])
    editor.destroy()
  })

  it('the line limit follows a change of the paper', () => {
    const { element, editor } = create()
    const pm = element.querySelector<HTMLElement>('.ProseMirror')!
    const a4 = parseFloat(pm.style.getPropertyValue('--ddt-line-max'))
    editor.setLayout({ size: 'A5' })
    expect(parseFloat(pm.style.getPropertyValue('--ddt-line-max'))).toBeLessThan(a4)
    editor.destroy()
  })
})
