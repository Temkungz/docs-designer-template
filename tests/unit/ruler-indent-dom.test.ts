// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_LAYOUT, PX_PER_MM, type PageLayout, type ParagraphIndentMm } from '../../src/spec/index.js'
import { createRuler, type Ruler } from '../../src/ruler/index.js'

const layout: PageLayout = { ...DEFAULT_LAYOUT, marginsMm: { top: 20, right: 20, bottom: 20, left: 20 } }

let host: HTMLElement
let ruler: Ruler | undefined

beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
})
afterEach(() => {
  ruler?.destroy()
  ruler = undefined
  host.remove()
})

const marker = (name: string): HTMLElement => host.querySelector<HTMLElement>(`[data-marker="${name}"]`)!
const px = (mm: number): number => mm * PX_PER_MM

function key(target: HTMLElement, k: string, init: KeyboardEventInit = {}): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init }))
}

/** jsdom has no PointerEvent: a MouseEvent with the pointer fields bolted on is enough for our code. */
function pointer(target: EventTarget, type: string, x: number, init: Record<string, unknown> = {}): void {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: 5, button: 0, ...init })
  Object.defineProperty(e, 'pointerId', { value: 1 })
  Object.defineProperty(e, 'isPrimary', { value: true })
  target.dispatchEvent(e)
}

