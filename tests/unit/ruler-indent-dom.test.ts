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
  Object.defineProperty(e, 'pointerType', { value: init.pointerType ?? 'mouse' })
  target.dispatchEvent(e)
}

describe('ruler indent markers', () => {
  it('draws no markers unless the indent option is on', () => {
    ruler = createRuler({ element: host, layout })
    ruler.setIndent({ leftMm: 10, firstLineMm: 0 })
    expect(host.querySelectorAll('.ddt-ruler__indent')).toHaveLength(0)
  })

  it('draws two hidden sliders, and shows them when given an indent', () => {
    ruler = createRuler({ element: host, layout, indent: true })
    expect(host.querySelectorAll('.ddt-ruler__indent')).toHaveLength(2)
    for (const name of ['firstLine', 'left']) {
      expect(marker(name).hidden).toBe(true)
      expect(marker(name).getAttribute('role')).toBe('slider')
    }
    ruler.setIndent({ leftMm: 20, firstLineMm: 10 })
    for (const name of ['firstLine', 'left']) expect(marker(name).hidden).toBe(false)
    ruler.setIndent(null)
    for (const name of ['firstLine', 'left']) expect(marker(name).hidden).toBe(true)
  })

  it('stands each marker at margin + indent, and names them for screen readers', () => {
    ruler = createRuler({ element: host, layout, indent: true })
    ruler.setIndent({ leftMm: 20, firstLineMm: 10 })
    expect(parseFloat(marker('firstLine').style.left)).toBeCloseTo(px(20 + 20 + 10), 2)
    expect(parseFloat(marker('left').style.left)).toBeCloseTo(px(20 + 20), 2)
    expect(marker('firstLine').getAttribute('aria-label')).toBe('First line indent')
    expect(marker('left').getAttribute('aria-label')).toBe('Whole paragraph indent')
    expect(marker('firstLine').getAttribute('aria-valuenow')).toBe('30')
    expect(marker('left').getAttribute('aria-valuenow')).toBe('20')
  })

  it('gives every margin handle and marker a hover tooltip with its name, replaceable by the host', () => {
    const hints = (): (string | null)[] => [...host.querySelectorAll('.ddt-ruler__hint')].map((n) => n.textContent)
    ruler = createRuler({ element: host, layout, indent: true })
    expect(hints()).toEqual(['Left margin', 'Right margin', 'First line indent', 'Whole paragraph indent'])
    ruler.destroy()
    ruler = createRuler({ element: host, layout, indent: true, labels: { left: 'ขอบซ้าย' }, indentLabels: { left: 'ทั้งย่อหน้า' } })
    expect(hints()).toEqual(['ขอบซ้าย', 'Right margin', 'First line indent', 'ทั้งย่อหน้า'])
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
    expect(host.querySelectorAll('.ddt-ruler--horizontal .ddt-ruler__indent')).toHaveLength(2)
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

  it('dragging the first-line marker left of the paragraph marker makes a hanging indent', () => {
    const calls: Array<[ParagraphIndentMm, boolean]> = []
    ruler = createRuler({ element: host, layout, indent: true, onIndentChange: (i, final) => calls.push([i, final]) })
    ruler.setIndent({ leftMm: 25, firstLineMm: 0 })
    pointer(marker('firstLine'), 'pointerdown', 150)
    pointer(window, 'pointermove', 150 - px(25))
    pointer(window, 'pointerup', 150 - px(25))
    expect(calls.at(-1)).toEqual([{ leftMm: 25, firstLineMm: -25 }, true])
  })

  it('puts the two markers in two rows (class per marker) so they never overlap', () => {
    ruler = createRuler({ element: host, layout, indent: true })
    expect(marker('firstLine').className).toContain('ddt-ruler__indent--firstLine')
    expect(marker('left').className).toContain('ddt-ruler__indent--left')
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

describe('indent label while dragging', () => {
  it('shows the name and the distance in the unit of the ruler, and follows the drag', () => {
    ruler = createRuler({ element: host, layout, indent: true, unit: 'cm' })
    ruler.setIndent({ leftMm: 0, firstLineMm: 0 })
    const tip = marker('firstLine').querySelector('.ddt-ruler__tip')!
    expect(tip.textContent).toBe('First line indent 0 cm')
    pointer(marker('firstLine'), 'pointerdown', 100)
    pointer(window, 'pointermove', 100 + px(12.5))
    expect(tip.textContent).toBe('First line indent 1.25 cm')
    pointer(window, 'pointerup', 100 + px(12.5))
    expect(marker('firstLine').getAttribute('aria-valuetext')).toBe('1.25 cm')
  })

  it('uses the unit of the ruler, and setUnit changes it', () => {
    ruler = createRuler({ element: host, layout, indent: true, unit: 'mm' })
    ruler.setIndent({ leftMm: 12.5, firstLineMm: 0 })
    expect(marker('left').getAttribute('aria-valuetext')).toBe('12.5 mm')
    ruler.setUnit('in')
    expect(marker('left').getAttribute('aria-valuetext')).toBe('0.49"')
  })

  it('formatIndentValue replaces the text of the distance', () => {
    ruler = createRuler({ element: host, layout, indent: true, formatIndentValue: (mm, unit) => `${(mm / 10).toFixed(1)} ซม. (${unit})` })
    ruler.setIndent({ leftMm: 12.5, firstLineMm: 0 })
    expect(marker('left').querySelector('.ddt-ruler__tip')!.textContent).toBe('Whole paragraph indent 1.3 ซม. (cm)')
    expect(marker('left').getAttribute('aria-valuetext')).toBe('1.3 ซม. (cm)')
  })
})

describe('dashed guide line', () => {
  const guide = (): HTMLElement | null => host.querySelector<HTMLElement>('.ddt-ruler__guide')

  it('shows only while a marker is dragged, at the marker, and never takes the pointer', () => {
    ruler = createRuler({ element: host, layout, indent: true })
    ruler.setIndent({ leftMm: 0, firstLineMm: 0 })
    expect(guide()!.hidden).toBe(true)
    expect(guide()!.getAttribute('aria-hidden')).toBe('true')
    pointer(marker('firstLine'), 'pointerdown', 100)
    expect(guide()!.hidden).toBe(false)
    pointer(window, 'pointermove', 100 + px(10))
    expect(parseFloat(guide()!.style.left)).toBeCloseTo(px(30), 1)
    pointer(window, 'pointerup', 100 + px(10))
    expect(guide()!.hidden).toBe(true)
  })

  it('goes away when the drag is cancelled with Escape', () => {
    ruler = createRuler({ element: host, layout, indent: true })
    ruler.setIndent({ leftMm: 0, firstLineMm: 0 })
    pointer(marker('left'), 'pointerdown', 100)
    expect(guide()!.hidden).toBe(false)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(guide()!.hidden).toBe(true)
  })

  it('ends at the bottom of guideArea, or of the window', () => {
    const area = document.createElement('div')
    document.body.append(area)
    const rulerBottom = 24
    area.getBoundingClientRect = () => ({ bottom: 300 }) as DOMRect
    ruler = createRuler({ element: host, layout, indent: true, guideArea: area })
    host.querySelector<HTMLElement>('.ddt-ruler--horizontal')!.getBoundingClientRect = () => ({ bottom: rulerBottom }) as DOMRect
    ruler.setIndent({ leftMm: 0, firstLineMm: 0 })
    pointer(marker('left'), 'pointerdown', 100)
    expect(guide()!.style.height).toBe(`${300 - rulerBottom}px`)
    pointer(window, 'pointerup', 100)
    area.remove()
  })

  it('indentGuide: false draws no guide', () => {
    ruler = createRuler({ element: host, layout, indent: true, indentGuide: false })
    expect(guide()).toBeNull()
  })
})

describe('typing an exact distance', () => {
  const box = (): HTMLElement => host.querySelector<HTMLElement>('.ddt-ruler__edit')!
  const input = (): HTMLInputElement => host.querySelector<HTMLInputElement>('.ddt-ruler__edit-input')!
  const type = (text: string): void => {
    input().value = text
    input().dispatchEvent(new Event('input', { bubbles: true }))
  }
  const enter = (): void => key(input(), 'Enter')
  const setup = (indent: ParagraphIndentMm, extra: Record<string, unknown> = {}): Array<[ParagraphIndentMm, boolean]> => {
    const calls: Array<[ParagraphIndentMm, boolean]> = []
    ruler = createRuler({ element: host, layout, indent: true, onIndentChange: (i, final) => calls.push([i, final]), ...extra })
    ruler.setIndent(indent)
    return calls
  }

  it('is closed until a marker is clicked without moving; then it holds the current distance', () => {
    setup({ leftMm: 12.5, firstLineMm: 0 })
    expect(box().hidden).toBe(true)
    pointer(marker('left'), 'pointerdown', 100)
    pointer(window, 'pointerup', 100)
    expect(box().hidden).toBe(false)
    expect(input().value).toBe('1.25')
    expect(box().querySelector('.ddt-ruler__edit-name')!.textContent).toBe('Whole paragraph indent')
    expect(box().querySelector('.ddt-ruler__edit-unit')!.textContent).toBe('cm')
    expect(document.activeElement).toBe(input())
  })

  it('a drag does not open it', () => {
    setup({ leftMm: 0, firstLineMm: 0 })
    pointer(marker('left'), 'pointerdown', 100)
    pointer(window, 'pointermove', 100 + px(10))
    pointer(window, 'pointerup', 100 + px(10))
    expect(box().hidden).toBe(true)
  })

  it('Enter on a focused marker opens it too', () => {
    setup({ leftMm: 10, firstLineMm: 0 })
    key(marker('firstLine'), 'Enter')
    expect(box().hidden).toBe(false)
    expect(input().value).toBe('1')
  })

  it('Enter applies the typed distance as one final change', () => {
    const calls = setup({ leftMm: 10, firstLineMm: 0 })
    key(marker('left'), 'Enter')
    type('2.5')
    enter()
    expect(calls).toEqual([[{ leftMm: 25, firstLineMm: 0 }, true]])
    expect(box().hidden).toBe(true)
    expect(marker('left').getAttribute('aria-valuenow')).toBe('25')
  })

  it('typing a first-line distance left of the paragraph marker makes a hanging indent', () => {
    const calls = setup({ leftMm: 25, firstLineMm: 0 })
    key(marker('firstLine'), 'Enter')
    type('0')
    enter()
    expect(calls.at(-1)).toEqual([{ leftMm: 25, firstLineMm: -25 }, true])
  })

  it('reads the unit the person typed, and a decimal comma', () => {
    const calls = setup({ leftMm: 0, firstLineMm: 0 })
    key(marker('left'), 'Enter')
    type('1,5 cm')
    enter()
    expect(calls.at(-1)).toEqual([{ leftMm: 15, firstLineMm: 0 }, true])
    key(marker('left'), 'Enter')
    type('0.5"')
    enter()
    expect(calls.at(-1)).toEqual([{ leftMm: 12.7, firstLineMm: 0 }, true])
  })

  it('a number without a unit is in the unit of the ruler', () => {
    const calls = setup({ leftMm: 0, firstLineMm: 0 }, { unit: 'mm' })
    key(marker('left'), 'Enter')
    expect(box().querySelector('.ddt-ruler__edit-unit')!.textContent).toBe('mm')
    type('30')
    enter()
    expect(calls.at(-1)).toEqual([{ leftMm: 30, firstLineMm: 0 }, true])
  })

  it('keeps the same limits as dragging', () => {
    const calls = setup({ leftMm: 0, firstLineMm: 0 })
    key(marker('firstLine'), 'Enter')
    type('999')
    enter()
    expect(calls.at(-1)?.[0].firstLineMm).toBe(170 - 10)
  })

  it('something that is not a distance keeps the box open and marks it', () => {
    const calls = setup({ leftMm: 10, firstLineMm: 0 })
    key(marker('left'), 'Enter')
    type('abc')
    enter()
    expect(box().hidden).toBe(false)
    expect(input().getAttribute('aria-invalid')).toBe('true')
    expect(calls).toHaveLength(0)
    type('2')
    expect(input().hasAttribute('aria-invalid')).toBe(false)
  })

  it('Escape closes without a change and gives the focus back', () => {
    const calls = setup({ leftMm: 10, firstLineMm: 0 })
    const text = document.createElement('div')
    text.tabIndex = 0
    document.body.append(text)
    text.focus()
    key(marker('left'), 'Enter')
    type('5')
    key(input(), 'Escape')
    expect(box().hidden).toBe(true)
    expect(calls).toHaveLength(0)
    expect(document.activeElement).toBe(text)
    text.remove()
  })

  const press = (): void => void document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
  const later = (ms = 0): Promise<unknown> => new Promise((resolve) => setTimeout(resolve, ms))
  /** A tap of a finger (or a pen) on a marker opens its box; only then may a keyboard without Enter be what is typing. */
  const tapOpen = (name: string, pointerType = 'touch'): void => {
    pointer(marker(name), 'pointerdown', 10, { pointerType })
    pointer(window, 'pointerup', 10, { pointerType })
    expect(box().hidden).toBe(false)
  }
  /** What the ✓ of a phone's number keyboard does to the page: the box loses the focus, with no key and no press. */
  const putKeyboardAway = async (): Promise<void> => {
    input().blur()
    await later()
  }

  it('the keyboard being put away (the focus just goes) applies what was typed, and does not take the focus back', async () => {
    for (const pointerType of ['touch', 'pen']) {
      const calls = setup({ leftMm: 10, firstLineMm: 0 })
      tapOpen('left', pointerType)
      type('5')
      await putKeyboardAway()
      expect(box().hidden).toBe(true)
      expect(calls).toEqual([[{ leftMm: 50, firstLineMm: 0 }, true]])
      expect(document.activeElement).toBe(document.body)
      ruler!.destroy()
    }
  })

  it('a box opened by the mouse or the keyboard is cancelled by losing the focus, as before', async () => {
    const calls = setup({ leftMm: 10, firstLineMm: 0 })
    tapOpen('left', 'mouse')
    type('5')
    await putKeyboardAway()
    key(marker('left'), 'Enter')
    type('6')
    await putKeyboardAway()
    expect(box().hidden).toBe(true)
    expect(calls).toHaveLength(0)
  })

  it('a press elsewhere closes it without a change: a click, and a finger held down', async () => {
    const calls = setup({ leftMm: 10, firstLineMm: 0 })
    tapOpen('left')
    type('5')
    press()
    await putKeyboardAway()
    tapOpen('left')
    type('6')
    pointer(document.body, 'pointerdown', 0, { pointerType: 'touch' })
    await later(600) // a long press: the focus goes while the finger is still down
    await putKeyboardAway()
    expect(box().hidden).toBe(true)
    expect(calls).toHaveLength(0)
  })

  it('a press that did not take the focus does not count for a blur that comes well after it', async () => {
    const calls = setup({ leftMm: 10, firstLineMm: 0 })
    tapOpen('left')
    type('5')
    pointer(document.body, 'pointerdown', 0, { pointerType: 'touch' })
    pointer(document.body, 'pointerup', 0, { pointerType: 'touch' })
    await later(600)
    await putKeyboardAway()
    expect(calls).toEqual([[{ leftMm: 50, firstLineMm: 0 }, true]])
  })

  it('moving the focus to something else closes it without a change: a control, a frame', async () => {
    const calls = setup({ leftMm: 10, firstLineMm: 0 })
    const other = document.createElement('button')
    const frame = document.createElement('iframe')
    document.body.append(other, frame)
    tapOpen('left')
    type('5')
    other.focus()
    await later()
    tapOpen('left')
    type('6')
    input().blur()
    frame.focus()
    await later()
    expect(box().hidden).toBe(true)
    expect(calls).toHaveLength(0)
    other.remove()
    frame.remove()
  })

  it('an editor taken away or hidden with the box open changes nothing', async () => {
    const calls = setup({ leftMm: 10, firstLineMm: 0 })
    tapOpen('left')
    type('5')
    input().blur()
    host.remove() // a frame-work takes its elements away first and tells the ruler afterwards
    await later()
    document.body.append(host)
    expect(box().hidden).toBe(true)
    tapOpen('left')
    type('6')
    input().blur()
    ruler!.destroy()
    await later()
    expect(calls).toHaveLength(0)
  })

  it('put away with the shown value untouched: nothing changes, even where the unit rounds it', async () => {
    const calls = setup({ leftMm: 10, firstLineMm: 0 }, { unit: 'in' })
    tapOpen('left')
    await putKeyboardAway()
    expect(box().hidden).toBe(true)
    expect(calls).toHaveLength(0)
  })

  it('put away with something that is not a distance: the box closes without a change', async () => {
    const calls = setup({ leftMm: 10, firstLineMm: 0 })
    tapOpen('left')
    type('abc')
    await putKeyboardAway()
    expect(box().hidden).toBe(true)
    expect(calls).toHaveLength(0)
  })

  it('keys typed in the box do not reach the page shortcuts', () => {
    setup({ leftMm: 10, firstLineMm: 0 })
    key(marker('left'), 'Enter')
    const seen = vi.fn()
    document.addEventListener('keydown', seen)
    key(input(), 'b', { ctrlKey: true })
    document.removeEventListener('keydown', seen)
    expect(seen).not.toHaveBeenCalled()
  })

  it('closes when the paragraph changes under it, and when the markers hide', () => {
    setup({ leftMm: 10, firstLineMm: 0 })
    key(marker('left'), 'Enter')
    ruler!.setIndent({ leftMm: 30, firstLineMm: 0 })
    expect(box().hidden).toBe(true)
    key(marker('left'), 'Enter')
    ruler!.setIndent(null)
    expect(box().hidden).toBe(true)
  })

  it('indentValueInput: false draws no box and a click does nothing', () => {
    setup({ leftMm: 10, firstLineMm: 0 }, { indentValueInput: false })
    expect(host.querySelector('.ddt-ruler__edit')).toBeNull()
    pointer(marker('left'), 'pointerdown', 100)
    pointer(window, 'pointerup', 100)
    key(marker('left'), 'Enter')
    expect(host.querySelector('.ddt-ruler__edit')).toBeNull()
  })

  it('destroy removes the box', () => {
    setup({ leftMm: 10, firstLineMm: 0 })
    key(marker('left'), 'Enter')
    ruler!.destroy()
    ruler = undefined
    expect(host.querySelector('.ddt-ruler__edit')).toBeNull()
  })
})
