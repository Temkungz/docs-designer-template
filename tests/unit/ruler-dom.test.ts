// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_LAYOUT, PX_PER_MM, type PageLayout, type PageMarginsMm } from '../../src/spec/index.js'
import { createRuler, type Ruler } from '../../src/ruler/index.js'

const layout = (m: Partial<PageMarginsMm> = {}): PageLayout => ({
  ...DEFAULT_LAYOUT,
  marginsMm: { ...DEFAULT_LAYOUT.marginsMm, ...m },
})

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

const handle = (edge: string): HTMLElement => host.querySelector<HTMLElement>(`[data-edge="${edge}"]`)!

function key(target: HTMLElement, k: string, init: KeyboardEventInit = {}): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init }))
}

/** jsdom has no PointerEvent: a MouseEvent with the pointer fields bolted on is enough for our code. */
function pointer(target: EventTarget, type: string, x: number, y: number, init: Record<string, unknown> = {}): void {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, ...init })
  Object.defineProperty(e, 'pointerId', { value: 1 })
  Object.defineProperty(e, 'isPrimary', { value: true })
  target.dispatchEvent(e)
}

describe('createRuler: structure', () => {
  it('renders ticks, labels, zones and two slider handles (horizontal)', () => {
    ruler = createRuler({ element: host, layout: layout() })
    expect(host.querySelectorAll('.ddt-ruler--horizontal')).toHaveLength(1)
    expect(host.querySelectorAll('.ddt-ruler--vertical')).toHaveLength(0)
    expect(host.querySelectorAll('.ddt-ruler__tick')).toHaveLength(211)
    expect(host.querySelectorAll('.ddt-ruler__tick--label')).toHaveLength(22)
    expect(host.querySelectorAll('.ddt-ruler__label')[1]!.textContent).toBe('1')
    expect(host.querySelectorAll('.ddt-ruler__zone')).toHaveLength(2)
    const left = handle('left')
    expect(left.getAttribute('role')).toBe('slider')
    expect(left.tabIndex).toBe(0)
    expect(left.getAttribute('aria-valuenow')).toBe('20')
    expect(left.getAttribute('aria-valuemin')).toBe('5')
    expect(left.getAttribute('aria-valuemax')).toBe('60')
    expect(left.getAttribute('aria-orientation')).toBe('horizontal')
    expect(parseFloat(ruler.elements.horizontal!.style.width)).toBeCloseTo(210 * PX_PER_MM, 2)
  })

  it('both: horizontal + vertical, vertical height = A4 height', () => {
    ruler = createRuler({ element: host, layout: layout(), orientation: 'both' })
    expect(ruler.elements.horizontal).not.toBeNull()
    expect(ruler.elements.vertical).not.toBeNull()
    expect(host.querySelectorAll('[role="slider"]')).toHaveLength(4)
    expect(handle('top').getAttribute('aria-orientation')).toBe('vertical')
    expect(parseFloat(ruler.elements.vertical!.style.height)).toBeCloseTo(297 * PX_PER_MM, 2)
  })

  it('positions handles from the margins and scales with zoom', () => {
    ruler = createRuler({ element: host, layout: layout({ left: 30, right: 10 }), zoom: 2 })
    expect(parseFloat(handle('left').style.left)).toBeCloseTo(30 * PX_PER_MM * 2, 2)
    expect(parseFloat(handle('right').style.left)).toBeCloseTo(200 * PX_PER_MM * 2, 2)
    ruler.setZoom(1)
    expect(parseFloat(handle('left').style.left)).toBeCloseTo(30 * PX_PER_MM, 2)
  })

  it('injects the stylesheet once and removes it with the last ruler', () => {
    const second = document.createElement('div')
    document.body.appendChild(second)
    ruler = createRuler({ element: host, layout: layout() })
    const other = createRuler({ element: second, layout: layout() })
    expect(document.head.querySelectorAll('style[data-ddt-ruler]')).toHaveLength(1)
    ruler.destroy()
    expect(document.head.querySelectorAll('style[data-ddt-ruler]')).toHaveLength(1)
    other.destroy()
    expect(document.head.querySelectorAll('style[data-ddt-ruler]')).toHaveLength(0)
    second.remove()
  })

  it('injectStyles: false adds no <style>', () => {
    ruler = createRuler({ element: host, layout: layout(), injectStyles: false })
    expect(document.head.querySelectorAll('style[data-ddt-ruler]')).toHaveLength(0)
  })

  it('inch unit changes labels and aria-valuetext', () => {
    ruler = createRuler({ element: host, layout: layout({ left: 25.4 }), unit: 'in' })
    expect(host.querySelectorAll('.ddt-ruler__tick--label')).toHaveLength(9)
    expect(handle('left').getAttribute('aria-valuetext')).toBe('25.4 mm (1.00")')
    ruler.setUnit('cm')
    // 2 numbers in the margin zone (the 25.4 mm margin starts at 5.4 mm), the zero, then 18 more to the right edge
    expect(host.querySelectorAll('.ddt-ruler__tick--label')).toHaveLength(21)
  })

  it('counts from the margin: the label 0 stands at the left margin, and moves with it', () => {
    ruler = createRuler({ element: host, layout: layout({ left: 20 }) })
    const zeroAt = (): string => {
      const labels = [...host.querySelectorAll<HTMLElement>('.ddt-ruler__tick--label')]
      return labels.find((n) => n.textContent === '0')!.style.left
    }
    expect(zeroAt()).toBe(`${Math.round((20 / 210) * 1e6) / 1e4}%`)
    expect(host.querySelectorAll('.ddt-ruler__tick')).toHaveLength(211)
    ruler.setLayout(layout({ left: 30 }))
    expect(zeroAt()).toBe(`${Math.round((30 / 210) * 1e6) / 1e4}%`)
  })

  it('mm and pt scales change the numbers and the margin read-out', () => {
    ruler = createRuler({ element: host, layout: layout({ left: 20 }), unit: 'mm' })
    expect(handle('left').getAttribute('aria-valuetext')).toBe('20 mm')
    expect([...host.querySelectorAll('.ddt-ruler__label')].some((n) => n.textContent === '10')).toBe(true)
    ruler.setUnit('pt')
    expect(handle('left').getAttribute('aria-valuetext')).toBe('20 mm (56.7 pt)')
    expect([...host.querySelectorAll('.ddt-ruler__label')].some((n) => n.textContent === '36')).toBe(true)
    ruler.setUnit('nonsense' as never)
    expect(handle('left').getAttribute('aria-valuetext')).toBe('20 mm (2.00 cm)')
  })

  it('setLayout moves handles and aria values; getMargins returns a copy', () => {
    ruler = createRuler({ element: host, layout: layout() })
    ruler.setLayout(layout({ left: 33, right: 7 }))
    expect(handle('left').getAttribute('aria-valuenow')).toBe('33')
    expect(handle('right').getAttribute('aria-valuenow')).toBe('7')
    const m = ruler.getMargins()
    m.left = 1
    expect(ruler.getMargins().left).toBe(33)
  })

  it('setLayout clamps hostile margins', () => {
    ruler = createRuler({ element: host, layout: layout({ left: 999, right: -4 }) })
    expect(ruler.getMargins().left).toBe(60)
    expect(ruler.getMargins().right).toBe(5)
  })

  it('destroy removes everything and is idempotent; later calls are no-ops', () => {
    ruler = createRuler({ element: host, layout: layout() })
    ruler.destroy()
    ruler.destroy()
    expect(host.children).toHaveLength(0)
    expect(() => {
      ruler!.setLayout(layout())
      ruler!.setZoom(2)
    }).not.toThrow()
  })

  it('exposes custom labels', () => {
    ruler = createRuler({ element: host, layout: layout(), labels: { left: 'Left margin' } })
    expect(handle('left').getAttribute('aria-label')).toBe('Left margin')
    expect(handle('right').getAttribute('aria-label')).toBe('Right margin')
  })
})

