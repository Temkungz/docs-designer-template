// @vitest-environment jsdom
import { StrictMode, createElement, createRef, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DocsDesigner, type DocsDesignerHandle } from '../../src/react/index.js'
import type { DocumentJson } from '../../src/spec/index.js'
import { stubRangeRects } from './jsdom-layout-stub.js'

stubRangeRects()
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const doc = (text: string): DocumentJson => ({
  version: 'doc@1',
  layout: { size: 'A4', marginsMm: { top: 20, right: 20, bottom: 20, left: 20 }, lineHeight: 1.3 },
  content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] },
})

let container: HTMLElement
let root: Root
const render = async (node: ReactElement): Promise<void> => {
  await act(async () => root.render(node))
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})

describe('DocsDesigner', () => {
  it('mounts under StrictMode with exactly one editor and one print style', async () => {
    await render(createElement(StrictMode, null, createElement(DocsDesigner, { value: doc('hi'), className: 'c' })))
    expect(container.querySelectorAll('.ProseMirror').length).toBe(1)
    expect(container.querySelectorAll('.ddt-root').length).toBe(1)
    expect(document.head.querySelectorAll('style[data-ddt-print]').length).toBe(1)
    expect(document.head.querySelectorAll('style[data-ddt-print-fallback]').length).toBe(1)
    expect(container.firstElementChild?.className).toBe('c')
  })

  it('editorLabel names the page, and a new label keeps the text', async () => {
    const label = (): string | null => container.querySelector('.ProseMirror')!.getAttribute('aria-label')
    await render(createElement(DocsDesigner, { value: doc('hi') }))
    expect(label()).toBe('Document editor')
    await render(createElement(DocsDesigner, { value: doc('hi'), editorLabel: 'สัญญา' }))
    expect(label()).toBe('สัญญา')
    expect(container.querySelector('.ProseMirror')!.textContent).toContain('hi')
  })

  it('removes its DOM and its <style data-ddt-print> on unmount', async () => {
    await render(createElement(StrictMode, null, createElement(DocsDesigner, {})))
    await act(async () => root.render(createElement('span')))
    expect(document.querySelector('.ProseMirror')).toBeNull()
    expect(document.head.querySelectorAll('style[data-ddt-print]').length).toBe(0)
    expect(document.head.querySelectorAll('style[data-ddt-print-fallback]').length).toBe(0)
  })

  it('ref handle exposes the editor API; onChange fires on edits', async () => {
    const ref = createRef<DocsDesignerHandle>()
    const onChange = vi.fn()
    await render(createElement(DocsDesigner, { ref, onChange, value: doc('abc') }))
    expect(ref.current?.editor).not.toBeNull()
    expect(JSON.stringify(ref.current?.getValue())).toContain('abc')
    await act(async () => {
      ref.current?.tiptap?.commands.insertContent('X')
    })
    expect(onChange).toHaveBeenCalled()
    expect(onChange.mock.calls.at(-1)?.[0]).toEqual(ref.current?.getValue())
  })

  it('controlled value: echoing onChange does not call setValue; a different value does', async () => {
    const ref = createRef<DocsDesignerHandle>()
    let current = doc('start')
    const App = (): ReactElement =>
      createElement(DocsDesigner, {
        ref,
        value: current,
        onChange: (v: DocumentJson) => {
          current = v
          void rerender()
        },
      })
    const rerender = (): Promise<void> => render(createElement(App))
    await rerender()
    const setValue = vi.spyOn(ref.current!.editor!, 'setValue')
    await act(async () => {
      ref.current?.tiptap?.commands.insertContent('!')
    })
    expect(setValue).not.toHaveBeenCalled()
    current = doc('replaced')
    await rerender()
    expect(setValue).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(ref.current?.getValue())).toContain('replaced')
  })

  it('editable prop toggles contenteditable; layout prop re-applies without looping', async () => {
    const ref = createRef<DocsDesignerHandle>()
    const onLayoutChange = vi.fn()
    await render(createElement(DocsDesigner, { ref, editable: true, onLayoutChange, layout: { lineHeight: 1.5 } }))
    expect(container.querySelector('.ProseMirror')?.getAttribute('contenteditable')).toBe('true')
    expect(ref.current?.getLayout().lineHeight).toBe(1.5)
    expect(onLayoutChange).not.toHaveBeenCalled()
    await render(createElement(DocsDesigner, { ref, editable: false, onLayoutChange, layout: { lineHeight: 2 } }))
    expect(container.querySelector('.ProseMirror')?.getAttribute('contenteditable')).toBe('false')
    expect(ref.current?.getLayout().lineHeight).toBe(2)
    expect(onLayoutChange).toHaveBeenCalledTimes(1)
  })

  it('setShowPageNumbers on the ref turns the numbers on and off without rebuilding, and a toolbar rebuild keeps the choice', async () => {
    const ref = createRef<DocsDesignerHandle>()
    await render(createElement(DocsDesigner, { ref, toolbar: { items: ['pageNumbers'] } }))
    expect(container.querySelectorAll('.ddt-pagenum').length).toBe(0)
    const editor = ref.current?.editor
    await act(async () => ref.current?.setShowPageNumbers(true))
    expect(ref.current?.getShowPageNumbers()).toBe(true)
    expect(container.querySelectorAll('.ddt-pagenum').length).toBeGreaterThan(0)
    expect(container.querySelector('button[aria-label="Page numbers"]')?.getAttribute('aria-pressed')).toBe('true')
    expect(ref.current?.editor).toBe(editor)
    // printOnly rebuilds the editor: the page numbers chosen at run time survive it.
    await render(createElement(DocsDesigner, { ref, toolbar: { items: ['pageNumbers'] }, printOnly: false }))
    expect(ref.current?.editor).not.toBe(editor)
    expect(ref.current?.getShowPageNumbers()).toBe(true)
    expect(container.querySelectorAll('.ddt-pagenum').length).toBeGreaterThan(0)
  })

  it('spellcheck: the prop and setSpellcheck on the ref switch the browser spell checking without rebuilding, and a rebuild keeps the choice', async () => {
    const ref = createRef<DocsDesignerHandle>()
    await render(createElement(DocsDesigner, { ref, toolbar: true }))
    const area = (): Element | null => container.querySelector('.ProseMirror')
    expect(area()?.getAttribute('spellcheck')).toBe('false')
    const editor = ref.current?.editor
    await act(async () => ref.current?.setSpellcheck(true))
    expect(ref.current?.getSpellcheck()).toBe(true)
    expect(area()?.getAttribute('spellcheck')).toBe('true')
    expect(ref.current?.editor).toBe(editor)
    await render(createElement(DocsDesigner, { ref, toolbar: true, printOnly: false }))
    expect(ref.current?.editor).not.toBe(editor)
    expect(area()?.getAttribute('spellcheck')).toBe('true')
    await render(createElement(DocsDesigner, { ref, toolbar: true, printOnly: false, spellcheck: false }))
    expect(area()?.getAttribute('spellcheck')).toBe('false')
  })

  it('changing showPageNumbers rebuilds the editor but keeps the content', async () => {
    const ref = createRef<DocsDesignerHandle>()
    await render(createElement(DocsDesigner, { ref, showPageNumbers: true }))
    expect(container.querySelectorAll('.ddt-pagenum').length).toBeGreaterThan(0)
    await act(async () => {
      ref.current?.tiptap?.commands.insertContent('kept')
    })
    await render(createElement(DocsDesigner, { ref, showPageNumbers: false }))
    expect(container.querySelectorAll('.ddt-pagenum').length).toBe(0)
    expect(JSON.stringify(ref.current?.getValue())).toContain('kept')
    expect(document.head.querySelectorAll('style[data-ddt-print]').length).toBe(1)
    expect(document.head.querySelectorAll('style[data-ddt-print-fallback]').length).toBe(1)
  })
})

