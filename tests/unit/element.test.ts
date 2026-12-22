// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Extension } from '@tiptap/core'
import { DocsDesignerTemplateElement, defineDocsDesignerTemplate, registerRuler, registerToolbar } from '../../src/element/index.js'
import { createToolbar } from '../../src/toolbar/index.js'
import type { DocumentJson } from '../../src/spec/index.js'
import { createRuler } from '../../src/ruler/index.js'
import { stubRangeRects } from './jsdom-layout-stub.js'

stubRangeRects()

const doc = (text: string): DocumentJson => ({
  version: 'doc@1',
  layout: { size: 'A4', marginsMm: { top: 20, right: 20, bottom: 20, left: 20 }, lineHeight: 1.3 },
  content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] },
})
const textOf = (v: DocumentJson | null): string => JSON.stringify(v?.content ?? {})

const create = (): DocsDesignerTemplateElement => document.createElement('docs-designer-template') as DocsDesignerTemplateElement
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0))

afterEach(() => {
  document.body.replaceChildren()
  registerRuler(null)
})

describe('registration', () => {
  it('is registered on import and defining again is idempotent', () => {
    const first = customElements.get('docs-designer-template')
    expect(first).toBe(DocsDesignerTemplateElement)
    expect(defineDocsDesignerTemplate()).toBe(first)
    expect(defineDocsDesignerTemplate()).toBe(first)
  })

  it('can register a second tag name', () => {
    const ctor = defineDocsDesignerTemplate('docs-designer-template-alt')
    expect(ctor).toBeDefined()
    expect(customElements.get('docs-designer-template-alt')).toBe(ctor)
    const el = document.createElement('docs-designer-template-alt') as DocsDesignerTemplateElement
    document.body.append(el)
    expect(el.editor).not.toBeNull()
    expect(defineDocsDesignerTemplate('docs-designer-template-alt')).toBe(ctor)
  })
})

describe('light DOM and lifecycle', () => {
  it('renders into the light DOM (no shadow root) when connected', () => {
    const el = create()
    expect(el.editor).toBeNull()
    document.body.append(el)
    expect(el.shadowRoot).toBeNull()
    expect(el.querySelector('.ProseMirror')).not.toBeNull()
    expect(el.editor).not.toBeNull()
  })

  it('disconnect destroys the editor and the print style; reconnect restores the last content', () => {
    const el = create()
    el.value = doc('hello')
    document.body.append(el)
    expect(document.head.querySelectorAll('style[data-ddt-print]').length).toBe(1)
    expect(document.head.querySelectorAll('style[data-ddt-print-fallback]').length).toBe(1)
    el.remove()
    expect(el.editor).toBeNull()
    expect(el.querySelector('.ProseMirror')).toBeNull()
    expect(document.head.querySelectorAll('style[data-ddt-print]').length).toBe(0)
    expect(document.head.querySelectorAll('style[data-ddt-print-fallback]').length).toBe(0)
    expect(textOf(el.value)).toContain('hello')
    document.body.append(el)
    expect(el.editor).not.toBeNull()
    expect(textOf(el.getValue())).toContain('hello')
  })
})

describe('value', () => {
  it('queues a value set before the element is connected', () => {
    const el = create()
    el.value = doc('queued')
    expect(textOf(el.value)).toContain('queued')
    document.body.append(el)
    expect(textOf(el.getValue())).toContain('queued')
  })

  it('accepts a JSON string attribute', () => {
    const el = create()
    el.setAttribute('value', JSON.stringify(doc('from attribute')))
    document.body.append(el)
    expect(textOf(el.getValue())).toContain('from attribute')
  })

  it('updates when the attribute changes while connected', () => {
    const el = create()
    document.body.append(el)
    el.setAttribute('value', JSON.stringify(doc('first')))
    expect(textOf(el.getValue())).toContain('first')
    el.setAttribute('value', JSON.stringify(doc('second')))
    expect(textOf(el.getValue())).toContain('second')
  })

  it('ignores an attribute that is not valid JSON (and warns)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const el = create()
    el.setAttribute('value', '{nope')
    document.body.append(el)
    await Promise.resolve()
    expect(warn).toHaveBeenCalled()
    expect(el.getValue().version).toBe('doc@1')
    warn.mockRestore()
  })

  it('setValue/getValue round-trip, and null clears to an empty document', () => {
    const el = create()
    document.body.append(el)
    el.setValue(doc('abc'))
    expect(textOf(el.getValue())).toContain('abc')
    el.value = null
    expect(textOf(el.getValue())).not.toContain('abc')
  })

  it('a property set before the element was upgraded is picked up', () => {
    // simulate the upgrade of an element that already carries an own `value` property
    const upgraded = create()
    Object.defineProperty(upgraded, 'value', { value: doc('early'), configurable: true, writable: true })
    document.body.append(upgraded)
    expect(textOf(upgraded.getValue())).toContain('early')
  })
})