describe('createRuler: keyboard', () => {
  it('arrows move the handle visually by 1 mm; shift by 5 mm', () => {
    const calls: [PageMarginsMm, boolean][] = []
    ruler = createRuler({ element: host, layout: layout(), onMarginsChange: (m, f) => calls.push([m, f]) })
    key(handle('left'), 'ArrowRight')
    expect(ruler.getMargins().left).toBe(21)
    key(handle('left'), 'ArrowLeft', { shiftKey: true })
    expect(ruler.getMargins().left).toBe(16)
    key(handle('right'), 'ArrowRight') // moving the right handle right shrinks the right margin
    expect(ruler.getMargins().right).toBe(19)
    key(handle('right'), 'ArrowLeft', { shiftKey: true })
    expect(ruler.getMargins().right).toBe(24)
    expect(calls.map(([, f]) => f)).toEqual([true, true, true, true])
    expect(calls[0]![0].left).toBe(21)
    expect(handle('left').getAttribute('aria-valuenow')).toBe('16')
  })

  it('ignores the other axis arrows and unrelated keys', () => {
    const cb = vi.fn()
    ruler = createRuler({ element: host, layout: layout(), onMarginsChange: cb })
    key(handle('left'), 'ArrowUp')
    key(handle('left'), 'a')
    expect(cb).not.toHaveBeenCalled()
  })

  it('vertical handles use up/down', () => {
    ruler = createRuler({ element: host, layout: layout(), orientation: 'vertical' })
    key(handle('top'), 'ArrowDown')
    expect(ruler.getMargins().top).toBe(21)
    key(handle('bottom'), 'ArrowDown')
    expect(ruler.getMargins().bottom).toBe(19)
  })

  it('stops at 5 and 60 mm without reporting', () => {
    const cb = vi.fn()
    ruler = createRuler({ element: host, layout: layout({ left: 5, right: 60 }), onMarginsChange: cb })
    key(handle('left'), 'ArrowLeft')
    key(handle('right'), 'ArrowLeft')
    expect(cb).not.toHaveBeenCalled()
    expect(ruler.getMargins().left).toBe(5)
  })

  it('Home / End jump to min / max', () => {
    ruler = createRuler({ element: host, layout: layout() })
    key(handle('left'), 'Home')
    expect(ruler.getMargins().left).toBe(5)
    key(handle('left'), 'End')
    expect(ruler.getMargins().left).toBe(60)
  })

  it('prevents default on handled keys only', () => {
    ruler = createRuler({ element: host, layout: layout() })
    const e = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })
    handle('left').dispatchEvent(e)
    expect(e.defaultPrevented).toBe(true)
    const t = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    handle('left').dispatchEvent(t)
    expect(t.defaultPrevented).toBe(false)
  })
})