describe('DocsDesigner printOnly prop', () => {
  it('is on by default and rebuilds the editor (keeping the content) when changed', async () => {
    const ref = createRef<DocsDesignerHandle>()
    await render(createElement(DocsDesigner, { ref }))
    expect(container.querySelector('.ddt-root')?.hasAttribute('data-ddt-print-only')).toBe(true)
    await act(async () => {
      ref.current?.tiptap?.commands.insertContent('kept')
    })
    await render(createElement(DocsDesigner, { ref, printOnly: false }))
    expect(container.querySelector('.ddt-root')?.hasAttribute('data-ddt-print-only')).toBe(false)
    expect(JSON.stringify(ref.current?.getValue())).toContain('kept')
    expect(document.head.querySelectorAll('style[data-ddt-print]').length).toBe(1)
    expect(document.head.querySelectorAll('style[data-ddt-print-fallback]').length).toBe(1)
  })
})

describe('DocsDesigner tallLineOverflow prop', () => {
  it("is 'clip' by default and rebuilds the editor (keeping the content) when changed", async () => {
    const ref = createRef<DocsDesignerHandle>()
    await render(createElement(DocsDesigner, { ref }))
    expect(container.querySelector('.ddt-root')?.getAttribute('data-ddt-tall-line')).toBe('clip')
    await act(async () => {
      ref.current?.tiptap?.commands.insertContent('kept')
    })
    await render(createElement(DocsDesigner, { ref, tallLineOverflow: 'visible' }))
    expect(container.querySelector('.ddt-root')?.getAttribute('data-ddt-tall-line')).toBe('visible')
    expect(JSON.stringify(ref.current?.getValue())).toContain('kept')
  })
})