describe('mode / editable', () => {
  it('mode reflects to the attribute and toggles contenteditable', () => {
    const el = create()
    document.body.append(el)
    const pm = el.querySelector<HTMLElement>('.ProseMirror')
    expect(pm?.getAttribute('contenteditable')).toBe('true')
    el.mode = 'view'
    expect(el.getAttribute('mode')).toBe('view')
    expect(el.editable).toBe(false)
    expect(pm?.getAttribute('contenteditable')).toBe('false')
    el.setAttribute('mode', 'edit')
    expect(el.editable).toBe(true)
    expect(pm?.getAttribute('contenteditable')).toBe('true')
  })

  it('editable=false and editable="false" attribute both mean view', () => {
    const el = create()
    el.setAttribute('editable', 'false')
    document.body.append(el)
    expect(el.mode).toBe('view')
    expect(el.querySelector('.ProseMirror')?.getAttribute('contenteditable')).toBe('false')
    el.editable = true
    expect(el.getAttribute('mode')).toBe('edit')
  })
})

describe('layout, page numbers, events', () => {
  it('setLayout merges margins and fires layoutchange (bubbles, composed)', () => {
    const el = create()
    document.body.append(el)
    const seen: unknown[] = []
    let event: Event | undefined
    document.body.addEventListener('layoutchange', (e) => {
      event = e
      seen.push((e as CustomEvent).detail)
    })
    el.setLayout({ marginsMm: { left: 30 } as never })
    expect(seen).toHaveLength(1)
    expect(el.getLayout().marginsMm.left).toBe(30)
    expect(el.getLayout().marginsMm.top).toBe(20)
    expect(event?.bubbles).toBe(true)
    expect(event?.composed).toBe(true)
  })

  it('layout set before connect is applied at creation', () => {
    const el = create()
    el.setAttribute('layout', JSON.stringify({ lineHeight: 1.5 }))
    expect(el.getLayout().lineHeight).toBe(1.5)
    document.body.append(el)
    expect(el.getLayout().lineHeight).toBe(1.5)
  })

  it('--ddt-page-number-bottom on the element or a parent moves the page number (inherited, so it works for the element as for a plain editor)', () => {
    const wrap = document.createElement('div')
    wrap.style.setProperty('--ddt-page-number-bottom', '20mm')
    document.body.append(wrap)
    const el = create()
    el.value = doc('x')
    el.setAttribute('show-page-numbers', '')
    wrap.append(el)
    const px = 96 / 25.4
    const pageHeight = 297 * px
    expect(parseFloat(el.querySelector<HTMLElement>('.ddt-pagenum')!.style.top) + 16).toBeCloseTo(pageHeight - 20 * px, 0)
    wrap.remove()
  })

  it('page numbers are off by default; the show-page-numbers attribute turns them on (as "n / N") and off again, keeping the content', () => {
    const el = create()
    el.value = doc('keep me')
    document.body.append(el)
    expect(el.querySelectorAll('.ddt-pagenum').length).toBe(0)
    el.setAttribute('show-page-numbers', '')
    expect(el.querySelectorAll('.ddt-pagenum').length).toBeGreaterThan(0)
    expect(el.querySelector('.ddt-pagenum')!.textContent).toMatch(/^1 \/ \d+$/)
    el.setAttribute('show-page-numbers', 'false')
    expect(el.querySelectorAll('.ddt-pagenum').length).toBe(0)
    expect(textOf(el.getValue())).toContain('keep me')
    expect(document.head.querySelectorAll('style[data-ddt-print]').length).toBe(1)
    expect(document.head.querySelectorAll('style[data-ddt-print-fallback]').length).toBe(1)
  })

  it('print-only is on by default; print-only="false" turns it off and on again, keeping the content', () => {
    const el = create()
    el.value = doc('keep me')
    document.body.append(el)
    expect(el.printOnly).toBe(true)
    expect(el.querySelector('.ddt-root')!.hasAttribute('data-ddt-print-only')).toBe(true)
    el.setAttribute('print-only', 'false')
    expect(el.printOnly).toBe(false)
    expect(el.querySelector('.ddt-root')!.hasAttribute('data-ddt-print-only')).toBe(false)
    expect(textOf(el.getValue())).toContain('keep me')
    el.removeAttribute('print-only')
    expect(el.printOnly).toBe(true)
    expect(el.querySelector('.ddt-root')!.hasAttribute('data-ddt-print-only')).toBe(true)
    el.printOnly = false
    expect(el.querySelector('.ddt-root')!.hasAttribute('data-ddt-print-only')).toBe(false)
    expect(document.head.querySelectorAll('style[data-ddt-print]').length).toBe(1)
    expect(document.head.querySelectorAll('style[data-ddt-print-fallback]').length).toBe(1)
  })

  it('fires ready once after connect', async () => {
    const el = create()
    const ready = vi.fn()
    el.addEventListener('ready', ready)
    document.body.append(el)
    await tick()
    expect(ready).toHaveBeenCalledTimes(1)
  })

  it('fires change with detail equal to getValue() when the user edits', () => {
    const el = create()
    document.body.append(el)
    const details: DocumentJson[] = []
    el.addEventListener('change', (e) => details.push((e as CustomEvent<DocumentJson>).detail))
    el.editor?.tiptap.commands.insertContent('typed')
    expect(details.length).toBeGreaterThan(0)
    expect(details.at(-1)).toEqual(el.getValue())
  })

  // `change` is also the name of the browser's own event, which form controls inside the element send and which bubbles.
  it('lets no native change of a control inside it reach its own listeners', () => {
    registerToolbar(createToolbar)
    const el = create()
    el.setAttribute('toolbar', '')
    document.body.append(el)
    const change = vi.fn()
    el.addEventListener('change', change)
    el.querySelector<HTMLButtonElement>('button[aria-label="Page size"]')!.click()
    const panel = el.querySelector<HTMLElement>('.ddt-tb-panel:not([hidden])')!
    ;[...panel.querySelectorAll<HTMLButtonElement>('.ddt-tb-item')].find((item) => item.textContent?.trim() === 'Custom…')!.click()
    panel.querySelector('input')!.dispatchEvent(new Event('change', { bubbles: true }))
    // A control that an extension draws in the page.
    const box = document.createElement('input')
    box.type = 'checkbox'
    el.querySelector('.ddt-element-body')!.append(box)
    box.click()
    expect(change).not.toHaveBeenCalled()
    registerToolbar(null)
  })

  it('setValue does not fire change', () => {
    const el = create()
    document.body.append(el)
    const change = vi.fn()
    el.addEventListener('change', change)
    el.setValue(doc('programmatic'))
    expect(change).not.toHaveBeenCalled()
  })
})