describe('createRuler: pointer drag (simulated)', () => {
  it('reports non-final while dragging and a single final on release', () => {
    const calls: [PageMarginsMm, boolean][] = []
    ruler = createRuler({ element: host, layout: layout(), onMarginsChange: (m, f) => calls.push([{ ...m }, f]) })
    const h = handle('left')
    pointer(h, 'pointerdown', 100, 10)
    pointer(window, 'pointermove', 120, 10)
    pointer(window, 'pointermove', 140, 10)
    pointer(window, 'pointerup', 140, 10)
    pointer(window, 'pointerup', 140, 10) // stray second up must not report again
    const finals = calls.filter(([, f]) => f)
    expect(finals).toHaveLength(1)
    expect(calls.slice(0, -1).every(([, f]) => !f)).toBe(true)
    expect(finals[0]![0].left).toBe(30.5) // 40 px = 10.58 mm -> 20 + 10.58 -> 30.5
    expect(ruler.getMargins().left).toBe(30.5)
  })

  it('events after release are ignored (handle is not stuck)', () => {
    const cb = vi.fn()
    ruler = createRuler({ element: host, layout: layout(), onMarginsChange: cb })
    pointer(handle('left'), 'pointerdown', 100, 10)
    pointer(window, 'pointermove', 140, 10)
    pointer(window, 'pointerup', 140, 10)
    cb.mockClear()
    pointer(window, 'pointermove', 300, 10)
    expect(cb).not.toHaveBeenCalled()
    expect(ruler.getMargins().left).toBe(30.5)
  })

  it('Escape cancels, restores and reports the original margins once as final', () => {
    const calls: [PageMarginsMm, boolean][] = []
    ruler = createRuler({ element: host, layout: layout(), onMarginsChange: (m, f) => calls.push([{ ...m }, f]) })
    pointer(handle('left'), 'pointerdown', 100, 10)
    pointer(window, 'pointermove', 140, 10)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(ruler.getMargins().left).toBe(20)
    expect(calls.at(-1)).toEqual([{ top: 20, right: 20, bottom: 20, left: 20 }, true])
    expect(calls.filter(([, f]) => f)).toHaveLength(1)
    pointer(window, 'pointerup', 140, 10)
    expect(calls.filter(([, f]) => f)).toHaveLength(1)
  })

  it('Escape without any movement reports nothing', () => {
    const cb = vi.fn()
    ruler = createRuler({ element: host, layout: layout(), onMarginsChange: cb })
    pointer(handle('left'), 'pointerdown', 100, 10)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    pointer(window, 'pointerup', 100, 10)
    expect(cb).not.toHaveBeenCalled()
  })

  it('a click without movement reports nothing', () => {
    const cb = vi.fn()
    ruler = createRuler({ element: host, layout: layout(), onMarginsChange: cb })
    pointer(handle('left'), 'pointerdown', 100, 10)
    pointer(window, 'pointerup', 100, 10)
    expect(cb).not.toHaveBeenCalled()
  })

  it('right handle dragged right shrinks the right margin; snaps to 0.5 mm', () => {
    ruler = createRuler({ element: host, layout: layout() })
    pointer(handle('right'), 'pointerdown', 700, 10)
    pointer(window, 'pointermove', 740, 10, { altKey: true })
    expect(ruler.getMargins().right).toBe(9.5) // 20 - 10.58 = 9.42 -> 9.5
    pointer(window, 'pointermove', 740, 10)
    expect(ruler.getMargins().right).toBe(9.5) // the half-millimetre grid is the same with or without Alt
    pointer(window, 'pointerup', 740, 10)
  })

  it('margins cannot cross or leave 5..60 however far the pointer goes', () => {
    ruler = createRuler({ element: host, layout: layout({ left: 20, right: 60 }) })
    pointer(handle('left'), 'pointerdown', 100, 10)
    pointer(window, 'pointermove', 5000, 10)
    expect(ruler.getMargins().left).toBe(60)
    pointer(window, 'pointermove', -5000, 10)
    expect(ruler.getMargins().left).toBe(5)
    pointer(window, 'pointerup', -5000, 10)
  })

  it('pointercancel restores like Escape', () => {
    const cb = vi.fn()
    ruler = createRuler({ element: host, layout: layout(), onMarginsChange: cb })
    pointer(handle('left'), 'pointerdown', 100, 10)
    pointer(window, 'pointermove', 140, 10)
    pointer(window, 'pointercancel', 140, 10)
    expect(ruler.getMargins().left).toBe(20)
    expect(cb).toHaveBeenLastCalledWith({ top: 20, right: 20, bottom: 20, left: 20 }, true)
  })

  it('destroy during a drag aborts silently and removes window listeners', () => {
    const cb = vi.fn()
    ruler = createRuler({ element: host, layout: layout(), onMarginsChange: cb })
    pointer(handle('left'), 'pointerdown', 100, 10)
    pointer(window, 'pointermove', 140, 10)
    cb.mockClear()
    ruler.destroy()
    pointer(window, 'pointermove', 200, 10)
    pointer(window, 'pointerup', 200, 10)
    expect(cb).not.toHaveBeenCalled()
  })

  it('ignores non-primary buttons', () => {
    const cb = vi.fn()
    ruler = createRuler({ element: host, layout: layout(), onMarginsChange: cb })
    pointer(handle('left'), 'pointerdown', 100, 10, { button: 2 })
    pointer(window, 'pointermove', 140, 10)
    expect(cb).not.toHaveBeenCalled()
  })

  it('setLayout during a drag does not break the drag', () => {
    ruler = createRuler({ element: host, layout: layout(), onMarginsChange: (m) => ruler!.setLayout(layout(m)) })
    pointer(handle('left'), 'pointerdown', 100, 10)
    pointer(window, 'pointermove', 140, 10)
    pointer(window, 'pointermove', 180, 10)
    pointer(window, 'pointerup', 180, 10)
    expect(ruler.getMargins().left).toBe(41) // 80 px = 21.17 mm -> 41.17 -> 41
  })
})