describe('DocsDesigner toolbar prop', () => {
  it('shows the toolbar above the page, keeps one editor, and follows the editable prop', async () => {
    await render(createElement(StrictMode, null, createElement(DocsDesigner, { value: doc('hi'), toolbar: true, className: 'c' })))
    expect(container.querySelectorAll('.ddt-toolbar').length).toBe(1)
    expect(container.querySelectorAll('.ProseMirror').length).toBe(1)
    // The toolbar comes first; the editor's own div keeps className.
    expect(container.firstElementChild?.hasAttribute('data-ddt-react-toolbar')).toBe(true)
    expect(container.querySelector('[data-ddt-react]')?.className).toBe('c')
    const bold = container.querySelector<HTMLButtonElement>('button[aria-label="Bold"]')!
    expect(bold.disabled).toBe(true)
    await act(async () => {
      container.querySelector('.ProseMirror')!.dispatchEvent(new FocusEvent('focus'))
    })
    expect(bold.disabled).toBe(false)
    await render(createElement(StrictMode, null, createElement(DocsDesigner, { value: doc('hi'), toolbar: true, editable: false })))
    await act(async () => undefined)
    expect(container.querySelector<HTMLButtonElement>('button[aria-label="Bold"]')!.disabled).toBe(true)
    await render(createElement(StrictMode, null, createElement(DocsDesigner, { value: doc('hi'), toolbar: false })))
    expect(container.querySelector('.ddt-toolbar')).toBeNull()
    expect(container.querySelectorAll('.ProseMirror').length).toBe(1)
  })

  it('the view / edit switch changes the editor and reports onModeChange', async () => {
    const onModeChange = vi.fn()
    await render(createElement(DocsDesigner, { value: doc('hi'), toolbar: { items: ['mode'] }, onModeChange }))
    await act(async () => container.querySelector<HTMLButtonElement>('button[aria-label="View (read only)"]')!.click())
    expect(onModeChange).toHaveBeenCalledWith('view')
    expect(container.querySelector('.ProseMirror')?.getAttribute('contenteditable')).toBe('false')
  })
})