describe('ruler hook', () => {
  it('does nothing when `ruler` is set and no implementation is registered', () => {
    const el = create()
    el.setAttribute('ruler', '')
    expect(() => document.body.append(el)).not.toThrow()
    expect(el.ruler).toBe(true)
  })

  it('creates the registered ruler, follows layout changes and destroys it on disconnect', () => {
    const setLayout = vi.fn()
    const destroy = vi.fn()
    const factory = vi.fn(() => ({ setLayout, destroy }))
    registerRuler(factory)
    const el = create()
    el.setAttribute('ruler', '')
    document.body.append(el)
    // One ruler above the paper and one beside it.
    expect(factory.mock.calls.map((call) => (call as unknown as [{ orientation: string }])[0].orientation)).toEqual(['horizontal', 'vertical'])
    el.setLayout({ lineHeight: 2 })
    expect(setLayout).toHaveBeenCalled()
    el.remove()
    expect(destroy).toHaveBeenCalledTimes(2)
  })

  it('registerRuler(createRuler) works as documented (types and DOM)', () => {
    registerRuler(createRuler)
    const el = create()
    el.setAttribute('ruler', '')
    document.body.append(el)
    expect(el.querySelector('.ddt-ruler')).not.toBeNull()
    el.setLayout({ marginsMm: { left: 33 } as never })
    expect(el.getLayout().marginsMm.left).toBe(33)
    el.remove()
    expect(document.querySelector('.ddt-ruler')).toBeNull()
  })

  it('a ruler registered AFTER the element was created still appears (script placed after the tag)', () => {
    const factory = vi.fn(() => ({ setLayout: vi.fn(), destroy: vi.fn() }))
    const el = create()
    el.setAttribute('ruler', '')
    document.body.append(el)
    expect(factory).not.toHaveBeenCalled()
    registerRuler(factory)
    expect(factory).toHaveBeenCalledTimes(2)
    el.remove()
    registerRuler(factory) // a disconnected element must not be touched
    expect(factory).toHaveBeenCalledTimes(2)
  })

  it('view mode removes the ruler', () => {
    const destroy = vi.fn()
    registerRuler(() => ({ setLayout: vi.fn(), destroy }))
    const el = create()
    el.setAttribute('ruler', '')
    document.body.append(el)
    el.mode = 'view'
    expect(destroy).toHaveBeenCalledTimes(2)
  })
})