describe('ruler indent markers', () => {
  it('draws no markers unless the indent option is on', () => {
    ruler = createRuler({ element: host, layout })
    ruler.setIndent({ leftMm: 10, firstLineMm: 0 })
    expect(host.querySelectorAll('.ddt-ruler__indent')).toHaveLength(0)
  })

  it('draws three hidden sliders, and shows them when given an indent', () => {
    ruler = createRuler({ element: host, layout, indent: true })
    expect(host.querySelectorAll('.ddt-ruler__indent')).toHaveLength(3)
    for (const name of ['firstLine', 'hanging', 'left']) {
      expect(marker(name).hidden).toBe(true)
      expect(marker(name).getAttribute('role')).toBe('slider')
    }
    ruler.setIndent({ leftMm: 20, firstLineMm: 10 })
    for (const name of ['firstLine', 'hanging', 'left']) expect(marker(name).hidden).toBe(false)
    ruler.setIndent(null)
    for (const name of ['firstLine', 'hanging', 'left']) expect(marker(name).hidden).toBe(true)
  })

  it('stands each marker at margin + indent, and names them for screen readers', () => {
    ruler = createRuler({ element: host, layout, indent: true })
    ruler.setIndent({ leftMm: 20, firstLineMm: 10 })
    expect(parseFloat(marker('firstLine').style.left)).toBeCloseTo(px(20 + 20 + 10), 2)
    expect(parseFloat(marker('hanging').style.left)).toBeCloseTo(px(20 + 20), 2)
    expect(parseFloat(marker('left').style.left)).toBeCloseTo(px(20 + 20), 2)
    expect(marker('firstLine').getAttribute('aria-label')).toBe('First line indent')
    expect(marker('hanging').getAttribute('aria-label')).toBe('Hanging indent')
    expect(marker('left').getAttribute('aria-label')).toBe('Left indent')
    expect(marker('firstLine').getAttribute('aria-valuenow')).toBe('30')
    expect(marker('left').getAttribute('aria-valuenow')).toBe('20')
  })

  it('gives every margin handle and marker a hover tooltip with its name, replaceable by the host', () => {
    const hints = (): (string | null)[] => [...host.querySelectorAll('.ddt-ruler__hint')].map((n) => n.textContent)
    ruler = createRuler({ element: host, layout, indent: true })
    expect(hints()).toEqual(['Left margin', 'Right margin', 'First line indent', 'Hanging indent', 'Left indent'])
    ruler.destroy()
    ruler = createRuler({ element: host, layout, indent: true, labels: { left: 'ขอบซ้าย' }, indentLabels: { hanging: 'เยื้องแขวน' } })
    expect(hints()).toEqual(['ขอบซ้าย', 'Right margin', 'First line indent', 'เยื้องแขวน', 'Left indent'])
  })

  it('uses the labels it is given, and follows a margin change and the zoom', () => {
    ruler = createRuler({ element: host, layout, indent: true, zoom: 2, indentLabels: { left: 'Einzug links' } })
    ruler.setIndent({ leftMm: 10, firstLineMm: 0 })
    expect(marker('left').getAttribute('aria-label')).toBe('Einzug links')
    expect(parseFloat(marker('left').style.left)).toBeCloseTo(px(30) * 2, 2)
    ruler.setLayout({ ...layout, marginsMm: { ...layout.marginsMm, left: 30 } })
    expect(parseFloat(marker('left').style.left)).toBeCloseTo(px(40) * 2, 2)
  })

  it('only the horizontal ruler gets markers', () => {
    ruler = createRuler({ element: host, layout, indent: true, orientation: 'both' })
    expect(host.querySelectorAll('.ddt-ruler--horizontal .ddt-ruler__indent')).toHaveLength(3)
    expect(host.querySelectorAll('.ddt-ruler--vertical .ddt-ruler__indent')).toHaveLength(0)
  })

  it('dragging the first-line marker reports live changes, then one final change', () => {
    const calls: Array<[ParagraphIndentMm, boolean]> = []
    ruler = createRuler({ element: host, layout, indent: true, onIndentChange: (i, final) => calls.push([i, final]) })
    ruler.setIndent({ leftMm: 0, firstLineMm: 0 })
    const m = marker('firstLine')
    pointer(m, 'pointerdown', 100)
    pointer(window, 'pointermove', 100 + px(10))
    expect(calls.at(-1)).toEqual([{ leftMm: 0, firstLineMm: 10 }, false])
    expect(parseFloat(m.style.left)).toBeCloseTo(px(30), 1) // the marker follows the pointer
    pointer(window, 'pointerup', 100 + px(10))
    expect(calls.at(-1)).toEqual([{ leftMm: 0, firstLineMm: 10 }, true])
    expect(calls.filter(([, final]) => final)).toHaveLength(1)
  })

  it('does not move focus (the text keeps the caret) while a marker is dragged', () => {
    ruler = createRuler({ element: host, layout, indent: true })
    ruler.setIndent({ leftMm: 0, firstLineMm: 0 })
    const input = document.createElement('input')
    document.body.append(input)
    input.focus()
    pointer(marker('left'), 'pointerdown', 100)
    expect(document.activeElement).toBe(input)
    pointer(window, 'pointerup', 100)
    input.remove()
  })

  it('the hanging marker keeps the first line in place', () => {
    const calls: Array<[ParagraphIndentMm, boolean]> = []
    ruler = createRuler({ element: host, layout, indent: true, onIndentChange: (i, final) => calls.push([i, final]) })
    ruler.setIndent({ leftMm: 0, firstLineMm: 0 })
    pointer(marker('hanging'), 'pointerdown', 50)
    pointer(window, 'pointermove', 50 + px(25))
    pointer(window, 'pointerup', 50 + px(25))
    expect(calls.at(-1)).toEqual([{ leftMm: 25, firstLineMm: -25 }, true])
  })

  it('Escape puts the indent back and reports it as final', () => {
    const calls: Array<[ParagraphIndentMm, boolean]> = []
    ruler = createRuler({ element: host, layout, indent: true, onIndentChange: (i, final) => calls.push([i, final]) })
    ruler.setIndent({ leftMm: 5, firstLineMm: 0 })
    pointer(marker('left'), 'pointerdown', 100)
    pointer(window, 'pointermove', 100 + px(20))
    expect(calls.at(-1)?.[0]).toEqual({ leftMm: 25, firstLineMm: 0 })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(calls.at(-1)).toEqual([{ leftMm: 5, firstLineMm: 0 }, true])
    expect(parseFloat(marker('left').style.left)).toBeCloseTo(px(25), 1)
  })

  it('a click without movement reports nothing', () => {
    const spy = vi.fn()
    ruler = createRuler({ element: host, layout, indent: true, onIndentChange: spy })
    ruler.setIndent({ leftMm: 5, firstLineMm: 0 })
    pointer(marker('left'), 'pointerdown', 100)
    pointer(window, 'pointerup', 100)
    expect(spy).not.toHaveBeenCalled()
  })

  it('ignores setIndent while a marker is being dragged', () => {
    ruler = createRuler({ element: host, layout, indent: true })
    ruler.setIndent({ leftMm: 5, firstLineMm: 0 })
    pointer(marker('left'), 'pointerdown', 100)
    pointer(window, 'pointermove', 100 + px(10))
    ruler.setIndent({ leftMm: 99, firstLineMm: 0 })
    expect(marker('left').getAttribute('aria-valuenow')).toBe('15')
    pointer(window, 'pointerup', 100 + px(10))
  })

  it('arrow keys move a marker by 1 mm (Shift: 5 mm) and report a final change', () => {
    const calls: Array<[ParagraphIndentMm, boolean]> = []
    ruler = createRuler({ element: host, layout, indent: true, onIndentChange: (i, final) => calls.push([i, final]) })
    ruler.setIndent({ leftMm: 10, firstLineMm: 0 })
    key(marker('left'), 'ArrowRight')
    expect(calls.at(-1)).toEqual([{ leftMm: 11, firstLineMm: 0 }, true])
    key(marker('left'), 'ArrowRight', { shiftKey: true })
    expect(calls.at(-1)).toEqual([{ leftMm: 16, firstLineMm: 0 }, true])
    key(marker('firstLine'), 'ArrowLeft')
    expect(calls.at(-1)).toEqual([{ leftMm: 16, firstLineMm: -1 }, true])
    expect(calls).toHaveLength(3)
  })

  it('a key at the end of the range changes nothing and reports nothing', () => {
    const spy = vi.fn()
    ruler = createRuler({ element: host, layout, indent: true, onIndentChange: spy })
    ruler.setIndent({ leftMm: 0, firstLineMm: 0 })
    key(marker('left'), 'ArrowLeft')
    key(marker('left'), 'a')
    expect(spy).not.toHaveBeenCalled()
  })

  it('a margin handle still works with the markers on, and destroy removes everything', () => {
    const margins = vi.fn()
    ruler = createRuler({ element: host, layout, indent: true, onMarginsChange: margins })
    ruler.setIndent({ leftMm: 0, firstLineMm: 0 })
    key(host.querySelector<HTMLElement>('[data-edge="left"]')!, 'ArrowRight')
    expect(margins).toHaveBeenCalled()
    ruler.destroy()
    expect(host.querySelector('.ddt-ruler')).toBeNull()
    ruler = undefined
  })
})
