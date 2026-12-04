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
    expect(container.firstElementChild?.className).toBe('c')
  })

  it('removes its DOM and its <style data-ddt-print> on unmount', async () => {
    await render(createElement(StrictMode, null, createElement(DocsDesigner, {})))
    await act(async () => root.render(createElement('span')))
    expect(document.querySelector('.ProseMirror')).toBeNull()
    expect(document.head.querySelectorAll('style[data-ddt-print]').length).toBe(0)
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