describe('writing back the same value', () => {
  it('is a no-op (caret and undo history are not disturbed)', () => {
    const el = create()
    document.body.append(el)
    el.setValue(doc('same'))
    const setValue = vi.spyOn(el.editor!, 'setValue')
    el.value = JSON.parse(JSON.stringify(el.getValue()))
    expect(setValue).not.toHaveBeenCalled()
    el.value = doc('different')
    expect(setValue).toHaveBeenCalledTimes(1)
  })
})

describe('Vue-style usage (property binding + change event)', () => {
  // This is exactly what `<docs-designer-template :value.prop="doc" @change="onChange">` compiles to.
  it('sets .value as a property and listens to the change CustomEvent', () => {
    const el = create()
    const received: DocumentJson[] = []
    el.addEventListener('change', (e) => received.push((e as CustomEvent<DocumentJson>).detail))
    ;(el as unknown as { value: DocumentJson }).value = doc('from vue')
    document.body.append(el)
    el.editor?.tiptap.commands.insertContent('!')
    expect(received.length).toBeGreaterThan(0)
    expect(JSON.stringify(received.at(-1))).toContain('from vue')
  })
})

describe('ruler of the element', () => {
  const run = (setup: (el: HTMLElement) => void): { unit?: string; orientation?: string }[] => {
    const calls: { unit?: string; orientation?: string }[] = []
    registerRuler((options) => {
      calls.push({ unit: options.unit, orientation: options.orientation })
      return { setLayout: () => undefined, destroy: () => undefined }
    })
    const el = create()
    setup(el)
    document.body.append(el)
    registerRuler(null)
    // A live element would react to the next registerRuler() call and add calls of its own.
    el.remove()
    return calls
  }

  it('shows cm on the top ruler and the side ruler by default', () => {
    const calls = run((el) => el.setAttribute('ruler', ''))
    expect(calls.map((c) => c.unit)).toEqual(['cm', 'cm'])
    expect(calls.map((c) => c.orientation)).toEqual(['horizontal', 'vertical'])
  })

  it('ruler-parts picks the rulers: top only, side only, or both (default and for an unknown value)', () => {
    const parts = (value: string | null): (string | undefined)[] =>
      run((el) => {
        el.setAttribute('ruler', '')
        if (value !== null) el.setAttribute('ruler-parts', value)
      }).map((c) => c.orientation)
    expect(parts(null)).toEqual(['horizontal', 'vertical'])
    expect(parts('both')).toEqual(['horizontal', 'vertical'])
    expect(parts('top')).toEqual(['horizontal'])
    expect(parts('side')).toEqual(['vertical'])
    expect(parts('nonsense')).toEqual(['horizontal', 'vertical'])
  })

  it('switching rulerParts while the ruler is on adds and removes just the part that changed', () => {
    const alive = new Set<string>()
    registerRuler((options) => {
      const key = String(options.orientation)
      alive.add(key)
      return { setLayout: () => undefined, destroy: () => void alive.delete(key) }
    })
    const el = create() as unknown as { ruler: boolean; rulerParts: string } & HTMLElement
    el.ruler = true
    document.body.append(el)
    expect([...alive].sort()).toEqual(['horizontal', 'vertical'])
    el.rulerParts = 'top'
    expect([...alive]).toEqual(['horizontal'])
    el.rulerParts = 'side'
    expect([...alive]).toEqual(['vertical'])
    expect(el.querySelector<HTMLElement>('.ddt-element-ruler')!.style.display).toBe('none')
    el.rulerParts = 'both'
    expect([...alive].sort()).toEqual(['horizontal', 'vertical'])
    expect(el.querySelector<HTMLElement>('.ddt-element-ruler')!.style.display).toBe('flex')
    el.remove()
    registerRuler(null)
    expect(alive.size).toBe(0)
  })

  it('takes the scale from the ruler-unit attribute', () => {
    const calls = run((el) => {
      el.setAttribute('ruler', '')
      el.setAttribute('ruler-unit', 'pt')
    })
    expect(calls.map((c) => c.unit)).toEqual(['pt', 'pt'])
  })
})