describe('DocsDesigner ruler prop', () => {
  const rails = (): number => container.querySelectorAll('.ddt-paper > .ddt-element-vrail').length
  const tops = (): number => container.querySelectorAll('.ddt-ruler--horizontal').length

  it('shows the top ruler and the side ruler, once, even under StrictMode', async () => {
    await render(createElement(StrictMode, null, createElement(DocsDesigner, { value: doc('hi'), ruler: true })))
    expect(tops()).toBe(1)
    expect(rails()).toBe(1)
    expect(container.querySelector<HTMLElement>('[data-ddt-react-ruler]')!.style.display).toBe('flex')
    // The ruler sits above the page.
    expect(container.firstElementChild?.hasAttribute('data-ddt-react-ruler')).toBe(true)
    expect(document.head.querySelectorAll('style[data-ddt-react-rail]').length).toBe(1)
  })

  it('shows nothing without the prop, and removes the rulers when it goes false', async () => {
    await render(createElement(DocsDesigner, { value: doc('hi') }))
    expect(tops() + rails()).toBe(0)
    expect(container.querySelector('[data-ddt-react-ruler]')).toBeNull()
    await render(createElement(DocsDesigner, { value: doc('hi'), ruler: true }))
    expect(tops() + rails()).toBe(2)
    await render(createElement(DocsDesigner, { value: doc('hi'), ruler: false }))
    expect(tops() + rails()).toBe(0)
  })

  it('the top ruler has the two indent markers, and rulerIndent={false} leaves them out', async () => {
    await render(createElement(StrictMode, null, createElement(DocsDesigner, { value: doc('hi'), ruler: true })))
    expect(container.querySelectorAll('.ddt-ruler--horizontal .ddt-ruler__indent')).toHaveLength(2)
    expect(container.querySelectorAll('.ddt-ruler--vertical .ddt-ruler__indent')).toHaveLength(0)
    await render(createElement(DocsDesigner, { value: doc('hi'), ruler: true, rulerIndent: false }))
    expect(container.querySelectorAll('.ddt-ruler__indent')).toHaveLength(0)
    await render(createElement(DocsDesigner, { value: doc('hi'), ruler: true, rulerIndent: true }))
    expect(container.querySelectorAll('.ddt-ruler__indent')).toHaveLength(2)
  })

  it('rulerOptions replaces the ruler texts, and an equal object written inline does not rebuild the ruler', async () => {
    const view = (left: string) => createElement(DocsDesigner, { value: doc('hi'), ruler: true, rulerOptions: { labels: { top: 'ขอบบน' }, indentLabels: { left } } })
    const marker = (): HTMLElement => container.querySelector<HTMLElement>('[data-marker="left"]')!
    await render(view('เยื้องซ้าย'))
    expect(marker().getAttribute('aria-label')).toBe('เยื้องซ้าย')
    expect(container.querySelector('.ddt-element-vrail [data-edge="top"] .ddt-ruler__hint')?.textContent).toBe('ขอบบน')
    const first = marker()
    await render(view('เยื้องซ้าย'))
    expect(marker()).toBe(first)
    await render(view('Indent'))
    expect(marker().getAttribute('aria-label')).toBe('Indent')
  })

  it('rulerOptions switches the dashed line and the value box off', async () => {
    await render(createElement(DocsDesigner, { value: doc('hi'), ruler: true }))
    expect(container.querySelector('.ddt-ruler__guide')).not.toBeNull()
    expect(container.querySelector('.ddt-ruler__edit')).not.toBeNull()
    await render(createElement(DocsDesigner, { value: doc('hi'), ruler: true, rulerOptions: { indentGuide: false, indentValueInput: false } }))
    expect(container.querySelector('.ddt-ruler__guide')).toBeNull()
    expect(container.querySelector('.ddt-ruler__edit')).toBeNull()
  })

  it('rulerParts picks one of the two, and rulerUnit changes the scale', async () => {
    await render(createElement(DocsDesigner, { value: doc('hi'), ruler: true, rulerParts: 'top' }))
    expect([tops(), rails()]).toEqual([1, 0])
    await render(createElement(DocsDesigner, { value: doc('hi'), ruler: true, rulerParts: 'side' }))
    expect([tops(), rails()]).toEqual([0, 1])
    expect(container.querySelector<HTMLElement>('[data-ddt-react-ruler]')!.style.display).toBe('none')
    await render(createElement(DocsDesigner, { value: doc('hi'), ruler: true, rulerParts: 'both' }))
    expect([tops(), rails()]).toEqual([1, 1])
    const label = (): string => container.querySelector('.ddt-ruler--horizontal')?.textContent ?? ''
    const cm = label()
    await render(createElement(DocsDesigner, { value: doc('hi'), ruler: true, rulerUnit: 'in' }))
    expect([tops(), rails()]).toEqual([1, 1])
    expect(label()).not.toBe(cm)
  })

  it('is hidden in view mode (the editable prop or the toolbar switch) and back in edit mode', async () => {
    await render(createElement(DocsDesigner, { value: doc('hi'), ruler: true, editable: false }))
    expect(tops() + rails()).toBe(0)
    await render(createElement(DocsDesigner, { value: doc('hi'), ruler: true, editable: true }))
    expect(tops() + rails()).toBe(2)
    await render(createElement(DocsDesigner, { value: doc('hi'), ruler: true, toolbar: { items: ['mode'] } }))
    await act(async () => container.querySelector<HTMLButtonElement>('button[aria-label="View (read only)"]')!.click())
    expect(tops() + rails()).toBe(0)
  })

  it('the ref setEditable(false) hides the ruler and setEditable(true) brings it back', async () => {
    const ref = createRef<DocsDesignerHandle>()
    await render(createElement(DocsDesigner, { ref, value: doc('hi'), ruler: true }))
    expect(tops() + rails()).toBe(2)
    await act(async () => ref.current?.setEditable(false))
    expect(tops() + rails()).toBe(0)
    await act(async () => ref.current?.setEditable(true))
    expect(tops() + rails()).toBe(2)
  })

  it('a margin key on the ruler changes the layout and reports onLayoutChange', async () => {
    const onLayoutChange = vi.fn()
    const ref = createRef<DocsDesignerHandle>()
    await render(createElement(DocsDesigner, { ref, value: doc('hi'), ruler: true, onLayoutChange }))
    const before = ref.current!.getLayout().marginsMm.top
    await act(async () => {
      container.querySelector<HTMLElement>('.ddt-element-vrail [aria-label="Top margin"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    })
    expect(ref.current!.getLayout().marginsMm.top).toBeGreaterThan(before)
    expect(onLayoutChange).toHaveBeenCalled()
  })

  it('the rulers follow the margins of a document loaded later (value prop or ref setValue)', async () => {
    const wide = (left: number): DocumentJson => ({ ...doc('x'), layout: { ...doc('x').layout, marginsMm: { top: 20, right: 20, bottom: 20, left } } })
    const shown = (): string | null => container.querySelector('.ddt-ruler--horizontal [data-edge="left"]')!.getAttribute('aria-valuenow')
    const ref = createRef<DocsDesignerHandle>()
    await render(createElement(DocsDesigner, { ref, value: doc('hi'), ruler: true }))
    expect(shown()).toBe('20')
    await render(createElement(DocsDesigner, { ref, value: wide(40), ruler: true }))
    expect(shown()).toBe('40')
    await act(async () => ref.current!.setValue(wide(30)))
    expect(shown()).toBe('30')
  })

  it('leaves no ruler behind on unmount', async () => {
    await render(createElement(StrictMode, null, createElement(DocsDesigner, { value: doc('hi'), ruler: true })))
    await act(async () => root.render(createElement('span')))
    expect(document.querySelectorAll('.ddt-ruler, .ddt-element-vrail').length).toBe(0)
  })
})

describe('DocsDesigner thaiInputCheck prop', () => {
  it('takes an object; an equal one written inline keeps the editor, another content rebuilds it', async () => {
    const ref = createRef<DocsDesignerHandle>()
    const value = doc('abc')
    await render(createElement(DocsDesigner, { ref, value, thaiInputCheck: { paste: false } }))
    const editor = ref.current!.editor
    await render(createElement(DocsDesigner, { ref, value, thaiInputCheck: { paste: false } }))
    expect(ref.current!.editor).toBe(editor)
    await render(createElement(DocsDesigner, { ref, value, thaiInputCheck: { paste: false, mode: 'basic' } }))
    expect(ref.current!.editor).not.toBe(editor)
    expect(ref.current!.tiptap!.extensionManager.extensions.find((e) => e.name === 'thaiInputCheck')!.options).toMatchObject({ mode: 'basic', paste: false })
  })

  it('takes true (strict) and false (off)', async () => {
    const ref = createRef<DocsDesignerHandle>()
    const onInvalidData = vi.fn()
    const extension = () => ref.current!.tiptap!.extensionManager.extensions.find((e) => e.name === 'thaiInputCheck')
    await render(createElement(DocsDesigner, { ref, onInvalidData, thaiInputCheck: true }))
    expect(extension()!.options.mode).toBe('strict')
    await render(createElement(DocsDesigner, { ref, onInvalidData, thaiInputCheck: false }))
    expect(extension()).toBeUndefined()
    expect(onInvalidData).not.toHaveBeenCalled()
  })
})
