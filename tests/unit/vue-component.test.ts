// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, reactive, ref, type App } from 'vue'
import { DocsDesigner, type DocsDesignerHandle } from '../../src/vue/index.js'
import type { DocumentJson } from '../../src/spec/index.js'
import { stubRangeRects } from './jsdom-layout-stub.js'

stubRangeRects()

const doc = (text: string): DocumentJson => ({
  version: 'doc@1',
  layout: { size: 'A4', marginsMm: { top: 20, right: 20, bottom: 20, left: 20 }, lineHeight: 1.3 },
  content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] },
})

let app: App | null = null
const settle = async (): Promise<void> => {
  await nextTick()
  await new Promise((r) => setTimeout(r, 0))
}

/** Mounts the component with reactive props, as a parent with `ref()` / `reactive()` state does. */
const mount = async (props: Record<string, unknown>) => {
  const state = reactive<Record<string, unknown>>(props)
  const handle = ref<DocsDesignerHandle | null>(null)
  const host = document.createElement('div')
  document.body.append(host)
  app = createApp({ render: () => h(DocsDesigner, { ref: handle, ...state }) })
  app.mount(host)
  await settle()
  return { state, host, handle: handle.value! }
}

afterEach(() => {
  app?.unmount()
  app = null
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

describe('DocsDesigner (Vue)', () => {
  it('mounts one editor with the value, and removes its DOM and print styles on unmount', async () => {
    const onReady = vi.fn()
    const { handle } = await mount({ value: doc('hi'), class: 'c', onReady })
    expect(document.querySelectorAll('.ProseMirror').length).toBe(1)
    expect(document.querySelector('.c > docs-designer-template .ProseMirror')!.textContent).toBe('hi')
    expect(JSON.stringify(handle.getValue())).toContain('hi')
    expect(handle.tiptap).not.toBeNull()
    expect(onReady).toHaveBeenCalledTimes(1)
    app!.unmount()
    app = null
    expect(document.querySelector('.ProseMirror')).toBeNull()
    expect(document.head.querySelectorAll('style[data-ddt-print]').length).toBe(0)
  })

  it('emits change and update:value; the echo keeps the editor, an outside value replaces the content', async () => {
    const onChange = vi.fn()
    const { state, handle } = await mount({
      value: doc('start'),
      onChange,
      'onUpdate:value': (value: DocumentJson) => (state.value = value),
    })
    const editor = handle.editor
    handle.tiptap!.commands.insertContent('X')
    await settle()
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(state.value)).toContain('X')
    expect(handle.editor).toBe(editor)
    state.value = doc('from outside')
    await settle()
    expect(document.querySelector('.ProseMirror')!.textContent).toBe('from outside')
  })

  it('rebuilds only when the content of a setting changes, not for an equal object', async () => {
    const { state, handle } = await mount({ value: doc('hi'), thaiInputCheck: { paste: false } })
    const editor = handle.editor
    state.thaiInputCheck = { paste: false }
    await settle()
    expect(handle.editor).toBe(editor)
    state.thaiInputCheck = { paste: false, mode: 'basic' }
    await settle()
    expect(handle.editor).not.toBe(editor)
    state.editorLabel = 'Contract'
    await settle()
    expect(document.querySelector('.ProseMirror')!.getAttribute('aria-label')).toBe('Contract')
    expect(document.querySelector('.ProseMirror')!.textContent).toBe('hi')
  })

  it("tallLineOverflow is 'clip' by default and follows the prop", async () => {
    const { state } = await mount({ value: doc('hi') })
    expect(document.querySelector('.ddt-root')!.getAttribute('data-ddt-tall-line')).toBe('clip')
    state.tallLineOverflow = 'visible'
    await settle()
    expect(document.querySelector('.ddt-root')!.getAttribute('data-ddt-tall-line')).toBe('visible')
    expect(document.querySelector('.ProseMirror')!.textContent).toBe('hi')
  })

  it('applies layout, editable, toolbar, ruler and page numbers while running', async () => {
    const onLayoutChange = vi.fn()
    const { state, handle } = await mount({ value: doc('hi'), onLayoutChange })
    expect(document.querySelector('.ddt-toolbar')).toBeNull()
    Object.assign(state, { layout: { size: 'A5' }, toolbar: true, ruler: true, showPageNumbers: true })
    await settle()
    expect(handle.getLayout().size).toBe('A5')
    expect(onLayoutChange).toHaveBeenCalledTimes(1)
    expect(document.querySelector('.ddt-toolbar')).not.toBeNull()
    expect(document.querySelector('.ddt-ruler')).not.toBeNull()
    expect(handle.getShowPageNumbers()).toBe(true)
    state.layout = { size: 'A5' }
    await settle()
    expect(onLayoutChange).toHaveBeenCalledTimes(1)
    state.editable = false
    await settle()
    expect(document.querySelector('.ProseMirror')!.getAttribute('contenteditable')).toBe('false')
  })

  it('the view / edit switch of the toolbar emits modeChange', async () => {
    const onModeChange = vi.fn()
    await mount({ value: doc('hi'), toolbar: { items: ['mode'] }, onModeChange })
    document.querySelector<HTMLButtonElement>('button[aria-label="View (read only)"]')!.click()
    expect(onModeChange).toHaveBeenCalledWith('view')
    expect(document.querySelector('.ProseMirror')!.getAttribute('contenteditable')).toBe('false')
  })

  it('a bad value is reported to the listener instead of the console, and does not throw', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const onInvalidData = vi.fn()
    const { state } = await mount({ value: doc('good'), onInvalidData })
    state.value = { version: 'nope' } as unknown as DocumentJson
    await settle()
    expect(onInvalidData).toHaveBeenCalled()
    expect(warn).not.toHaveBeenCalled()
    expect(document.querySelector('.ProseMirror')!.textContent).toBe('good')
  })
})