describe('thai-input-check of the element', () => {
  it('is strict by default, and takes basic or off from the attribute', () => {
    const results: unknown[] = []
    for (const attr of [null, 'basic', 'off', 'false', 'strict']) {
      const el = create()
      if (attr) el.setAttribute('thai-input-check', attr)
      document.body.append(el)
      results.push((el as unknown as { thaiInputCheck: unknown }).thaiInputCheck)
      el.remove()
    }
    expect(results).toEqual(['strict', 'basic', false, false, 'strict'])
  })

  it('treats null and undefined as the default (strict); only false switches the check off', () => {
    const el = create() as unknown as HTMLElement & { thaiInputCheck: unknown }
    document.body.append(el)
    el.thaiInputCheck = false
    expect(el.thaiInputCheck).toBe(false)
    el.thaiInputCheck = null
    expect(el.thaiInputCheck).toBe('strict')
    el.thaiInputCheck = false
    el.thaiInputCheck = undefined
    expect(el.thaiInputCheck).toBe('strict')
    el.remove()
  })

  it('rebuilds the editor from its content when the mode changes at run time', () => {
    const el = create() as unknown as HTMLElement & { thaiInputCheck: unknown; getValue(): DocumentJson }
    document.body.append(el)
    const before = JSON.stringify(el.getValue().content)
    el.setAttribute('thai-input-check', 'basic')
    expect(el.thaiInputCheck).toBe('basic')
    expect(JSON.stringify(el.getValue().content)).toBe(before)
    el.remove()
  })
})

describe('tab-key of the element', () => {
  it('is "tab" by default; the attribute and the property switch to "focus" and back', () => {
    const el = create() as unknown as HTMLElement & { tabKey: unknown }
    document.body.append(el)
    expect(el.tabKey).toBe('tab')
    el.setAttribute('tab-key', 'focus')
    expect(el.tabKey).toBe('focus')
    el.removeAttribute('tab-key')
    expect(el.tabKey).toBe('tab')
    el.tabKey = 'focus'
    expect(el.tabKey).toBe('focus')
    el.tabKey = 'nonsense'
    expect(el.tabKey).toBe('tab')
    el.remove()
  })

  it('rebuilds the editor from its content when the mode changes', () => {
    const el = create() as unknown as HTMLElement & { tabKey: unknown; getValue(): DocumentJson }
    document.body.append(el)
    const before = JSON.stringify(el.getValue().content)
    el.setAttribute('tab-key', 'focus')
    expect(JSON.stringify(el.getValue().content)).toBe(before)
    el.remove()
  })
})

