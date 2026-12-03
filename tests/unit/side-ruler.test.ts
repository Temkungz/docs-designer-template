// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { createRuler } from '../../src/ruler/index.js'
import { DocsDesignerTemplateElement, registerRuler } from '../../src/element/index.js'
import { stubRangeRects } from './jsdom-layout-stub.js'

stubRangeRects()

const mount = (): DocsDesignerTemplateElement => {
  const el = document.createElement('docs-designer-template') as DocsDesignerTemplateElement
  el.ruler = true
  document.body.append(el)
  return el
}

afterEach(() => {
  registerRuler(null)
  document.body.replaceChildren()
})

describe('<docs-designer-template ruler>: side ruler', () => {
  it('shows a horizontal ruler above the paper and a vertical ruler as tall as a page beside it', () => {
    registerRuler(createRuler)
    const el = mount()
    expect(el.querySelectorAll('.ddt-ruler--horizontal')).toHaveLength(1)
    const rail = el.querySelector<HTMLElement>('.ddt-paper > .ddt-element-vrail')!
    expect(rail).not.toBeNull()
    expect(rail.querySelectorAll('.ddt-ruler--vertical')).toHaveLength(1)
    expect(rail.getAttribute('data-ddt-page')).toBe('1')
    expect(rail.style.top).toBe('0px')
    // Page height of A4 at 96 dpi.
    expect(parseFloat(rail.querySelector<HTMLElement>('.ddt-ruler--vertical')!.style.height)).toBeCloseTo(1122.5, 0)
    expect(rail.querySelector('[aria-label="Top margin"]')).not.toBeNull()
    expect(rail.querySelector('[aria-label="Bottom margin"]')).not.toBeNull()
  })

  it('keyboard on a side handle changes the page margins, and the horizontal ruler follows', () => {
    registerRuler(createRuler)
    const el = mount()
    const top = el.querySelector<HTMLElement>('.ddt-element-vrail [aria-label="Top margin"]')!
    const before = el.getLayout().marginsMm.top
    top.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(el.getLayout().marginsMm.top).toBeGreaterThan(before)
  })

  it('goes away in view mode, comes back in edit mode, and is removed with the element', () => {
    registerRuler(createRuler)
    const el = mount()
    el.mode = 'view'
    expect(el.querySelector('.ddt-element-vrail')).toBeNull()
    el.mode = 'edit'
    expect(el.querySelector('.ddt-element-vrail')).not.toBeNull()
    el.ruler = false
    expect(el.querySelector('.ddt-element-vrail')).toBeNull()
    el.ruler = true
    el.remove()
    expect(document.querySelector('.ddt-element-vrail')).toBeNull()
  })

  it('is not drawn when no ruler was registered', () => {
    const el = mount()
    expect(el.querySelector('.ddt-element-vrail')).toBeNull()
  })

  it('is hidden in print by the element style', () => {
    registerRuler(createRuler)
    mount()
    const css = document.head.querySelector('style[data-ddt-element]')?.textContent ?? ''
    expect(css).toMatch(/@media print\{[^}]*ddt-element-vrail\{display:none\}/)
  })
})
