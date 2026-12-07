// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocumentEditor, type DocumentEditor } from '../../src/core/index.js'
import { createToolbar, type Toolbar } from '../../src/toolbar/index.js'
import { stubRangeRects } from './jsdom-layout-stub.js'

stubRangeRects()

let host: HTMLElement
let page: HTMLElement
let editor: DocumentEditor
let toolbar: Toolbar | undefined
const platform = Object.getOwnPropertyDescriptor(Navigator.prototype, 'platform')

const withPlatform = (value: string): void => {
  Object.defineProperty(navigator, 'platform', { value, configurable: true })
}

beforeEach(() => {
  host = document.createElement('div')
  page = document.createElement('div')
  document.body.append(host, page)
  editor = createDocumentEditor({ element: page })
})
afterEach(() => {
  toolbar?.destroy()
  toolbar = undefined
  editor.destroy()
  host.remove()
  page.remove()
  delete (navigator as { platform?: string }).platform
  if (platform) Object.defineProperty(Navigator.prototype, 'platform', platform)
})

const tips = (): Record<string, string> => {
  const out: Record<string, string> = {}
  for (const b of host.querySelectorAll<HTMLButtonElement>('button[title]')) out[b.getAttribute('aria-label') ?? ''] = b.title
  return out
}

const ITEMS = ['heading', 'bold', 'italic', 'underline', 'strike', 'code', 'alignLeft', 'alignCenter', 'alignRight', 'alignDistribute', 'bulletList', 'orderedList', 'blockquote', 'undo', 'redo'] as const

describe('toolbar tooltips show the shortcut of the reader\'s system', () => {
  it('Windows / Linux: Ctrl', () => {
    withPlatform('Win32')
    toolbar = createToolbar({ element: host, editor, items: [...ITEMS] })
    const t = tips()
    expect(t['Bold']).toBe('Bold · Ctrl+B')
    expect(t['Strikethrough']).toBe('Strikethrough · Ctrl+Shift+S')
    expect(t['Align left']).toBe('Align left · Ctrl+Shift+L')
    expect(t['Center']).toBe('Center · Ctrl+Shift+E')
    expect(t['Align right']).toBe('Align right · Ctrl+Shift+R')
    expect(t['Distribute (Thai justify)']).toBe('Distribute (Thai justify) · Ctrl+Shift+J')
    expect(t['Bullet list']).toBe('Bullet list · Ctrl+Shift+8')
    expect(t['Numbered list']).toBe('Numbered list · Ctrl+Shift+7')
    expect(t['Block quote']).toBe('Block quote · Ctrl+Shift+B')
    expect(t['Inline code']).toBe('Inline code · Ctrl+E')
    expect(t['Text style']).toBe('Text style · Ctrl+Alt+1–6')
    expect(t['Undo']).toBe('Undo (Ctrl+Z)')
    expect(t['Redo']).toBe('Redo (Ctrl+Y)')
  })

  it('Mac: command key and its symbols', () => {
    withPlatform('MacIntel')
    toolbar = createToolbar({ element: host, editor, items: [...ITEMS] })
    const t = tips()
    expect(t['Bold']).toBe('Bold · ⌘B')
    expect(t['Strikethrough']).toBe('Strikethrough · ⇧⌘S')
    expect(t['Align left']).toBe('Align left · ⇧⌘L')
    expect(t['Text style']).toBe('Text style · ⌥⌘1–6')
    expect(t['Undo']).toBe('Undo (⌘Z)')
    expect(t['Redo']).toBe('Redo (⇧⌘Z)')
  })

  it('the buttons without a shortcut keep their plain name', () => {
    withPlatform('Win32')
    toolbar = createToolbar({ element: host, editor, items: ['indentIncrease', 'horizontalRule'] })
    const t = tips()
    expect(t['Increase indent']).toBe('Increase indent')
    expect(t['Horizontal line']).toBe('Horizontal line')
  })
})