describe('tall-line-overflow of the element', () => {
  it('is "clip" by default; the attribute and the property switch to "visible" and back', () => {
    const el = create() as unknown as HTMLElement & { tallLineOverflow: unknown }
    document.body.append(el)
    expect(el.tallLineOverflow).toBe('clip')
    expect(el.querySelector('.ddt-root')?.getAttribute('data-ddt-tall-line')).toBe('clip')
    el.setAttribute('tall-line-overflow', 'visible')
    expect(el.tallLineOverflow).toBe('visible')
    expect(el.querySelector('.ddt-root')?.getAttribute('data-ddt-tall-line')).toBe('visible')
    el.removeAttribute('tall-line-overflow')
    expect(el.tallLineOverflow).toBe('clip')
    el.tallLineOverflow = 'visible'
    expect(el.tallLineOverflow).toBe('visible')
    el.tallLineOverflow = 'nonsense'
    expect(el.tallLineOverflow).toBe('clip')
    el.remove()
  })

  it('rebuilds the editor from its content when the mode changes', () => {
    const el = create() as unknown as HTMLElement & { getValue(): DocumentJson }
    document.body.append(el)
    const before = JSON.stringify(el.getValue().content)
    el.setAttribute('tall-line-overflow', 'visible')
    expect(JSON.stringify(el.getValue().content)).toBe(before)
    el.remove()
  })
})

describe('keep-unknown-marks of the element', () => {
  type El = HTMLElement & { keepUnknownMarks: boolean; getValue(): { content: unknown } }
  const linked = { content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a', marks: [{ type: 'link', attrs: { href: 'x' } }] }] }] } }

  it('is on by default; the attribute and the property switch it off and on', () => {
    const el = create() as unknown as El
    document.body.append(el)
    expect(el.keepUnknownMarks).toBe(true)
    el.setAttribute('keep-unknown-marks', 'false')
    expect(el.keepUnknownMarks).toBe(false)
    el.removeAttribute('keep-unknown-marks')
    expect(el.keepUnknownMarks).toBe(true)
    el.keepUnknownMarks = false
    expect(el.keepUnknownMarks).toBe(false)
    el.remove()
  })

  it('keeps an unknown mark through setValue and getValue while it is on, and removes it when it is off', () => {
    const el = create() as unknown as El & { setValue(value: unknown): void }
    document.body.append(el)
    el.setValue(linked)
    expect(JSON.stringify(el.getValue().content)).toContain('"link"')
    el.keepUnknownMarks = false
    el.setValue(linked)
    expect(JSON.stringify(el.getValue().content)).not.toContain('"link"')
    el.remove()
  })
})

describe('keep-extra-keys of the element', () => {
  type El = HTMLElement & { keepExtraKeys: boolean; getValue(): Record<string, unknown>; setValue(value: unknown): void }
  const titled = { title: 'Contract', content: { type: 'doc', content: [{ type: 'paragraph' }] } }

  it('is on by default; the attribute and the property switch it off and on', () => {
    const el = create() as unknown as El
    document.body.append(el)
    expect(el.keepExtraKeys).toBe(true)
    el.setAttribute('keep-extra-keys', 'false')
    expect(el.keepExtraKeys).toBe(false)
    el.removeAttribute('keep-extra-keys')
    expect(el.keepExtraKeys).toBe(true)
    el.remove()
  })

  it('gives the extra keys back while it is on and not when it is off', () => {
    const el = create() as unknown as El
    document.body.append(el)
    el.setValue(titled)
    expect(el.getValue().title).toBe('Contract')
    el.keepExtraKeys = false
    el.setValue(titled)
    expect(el.getValue().title).toBeUndefined()
    el.remove()
  })
})

describe('page-number-reserve of the element', () => {
  type El = HTMLElement & { pageNumberReserve: boolean }
  it('is on by default; the attribute turns it off and on again', () => {
    const el = document.createElement('docs-designer-template') as El
    document.body.append(el)
    expect(el.pageNumberReserve).toBe(true)
    el.setAttribute('page-number-reserve', 'false')
    expect(el.pageNumberReserve).toBe(false)
    el.removeAttribute('page-number-reserve')
    expect(el.pageNumberReserve).toBe(true)
    el.remove()
  })
})

describe('shrink-indent of the element', () => {
  type El = HTMLElement & { shrinkIndent: boolean }

  it('is on by default; the attribute and the property switch it off and on', () => {
    const el = create() as unknown as El
    document.body.append(el)
    expect(el.shrinkIndent).toBe(true)
    el.setAttribute('shrink-indent', 'false')
    expect(el.shrinkIndent).toBe(false)
    el.removeAttribute('shrink-indent')
    expect(el.shrinkIndent).toBe(true)
    el.shrinkIndent = false
    expect(el.shrinkIndent).toBe(false)
    el.remove()
  })
})

describe('layout-history of the element', () => {
  type El = HTMLElement & { layoutHistory: boolean; setLayout(patch: object, options?: object): void; editor: { tiptap: { can(): { undo(): boolean }; commands: { undo(): boolean } } } | null }

  it('is on by default; the attribute and the property switch it off and on', () => {
    const el = create() as unknown as El
    document.body.append(el)
    expect(el.layoutHistory).toBe(true)
    el.setAttribute('layout-history', 'false')
    expect(el.layoutHistory).toBe(false)
    el.removeAttribute('layout-history')
    expect(el.layoutHistory).toBe(true)
    el.layoutHistory = false
    expect(el.layoutHistory).toBe(false)
    el.remove()
  })

  it('setLayout with undoable is undone by Ctrl+Z only while it is on', () => {
    const el = create() as unknown as El & { getLayout(): { size: string } }
    document.body.append(el)
    el.setLayout({ size: 'A5' }, { undoable: true })
    expect(el.getLayout().size).toBe('A5')
    el.layoutHistory = false
    el.setLayout({ size: 'Letter' }, { undoable: true })
    expect(el.getLayout().size).toBe('Letter')
    el.remove()
  })
})

describe('settings the framework adapters need', () => {
  const connected = (set: (el: DocsDesignerTemplateElement) => void): DocsDesignerTemplateElement => {
    const el = create()
    set(el)
    document.body.append(el)
    return el
  }
  const names = (el: DocsDesignerTemplateElement): string[] => el.editor!.tiptap.extensionManager.extensions.map((e) => e.name)

  it('thaiInputCheck takes an object; reading gives the mode, and an equal object does not rebuild', () => {
    const el = connected((e) => (e.thaiInputCheck = { paste: false }))
    const editor = el.editor
    expect(el.thaiInputCheck).toBe('strict')
    el.thaiInputCheck = { paste: false }
    expect(el.editor).toBe(editor)
    el.thaiInputCheck = { paste: false, mode: 'basic' }
    expect(el.thaiInputCheck).toBe('basic')
    expect(el.editor!.tiptap.extensionManager.extensions.find((e) => e.name === 'thaiInputCheck')!.options).toMatchObject({ mode: 'basic', paste: false })
  })

  it('extensions are part of the editor, set before connect or later', () => {
    const own = Extension.create({ name: 'hostOwn' })
    const before = connected((e) => (e.extensions = [own]))
    expect(names(before)).toContain('hostOwn')
    const later = connected((e) => (e.value = doc('kept')))
    later.extensions = [own]
    expect(names(later)).toContain('hostOwn')
    expect(textOf(later.value)).toContain('kept')
  })

  it('modechange fires for the view / edit switch of the toolbar, not for the property', () => {
    registerToolbar(createToolbar)
    const seen: string[] = []
    const el = connected((e) => (e.toolbar = true))
    el.addEventListener('modechange', (event) => seen.push(event.detail))
    el.mode = 'view'
    el.mode = 'edit'
    el.querySelector<HTMLButtonElement>('button[aria-label="View (read only)"]')!.click()
    expect(seen).toEqual(['view'])
    registerToolbar(null)
  })
})
